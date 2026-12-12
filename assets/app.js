/* Bitácora — catálogo propio de Dropi (cliente web del motor local).
   Regla de oro: todo texto que viene de la API se pone con textContent / nodos de texto (función h),
   nunca con innerHTML. Las URLs de imágenes y enlaces pasan por urlSegura(). */
'use strict';
(() => {
  // ================= Configuración =================
  const PARAMS = new URLSearchParams(location.search);
  const DEMO = PARAMS.get('demo') === '1';
  const BASE = (() => {
    const m = PARAMS.get('motor');
    if (m && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(m)) return m.replace(/\/$/, '');
    const local = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    if (location.protocol.startsWith('http') && local && location.port === '8765') return '';
    return 'http://127.0.0.1:8765';
  })();
  // Abierta desde internet (github.io): los navegadores bloquean leer 127.0.0.1 sin un permiso de "red local".
  // Para no depender de ese permiso, aquí solo se muestra el botón que abre la bitácora a través del motor de la USB.
  const REMOTO = BASE === 'http://127.0.0.1:8765' && !PARAMS.get('motor') && !DEMO;
  const POR_PAGINA = 48;
  const LS = 'bitacora.';
  const ESTADOS = [
    ['por_validar', 'Por validar'], ['testear', 'Testear'], ['descartado', 'Descartado'],
    ['en_pauta', 'En pauta'], ['vende', 'Vende'],
  ];
  const INSIGNIAS = [['premium', 'Premium'], ['verificado', 'Verificado'], ['exclusivo', 'Exclusivo']];
  const ORDENES = [
    ['score', 'Más relevantes'], ['mov', 'Más movimiento'], ['nuevo', 'Más nuevos'], ['margen', 'Mayor margen'],
    ['bajada', 'Mayor bajada de precio'], ['costo_asc', 'Menor costo'], ['costo_desc', 'Mayor costo'], ['stock', 'Más stock'],
  ];
  const SOLO = [['', 'Todos'], ['nuevos', 'Nuevos'], ['movimiento', 'Con movimiento'], ['sostenido', 'Mov. sostenido'], ['bajo_precio', 'Bajó de precio']];
  const VIAB_DEF = { stock_min: 90, excluir: 'Sex Shop', prov_max: 4, exigir_insignia: false, insignias: ['premium', 'verificado', 'exclusivo'], sin_anuncios: true, cat: '', costo_min: '', costo_max: '', orden: 'score' };
  const BUSQ_DEF = { q: '', cat: '', costo_min: '', costo_max: '', stock_min: 90, solo: '', prov_max: '', excluir_sex: true, orden: 'score', proveedor: '' };

  // ================= Utilidades =================
  const $ = (sel, root = document) => root.querySelector(sel);

  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'style') Object.assign(e.style, v);
        else if (k === 'dataset') Object.assign(e.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') e[k] = v;
        else e.setAttribute(k, v === true ? '' : String(v));
      }
    }
    poner(e, kids);
    return e;
  }
  function poner(e, kids) {
    for (const k of [kids].flat(Infinity)) {
      if (k == null || k === false || k === '') continue;
      e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return e;
  }
  function vaciar(e, ...kids) { e.replaceChildren(); return poner(e, kids); }
  const SVGNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs, ...kids) {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, String(v));
    for (const k of kids.flat()) if (k != null) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  }
  function urlSegura(u) {
    if (typeof u !== 'string') return '';
    const t = u.trim();
    if (/^https?:\/\//i.test(t) || /^data:image\//i.test(t) || /^blob:/i.test(t)) return t;
    return '';
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const leer = (k, def) => { try { const v = JSON.parse(localStorage.getItem(LS + k)); return v == null ? def : v; } catch { return def; } };
  const guardar = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* sin espacio */ } };
  const n = (v) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
  const normEstado = (e) => {
    const t = String(e || 'por_validar').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, '_');
    return ESTADOS.some(([k]) => k === t) ? t : 'por_validar';
  };
  const lista = (v) => Array.isArray(v) ? v : (typeof v === 'string' && v ? (() => { try { const j = JSON.parse(v); return Array.isArray(j) ? j : [v]; } catch { return v.split(',').map((x) => x.trim()).filter(Boolean); } })() : []);

  // ---- Formatos (es-CO, hora de Colombia) ----
  const FMT_COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0, minimumFractionDigits: 0 });
  const FMT_N = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
  const cop = (v) => (n(v) == null ? '—' : FMT_COP.format(Number(v)));
  const num = (v) => (n(v) == null ? '—' : FMT_N.format(Number(v)));
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const FMT_PARTES = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: false, weekday: 'short' });
  function parseFecha(v) {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v) ? null : v;
    if (typeof v === 'number') return new Date(v < 1e12 ? v * 1000 : v);
    let t = String(v).trim().replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) t += 'T00:00:00';
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(t)) t += '-05:00'; // sin zona: se asume hora de Colombia
    const d = new Date(t);
    return isNaN(d) ? null : d;
  }
  function partes(d) {
    const o = {};
    for (const p of FMT_PARTES.formatToParts(d)) o[p.type] = p.value;
    const wd = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[o.weekday];
    return { y: +o.year, m: +o.month, d: +o.day, hh: (+o.hour) % 24, mm: +o.minute, wd };
  }
  function fmtFechaHora(v) {
    const d = parseFecha(v); if (!d) return '—';
    const p = partes(d); const h12 = p.hh % 12 || 12;
    return `${p.d} ${MESES[p.m - 1]} ${p.y}, ${h12}:${String(p.mm).padStart(2, '0')} ${p.hh < 12 ? 'a. m.' : 'p. m.'}`;
  }
  function fmtDia(v, largo = false) {
    const d = parseFecha(v); if (!d) return '—';
    const p = partes(d);
    return (largo ? DIAS[p.wd] + ', ' : '') + `${p.d} ${MESES[p.m - 1]} ${p.y}`;
  }
  function diaBogota(d = new Date()) { const p = partes(d); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; }
  function hace(v) {
    const d = parseFecha(v); if (!d) return '';
    const min = Math.round((Date.now() - d.getTime()) / 60000);
    if (min < 1) return 'hace un momento';
    if (min < 60) return `hace ${min} min`;
    const hh = Math.round(min / 60); if (hh < 24) return `hace ${hh} h`;
    const dd = Math.round(hh / 24); return dd === 1 ? 'hace 1 día' : `hace ${dd} días`;
  }

  // ---- Toasts ----
  function aviso(msg, tipo = '') {
    const t = h('div', { class: 'toast ' + tipo, role: 'status' }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.remove(), tipo === 'error' ? 6000 : 3500);
  }

  // ================= API =================
  class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
  function limpiarQuery(q) {
    const o = {};
    for (const [k, v] of Object.entries(q || {})) {
      if (v == null || v === '' || v === false) continue;
      o[k] = v === true ? '1' : Array.isArray(v) ? v.join(',') : String(v);
    }
    return o;
  }
  async function api(metodo, ruta, { query, body, form, signal, timeout = 20000 } = {}) {
    const qy = limpiarQuery(query);
    if (DEMO) {
      await cargarDemo();
      if (signal && signal.aborted) throw new DOMException('abortado', 'AbortError');
      return window.BitacoraDemo.manejar(metodo, ruta, qy, body, form);
    }
    const qs = Object.keys(qy).length ? '?' + new URLSearchParams(qy) : '';
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), timeout);
    if (signal) signal.addEventListener('abort', () => ctrl.abort(), { once: true });
    const opts = { method: metodo, signal: ctrl.signal, headers: {} };
    if (form) opts.body = form;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    try {
      const r = await fetch(BASE + ruta + qs, opts);
      const tipo = r.headers.get('content-type') || '';
      const datos = tipo.includes('json') ? await r.json().catch(() => null) : await r.text();
      if (!r.ok) {
        const msg = datos && typeof datos === 'object' ? (datos.error || datos.mensaje || datos.detail) : null;
        throw new ApiError(msg ? String(msg) : `El motor respondió ${r.status}`, r.status);
      }
      return datos;
    } finally { clearTimeout(tm); }
  }
  let demoPromesa = null;
  function cargarDemo() {
    if (window.BitacoraDemo) return Promise.resolve();
    if (!demoPromesa) {
      demoPromesa = new Promise((ok, mal) => {
        const sc = document.createElement('script');
        sc.src = 'assets/demo.js'; sc.onload = ok; sc.onerror = mal;
        document.head.append(sc);
      });
    }
    return demoPromesa;
  }
  const esAbort = (e) => e && (e.name === 'AbortError');
  function errorTexto(e) {
    if (esAbort(e)) return null;
    if (e instanceof ApiError) return e.message;
    return 'No se pudo hablar con el motor. ¿La USB sigue conectada?';
  }

  // ================= Estado global =================
  const S = {
    conectado: null, // null = aún no se sabe
    estado: null,
    autoLanzado: false,
    syncCorriendo: false,
    categorias: [],
    tab: 'viables',
    vistas: {}, // nombre → {montada, cargar(), sucia}
    elegidos: [],
    cacheProd: new Map(),
  };

  // ================= Conexión con el motor =================
  let pollTimer = null;
  let contador = 0;
  async function sondear() {
    clearTimeout(pollTimer);
    if (REMOTO) {
      alDesconectar();
      $('#reintento').textContent = '';
      $('#usb-txt').textContent = 'Abre tu bitácora con la USB';
      return;
    }
    let est = null;
    try { est = await api('GET', '/api/estado', { timeout: 4000 }); } catch { est = null; }
    if (est && typeof est === 'object' && est.ok !== false) await alConectar(est);
    else alDesconectar();
    const corriendo = est && ((est.sync && est.sync.corriendo) || (est.fotos && est.fotos.corriendo));
    const espera = !S.conectado ? 3000 : corriendo ? 2500 : 10000;
    if (!S.conectado) cuentaAtras(espera);
    pollTimer = setTimeout(sondear, document.hidden && S.conectado ? 30000 : espera);
  }
  function cuentaAtras(ms) {
    let seg = Math.round(ms / 1000);
    const el = $('#reintento');
    clearInterval(contador);
    const pintar = () => { el.textContent = seg > 0 ? `Buscando el motor… nuevo intento en ${seg} s` : 'Buscando el motor…'; };
    pintar();
    contador = setInterval(() => { seg--; pintar(); if (seg <= 0) clearInterval(contador); }, 1000);
  }
  async function alConectar(est) {
    const antes = S.conectado;
    const corriaAntes = S.syncCorriendo;
    S.estado = est;
    S.conectado = true;
    S.syncCorriendo = !!(est.sync && est.sync.corriendo);
    pintarEstado();
    if (antes !== true) {
      clearInterval(contador);
      $('#offline').hidden = true;
      mostrarTab(S.tab, true);
      cargarCategorias();
      if (!S.autoLanzado) {
        S.autoLanzado = true; // UNA vez por conexión
        try {
          const r = await api('POST', '/api/sync/auto');
          if (r && r.iniciado === 'completa') aviso('Empezó la actualización del catálogo de hoy. Puedes buscar con la data anterior mientras tanto.');
          else if (r && r.iniciado === 'novedades') aviso('Buscando productos nuevos en Dropi…');
          setTimeout(sondear, 800);
        } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
      }
    } else if (corriaAntes && !S.syncCorriendo) {
      aviso('Catálogo actualizado.', 'ok');
      for (const v of Object.values(S.vistas)) v.sucia = true;
      cargarCategorias();
      mostrarTab(S.tab, true);
    }
  }
  function alDesconectar() {
    if (S.conectado === false) return;
    S.conectado = false;
    S.autoLanzado = false; // la próxima conexión vuelve a llamar /api/sync/auto
    S.syncCorriendo = false;
    pintarEstado();
    for (const id of ['viables', 'buscar', 'mercado', 'elegidos', 'proveedores']) $('#view-' + id).hidden = true;
    $('#offline').hidden = false;
    if ($('#ficha').open) $('#ficha').close();
  }
  function pintarEstado() {
    const usb = $('#usb'); const est = S.estado;
    if (!S.conectado) {
      usb.dataset.estado = S.conectado === false ? 'off' : 'buscando';
      $('#usb-txt').textContent = S.conectado === false ? 'USB desconectada' : 'Buscando USB…';
      $('#sync').hidden = true; $('#aviso-login').hidden = true;
      $('#btn-novedades').hidden = true; $('#btn-pausar').hidden = true;
      $('#meta-extra').textContent = '';
      return; // conserva "Última actualización" de la conexión anterior
    }
    usb.dataset.estado = 'ok';
    $('#usb-txt').textContent = 'USB conectada';
    // Última actualización
    const ult = $('#ultima');
    const hoy = est.ultima_completa && diaBogota(parseFecha(est.ultima_completa) || new Date(0)) === diaBogota();
    vaciar(ult, 'Última actualización: ',
      h('span', { class: est.ultima_completa ? (hoy ? 'hoy' : 'viejo') : 'viejo', title: est.ultima_completa ? hace(est.ultima_completa) : '' },
        est.ultima_completa ? fmtFechaHora(est.ultima_completa) : 'todavía no hay un barrido completo'),
      est.ultima_completa && !hoy ? ' (no es de hoy)' : '');
    const extra = [];
    if (n(est.activos) != null) extra.push(`${num(est.activos)} productos activos`);
    if (est.ultima_novedades) extra.push(`novedades ${hace(est.ultima_novedades)}`);
    if (DEMO) extra.push('MODO DEMO (datos de ejemplo)');
    $('#meta-extra').textContent = extra.join(' · ');
    // Avance de la sincronización
    const sy = est.sync || {}; const fo = est.fotos || {};
    const box = $('#sync');
    const fotosCorriendo = !!fo.corriendo && n(fo.total) > 0;
    box.hidden = !sy.corriendo && !fotosCorriendo;
    if (sy.corriendo) {
      const tipo = sy.tipo === 'completa' ? 'Actualizando el catálogo completo' : 'Buscando productos nuevos';
      $('#sync-titulo').textContent = tipo + '.';
      const det = [];
      if (n(sy.pagina) != null) det.push(`Página ${num(sy.pagina)}`);
      if (n(sy.productos) != null) det.push(`${num(sy.productos)} productos`);
      if (n(sy.eta_min) != null) det.push(sy.eta_min <= 1 ? 'falta menos de 1 min' : `faltan ~${num(Math.ceil(sy.eta_min))} min`);
      if (sy.mensaje) det.push(String(sy.mensaje));
      det.push(est.ultima_completa ? 'Mientras tanto buscas con la data del ' + fmtDia(est.ultima_completa) + '.' : 'Los resultados se irán llenando.');
      $('#sync-detalle').textContent = det.join(' · ');
      const bar = $('#sync-bar'); const total = n(est.total_productos) || n(est.activos);
      let pct = null;
      if (sy.tipo === 'completa' && total && n(sy.productos) != null) pct = Math.min(99, (sy.productos / total) * 100);
      bar.parentElement.classList.toggle('indeterminado', pct == null);
      bar.style.width = pct == null ? '' : pct.toFixed(1) + '%';
    } else if (fotosCorriendo) {
      $('#sync-titulo').textContent = 'Procesando fotos para la búsqueda por imagen.';
      $('#sync-detalle').textContent = 'Puedes usar la bitácora con normalidad.';
      const bar = $('#sync-bar'); bar.parentElement.classList.remove('indeterminado');
      bar.style.width = Math.min(100, (fo.procesadas / fo.total) * 100).toFixed(1) + '%';
    }
    const ff = $('#sync-fotos');
    ff.hidden = !(sy.corriendo && fotosCorriendo);
    if (!ff.hidden) ff.textContent = `Fotos procesadas: ${num(fo.procesadas)} de ${num(fo.total)} (${Math.floor((fo.procesadas / fo.total) * 100)} %)`;
    $('#aviso-login').hidden = !est.necesita_login;
    $('#btn-pausar').hidden = !sy.corriendo;
    $('#btn-novedades').hidden = !!sy.corriendo || !!est.necesita_login;
  }

  async function cargarCategorias() {
    try {
      const r = await api('GET', '/api/categorias');
      S.categorias = (Array.isArray(r) ? r : (r && r.items) || []).filter((c) => c && c.nombre)
        .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      document.querySelectorAll('select[data-categorias]').forEach(llenarCategorias);
    } catch { /* se reintenta en la próxima conexión */ }
  }
  function llenarCategorias(sel) {
    const actual = sel.dataset.valor || sel.value;
    vaciar(sel, h('option', { value: '' }, 'Todas las categorías'),
      S.categorias.map((c) => h('option', { value: c.nombre }, `${c.nombre}${n(c.total) != null ? ` (${num(c.total)})` : ''}`)));
    if (actual && !S.categorias.some((c) => c.nombre === actual)) sel.append(h('option', { value: actual }, actual));
    sel.value = actual || '';
  }

  // ================= Navegación =================
  const TABS = ['viables', 'buscar', 'mercado', 'elegidos', 'proveedores'];
  function tabDeHash() { const t = location.hash.replace('#', '').split('/')[0]; return TABS.includes(t) ? t : null; }
  function mostrarTab(tab, forzar = false) {
    if (!TABS.includes(tab)) tab = 'viables';
    S.tab = tab; guardar('tab', tab);
    document.querySelectorAll('.tabs a').forEach((a) => a.setAttribute('aria-selected', String(a.dataset.tab === tab)));
    if (!S.conectado) return;
    for (const t of TABS) $('#view-' + t).hidden = t !== tab;
    const v = VISTAS[tab];
    let reg = S.vistas[tab];
    if (!reg) { reg = S.vistas[tab] = { sucia: true }; v.montar($('#view-' + tab)); }
    if (reg.sucia || forzar) { reg.sucia = false; v.cargar(); }
  }
  window.addEventListener('hashchange', () => { const t = tabDeHash(); if (t) mostrarTab(t); });
  // En pantallas angostas los filtros se pliegan; el título del panel los abre/cierra.
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('.filtros > h2');
    if (t) t.parentElement.classList.toggle('abierto');
  });

  // ================= Componentes =================
  function imagen(url, alt, cls) {
    const src = urlSegura(url);
    const img = h('img', { loading: 'lazy', decoding: 'async', alt: alt || '', referrerpolicy: 'no-referrer', class: cls || null });
    img.addEventListener('error', () => { img.src = SIN_FOTO; }, { once: true });
    img.src = src || SIN_FOTO;
    return img;
  }
  const SIN_FOTO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f1f5f9"/><path d="M30 66l14-18 10 12 8-9 12 15z" fill="#cbd5e1"/><circle cx="62" cy="38" r="6" fill="#cbd5e1"/></svg>');

  function insignia(tipo) {
    if (!tipo) return null;
    const t = String(tipo).toLowerCase();
    const et = INSIGNIAS.find(([k]) => k === t);
    if (!et) return null;
    return h('span', { class: 'insig insig-' + t, title: 'Proveedor ' + et[1].toLowerCase() }, t === 'exclusivo' ? '★ ' : '', et[1]);
  }
  function puntosDias(nd) {
    const d = Math.max(0, Math.min(7, n(nd) || 0));
    const sost = d >= 5;
    return h('span', { class: 'dias' + (sost ? ' sost' : ''), title: `Bajó de stock ${d} de los últimos 7 días` },
      Array.from({ length: 7 }, (_, i) => h('i', { class: i < d ? 'on' : null })), h('b', { style: { marginLeft: '4px' } }, `${d}/7`));
  }
  function ganancia(p) {
    const c = n(p.costo), sg = n(p.sugerido);
    if (c && sg && sg > c) return { valor: sg - c, pct: Math.round(((sg - c) / sg) * 100) };
    return null;
  }
  function claseStock(st, min = 90) { const v = n(st); return v == null ? '' : v >= min ? 'bueno' : v >= min / 3 ? 'medio' : 'malo'; }
  function claseProv(pf) { const v = n(pf); return v == null ? '' : v <= 3 ? 'bueno' : v <= 4 ? 'medio' : 'malo'; }

  function tarjeta(p, opc = {}) {
    const g = ganancia(p);
    const c30 = n(p.cambio30_pct) != null ? n(p.cambio30_pct) : null;
    const provF = n(p.proveedores_foto);
    const abrir = () => abrirFicha(p.id, p);
    return h('article', {
      class: 'card', tabindex: '0', 'aria-label': p.nombre || 'Producto',
      onclick: abrir, onkeydown: (e) => { if (e.key === 'Enter') abrir(); },
    },
    h('div', { class: 'card-img' },
      imagen(p.imagen_url, p.nombre),
      h('div', { class: 'tags' },
        p.es_nuevo && h('span', { class: 'tag tag-nuevo' }, 'Nuevo'),
        n(p.dias_bajando_7) >= 5 && h('span', { class: 'tag tag-sost' }, 'Mov. sostenido'),
        c30 != null && c30 < 0 && h('span', { class: 'tag tag-baja' }, `↓ ${Math.abs(Math.round(c30))} % en 30 d`),
        n(opc.similitud ?? p.similitud) != null && h('span', { class: 'tag tag-sim' }, `${Math.round(n(opc.similitud ?? p.similitud) * 100)} % parecido`)),
      h('div', { class: 'insignia' }, insignia(p.insignia))),
    h('div', { class: 'card-body' },
      h('h3', { class: 'card-title', title: p.nombre || '' }, p.nombre || `Producto ${p.id}`),
      h('div', { class: 'precio' },
        h('span', { class: 'costo', title: 'Costo proveedor' }, cop(p.costo)),
        n(p.sugerido) != null && h('span', { class: 'sug' }, 'Sug. ', cop(p.sugerido))),
      g && h('div', { class: 'ganancia' }, `Margen ${cop(g.valor)} (${g.pct} %)`),
      h('div', { class: 'stats' },
        h('div', null, h('span', null, 'Stock'), h('b', { class: claseStock(p.stock) }, num(p.stock))),
        h('div', null, h('span', null, 'Mov. 7 d'), h('b', null, num(p.mov7))),
        h('div', { style: { gridColumn: '1 / -1' } }, h('span', null, 'Días bajando'), puntosDias(p.dias_bajando_7)),
        h('div', { title: p.proveedores_estimado ? 'Estimado por nombre (aún sin procesar fotos)' : 'Proveedores con la misma foto' },
          h('span', null, 'Prov. foto'), h('b', { class: claseProv(provF) }, provF == null ? '—' : (p.proveedores_estimado ? '≈' : '') + num(provF))),
        h('div', { title: 'Anuncios activos en la biblioteca (lo revisa Claude)' },
          h('span', null, 'Anuncios'), h('b', { class: n(p.anuncios_activos) > 0 ? 'medio' : '' }, n(p.anuncios_activos) == null ? '—' : num(p.anuncios_activos)))),
      h('div', { class: 'card-acc' },
        h('button', { type: 'button', class: 'btn btn-xs', title: 'Buscar productos con una foto parecida', onclick: (e) => { e.stopPropagation(); buscarParecidos(p); } }, 'Parecidos'),
        h('button', { type: 'button', class: 'btn btn-xs', title: 'Agregar a los 5 de hoy', onclick: (e) => { e.stopPropagation(); agregarHoy(p); } }, '+ Hoy'))));
  }
  function mini(p, extra) {
    return h('div', { class: 'mini', tabindex: '0', onclick: () => abrirFicha(p.id, p), onkeydown: (e) => { if (e.key === 'Enter') abrirFicha(p.id, p); } },
      imagen(p.imagen_url, p.nombre),
      h('div', null, h('div', { class: 'n', title: p.nombre || '' }, p.nombre || `Producto ${p.id}`),
        h('div', null, h('b', null, cop(p.costo)), ' · stock ', num(p.stock)),
        extra ? h('div', { class: 'muted' }, extra) : null,
        p.insignia ? h('div', { style: { marginTop: '4px' } }, insignia(p.insignia)) : null));
  }
  function esqueleto(nn = 8) { return h('div', { class: 'grid' }, Array.from({ length: nn }, () => h('div', { class: 'skel skel-card' }))); }
  function vacio(titulo, texto, ...extra) { return h('div', { class: 'vacio' }, h('h3', null, titulo), texto ? h('p', null, texto) : null, extra); }

  function paginador(total, pagina, por, ir) {
    const paginas = Math.ceil(total / por);
    if (paginas <= 1) return null;
    const nav = h('nav', { class: 'pager', 'aria-label': 'Páginas' });
    const boton = (i, txt, cur) => h('button', { type: 'button', class: 'btn btn-sm', 'aria-current': cur ? 'true' : null, disabled: i < 0 || i >= paginas, onclick: () => ir(i) }, txt);
    nav.append(boton(pagina - 1, '‹ Anterior'));
    const set = new Set([0, paginas - 1, pagina - 2, pagina - 1, pagina, pagina + 1, pagina + 2].filter((i) => i >= 0 && i < paginas));
    let prev = -1;
    for (const i of [...set].sort((a, b) => a - b)) {
      if (i - prev > 1) nav.append(h('span', { class: 'gap' }, '…'));
      nav.append(boton(i, num(i + 1), i === pagina));
      prev = i;
    }
    nav.append(boton(pagina + 1, 'Siguiente ›'));
    return nav;
  }
  function campo(etiqueta, control) { return h('label', { class: 'campo' }, etiqueta, control); }
  function selectDe(opciones, valor, props = {}) {
    const sel = h('select', { class: 'input', ...props }, opciones.map(([v, t]) => h('option', { value: v }, t)));
    sel.value = valor ?? ''; return sel;
  }
  function selectCategorias(valor) {
    const sel = h('select', { class: 'input', 'data-categorias': '', dataset: { valor: valor || '' } });
    llenarCategorias(sel); return sel;
  }
  function itemsDe(r) { return Array.isArray(r) ? r : (r && Array.isArray(r.items) ? r.items : []); }

  // Grilla paginada reutilizable
  function crearResultados(cont) {
    let ctrl = null;
    return async function cargar({ titulo, consulta, pagina = 0, ir, encabezado, vacioEl, local }) {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController(); const miCtrl = ctrl;
      const viejo = cont.querySelector('.grid');
      if (viejo) cont.prepend(h('div', { class: 'cargando-linea' })); else vaciar(cont, esqueleto());
      try {
        const r = local ? local : await consulta(miCtrl.signal);
        if (miCtrl.signal.aborted) return;
        const items = itemsDe(r);
        const total = n(r && r.total) != null ? n(r.total) : items.length;
        const por = r && n(r.por) ? n(r.por) : POR_PAGINA;
        const desde = pagina * por;
        vaciar(cont,
          h('div', { class: 'res-head' },
            h('div', null, total ? [h('strong', null, num(total)), ' ', titulo, items.length < total ? ` · mostrando ${num(desde + 1)}–${num(desde + items.length)}` : ''] : null),
            encabezado || null),
          items.length ? h('div', { class: 'grid' }, items.map((p) => tarjeta(p))) : (vacioEl || vacio('Sin resultados', 'Prueba con otros filtros.')),
          paginador(total, pagina, por, (i) => { ir(i); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
      } catch (e) {
        if (esAbort(e)) return;
        vaciar(cont, vacio('No se pudieron cargar los productos', errorTexto(e), h('button', { type: 'button', class: 'btn', onclick: () => ir(pagina) }, 'Reintentar')));
      }
    };
  }

  // ================= Vista: Viables hoy =================
  const Viables = (() => {
    let p = { ...VIAB_DEF, ...leer('viab', {}) };
    let pagina = 0; let cont; let cargarRes; let resumen;
    function query() {
      return {
        stock_min: p.stock_min, excluir: p.excluir, prov_max: p.prov_max,
        insignia: p.exigir_insignia ? p.insignias : '', sin_anuncios: p.sin_anuncios ? 1 : '',
        cat: p.cat, costo_min: p.costo_min, costo_max: p.costo_max, orden: p.orden, pagina, por: POR_PAGINA,
      };
    }
    function criterios() {
      const c = [`Stock ≥ ${num(p.stock_min)}`];
      if (p.excluir) c.push(`Sin ${p.excluir}`);
      if (n(p.prov_max) != null) c.push(`≤ ${p.prov_max} proveedores por foto`);
      if (p.exigir_insignia) c.push('Con insignia: ' + p.insignias.map((i) => INSIGNIAS.find(([k]) => k === i)?.[1]).filter(Boolean).join(', '));
      if (p.sin_anuncios) c.push('Nadie lo pauta con landing');
      if (p.cat) c.push(p.cat);
      return h('div', { class: 'criterios' }, c.map((t) => h('span', { class: 'criterio' }, t)));
    }
    const cambiar = debounce(() => { guardar('viab', p); pagina = 0; cargar(); }, 350);
    function montar(root) {
      const inp = (k, props = {}) => h('input', { class: 'input', type: 'number', min: '0', inputmode: 'numeric', value: p[k], oninput: (e) => { p[k] = e.target.value === '' ? '' : Number(e.target.value); cambiar(); }, ...props });
      const chk = (k, txt) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!p[k], onchange: (e) => { p[k] = e.target.checked; cambiar(); } }), h('span', null, txt));
      const form = h('aside', { class: 'panel filtros' },
        h('h2', null, 'Parámetros de viabilidad'),
        campo('Stock mínimo (real)', inp('stock_min')),
        campo('Proveedores por foto (máximo)', inp('prov_max', { min: '1' })),
        campo('Excluir categorías (separadas por coma)', h('input', { class: 'input', value: p.excluir, oninput: (e) => { p.excluir = e.target.value; cambiar(); } })),
        chk('sin_anuncios', 'Que nadie lo esté pautando con landing'),
        h('div', { class: 'grupo' },
          chk('exigir_insignia', 'Exigir proveedor con insignia'),
          h('div', { style: { paddingLeft: '24px' } }, INSIGNIAS.map(([k, t]) => h('label', { class: 'check' },
            h('input', { type: 'checkbox', checked: p.insignias.includes(k), onchange: (e) => { p.insignias = e.target.checked ? [...new Set([...p.insignias, k])] : p.insignias.filter((x) => x !== k); cambiar(); } }),
            insignia(k)))),
          h('p', { class: 'muted', style: { fontSize: '12px', margin: '4px 0 10px' } }, 'Dropi no entrega la insignia: márcala tú en la ficha del producto o en Proveedores.')),
        h('div', { class: 'grupo' },
          campo('Categoría', (() => { const s2 = selectCategorias(p.cat); s2.addEventListener('change', () => { p.cat = s2.value; s2.dataset.valor = s2.value; cambiar(); }); return s2; })()),
          h('div', { class: 'fila2' },
            campo('Costo desde', inp('costo_min', { placeholder: '$' })),
            campo('Costo hasta', inp('costo_max', { placeholder: '$' }))),
          campo('Ordenar por', selectDe(ORDENES, p.orden, { onchange: (e) => { p.orden = e.target.value; cambiar(); } }))),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => { p = { ...VIAB_DEF }; guardar('viab', p); root.replaceChildren(); montar(root); cargar(); } }, 'Restablecer valores'));
      cont = h('div');
      resumen = h('div');
      root.append(
        h('div', { class: 'view-head' }, h('div', null, h('h1', null, 'Viables hoy'), h('p', null, 'Productos que pasan todos tus parámetros, ordenados por potencial.')), resumen),
        h('div', { class: 'layout' }, form, cont));
      cargarRes = crearResultados(cont);
    }
    function cargar() {
      vaciar(resumen, criterios());
      return cargarRes({
        titulo: 'productos viables', pagina,
        consulta: (signal) => api('GET', '/api/viables', { query: query(), signal }),
        ir: (i) => { pagina = i; cargar(); },
        encabezado: S.syncCorriendo ? h('span', { class: 'muted', style: { fontSize: '12.5px' } }, 'Mostrando la data anterior mientras se actualiza') : null,
        vacioEl: vacio('Ningún producto pasa todos los filtros', 'Afloja un parámetro (por ejemplo el stock mínimo o la insignia) o espera a que termine la actualización.'),
      });
    }
    return { montar, cargar };
  })();

  // ================= Vista: Buscador =================
  const Buscador = (() => {
    let f = { ...BUSQ_DEF, ...leer('busq', {}), q: '', proveedor: '' };
    let pagina = 0; let foto = null; // {tipo:'archivo'|'url'|'producto', archivo, url, producto, vista}
    let root, cont, entrada, fotoBox, cargarRes, chipsSolo, provBox;
    const filtrosQuery = () => ({
      cat: f.cat, costo_min: f.costo_min, costo_max: f.costo_max, stock_min: f.stock_min, solo: f.solo, prov_max: f.prov_max,
      excluir: f.excluir_sex ? 'Sex Shop' : '', orden: f.orden, proveedor: f.proveedor,
    });
    const cambiar = debounce(() => { guardar('busq', { ...f, q: '', proveedor: '' }); pagina = 0; cargar(); }, 350);
    function montar(r) {
      root = r;
      entrada = h('input', { type: 'search', placeholder: 'Busca como quieras: “masajeador”, “masajeadro”, “pistola de masaje”, un ID…', 'aria-label': 'Buscar productos', enterkeyhint: 'search', autocomplete: 'off' });
      const archivo = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { const fl = e.target.files && e.target.files[0]; if (fl) usarArchivo(fl); e.target.value = ''; } });
      const formBusq = h('form', { class: 'searchbar', role: 'search', onsubmit: (e) => { e.preventDefault(); enviarTexto(); } },
        entrada,
        h('button', { type: 'button', class: 'cam', title: 'Buscar por foto (también puedes arrastrarla o pegarla con Ctrl+V)', 'aria-label': 'Buscar por foto', onclick: () => archivo.click() },
          s('svg', { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: '#334155', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
            s('path', { d: 'M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }), s('circle', { cx: 12, cy: 13, r: 4 }))),
        h('button', { type: 'submit', class: 'btn btn-primary' }, 'Buscar'), archivo);
      fotoBox = h('div');
      provBox = h('div');
      const inp = (k, props = {}) => h('input', { class: 'input', type: 'number', min: '0', inputmode: 'numeric', value: f[k], oninput: (e) => { f[k] = e.target.value === '' ? '' : Number(e.target.value); cambiar(); }, ...props });
      chipsSolo = h('div', { class: 'chips' }, SOLO.map(([k, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(f.solo === k), dataset: { k }, onclick: () => { f.solo = k; marcarSolo(); cambiar(); } }, t)));
      const catSel = selectCategorias(f.cat); catSel.addEventListener('change', () => { f.cat = catSel.value; catSel.dataset.valor = catSel.value; cambiar(); });
      const filtros = h('aside', { class: 'panel filtros' },
        h('h2', null, 'Filtros'),
        campo('Categoría', catSel),
        h('div', { class: 'fila2' }, campo('Costo desde', inp('costo_min', { placeholder: '$' })), campo('Costo hasta', inp('costo_max', { placeholder: '$' }))),
        h('div', { class: 'fila2' }, campo('Stock mínimo', inp('stock_min')), campo('Prov. por foto ≤', inp('prov_max', { min: '1', placeholder: 'Todos' }))),
        h('div', { class: 'campo' }, 'Mostrar', h('div', { style: { marginTop: '6px' } }, chipsSolo)),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.excluir_sex, onchange: (e) => { f.excluir_sex = e.target.checked; cambiar(); } }), h('span', null, 'Ocultar Sex Shop')),
        h('div', { class: 'grupo' }, campo('Ordenar por', selectDe(ORDENES, f.orden, { onchange: (e) => { f.orden = e.target.value; cambiar(); } }))));
      cont = h('div');
      root.append(
        h('div', { class: 'view-head' }, h('div', null, h('h1', null, 'Buscador'), h('p', null, 'Encuentra el producto aunque tenga otro nombre o esté mal escrito. También por foto.'))),
        formBusq,
        h('p', { class: 'pista' }, 'Consejo: arrastra una foto aquí o pégala con Ctrl+V para buscar productos iguales. Presiona “/” para escribir.'),
        fotoBox, provBox,
        h('div', { class: 'layout' }, filtros, cont));
      cargarRes = crearResultados(cont);
    }
    function marcarSolo() { chipsSolo.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.k === f.solo))); }
    function enviarTexto() {
      const t = entrada.value.trim();
      if (/^https?:\/\/\S+\.(jpe?g|png|webp|gif|avif)(\?\S*)?$/i.test(t)) { ponerFoto({ tipo: 'url', url: t, vista: t }); entrada.value = ''; return; }
      foto = null; pintarFoto(); f.q = t; pagina = 0; cargar();
    }
    function pintarFoto() {
      if (!foto) { fotoBox.replaceChildren(); return; }
      vaciar(fotoBox, h('div', { class: 'foto-query' },
        imagen(foto.vista, 'Foto buscada'),
        h('div', { class: 'txt' }, h('strong', null, 'Buscando por foto'), h('div', { class: 'muted' }, foto.tipo === 'producto' ? `Parecidos a: ${foto.nombre || 'producto ' + foto.producto}` : 'Productos con una foto parecida, de cualquier proveedor.')),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => { if (foto && foto.blobUrl) URL.revokeObjectURL(foto.blobUrl); foto = null; pintarFoto(); cargar(); } }, 'Quitar foto')));
    }
    function pintarProv() {
      if (!f.proveedor) { provBox.replaceChildren(); return; }
      vaciar(provBox, h('div', { class: 'foto-query' }, h('div', { class: 'txt' }, h('strong', null, `Solo productos del proveedor #${f.proveedor}`)),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => { f.proveedor = ''; pintarProv(); pagina = 0; cargar(); } }, 'Quitar')));
    }
    function ponerFoto(fq) {
      if (foto && foto.blobUrl && foto.blobUrl !== fq.blobUrl) URL.revokeObjectURL(foto.blobUrl);
      foto = fq; pagina = 0;
      if (S.tab !== 'buscar' || !cont) {
        if (S.vistas.buscar) S.vistas.buscar.sucia = true; // se carga al mostrar la pestaña
        location.hash = '#buscar';
        return;
      }
      pintarFoto(); cargar();
    }
    async function usarArchivo(archivo) {
      if (!archivo || !/^image\//.test(archivo.type)) { aviso('Ese archivo no es una imagen.', 'error'); return; }
      const reducido = await reducirImagen(archivo).catch(() => archivo);
      const blobUrl = URL.createObjectURL(reducido);
      ponerFoto({ tipo: 'archivo', archivo: reducido, vista: blobUrl, blobUrl });
    }
    function cargar() {
      if (!cont) return;
      if (foto) {
        return cargarRes({
          titulo: 'productos parecidos por foto', pagina: 0, ir: () => cargar(),
          consulta: (signal) => {
            const q = filtrosQuery();
            if (foto.tipo === 'archivo') { const fd = new FormData(); fd.append('imagen', foto.archivo, foto.archivo.name || 'foto.jpg'); return api('POST', '/api/buscar_foto', { query: q, form: fd, signal, timeout: 60000 }); }
            return api('POST', '/api/buscar_foto', { query: q, body: foto.tipo === 'url' ? { url: foto.url } : { producto_id: foto.producto }, signal, timeout: 60000 });
          },
          vacioEl: vacio('No encontramos productos parecidos', 'Puede que las fotos aún se estén procesando, o que los filtros (stock mínimo, categoría) sean muy estrictos.'),
        });
      }
      return cargarRes({
        titulo: f.q ? `resultados para “${f.q}”` : 'productos en el catálogo', pagina,
        consulta: (signal) => api('GET', '/api/buscar', { query: { q: f.q, ...filtrosQuery(), orden: f.q && f.orden === 'score' ? 'relevancia' : f.orden, pagina, por: POR_PAGINA }, signal }),
        ir: (i) => { pagina = i; cargar(); },
        encabezado: S.syncCorriendo ? h('span', { class: 'muted', style: { fontSize: '12.5px' } }, 'Buscando en la data anterior mientras se actualiza') : null,
        vacioEl: vacio(f.q ? `Nada para “${f.q}”` : 'Sin resultados', 'Prueba con menos filtros, baja el stock mínimo o busca por foto.'),
      });
    }
    function buscarTexto(q, extra = {}) {
      Object.assign(f, extra); f.q = q || ''; foto = null; pagina = 0;
      if (root) { root.replaceChildren(); montar(root); } // rehace los filtros con los valores nuevos
      if (S.tab === 'buscar' && cont) cargar();
      else { if (S.vistas.buscar) S.vistas.buscar.sucia = true; location.hash = '#buscar'; }
    }
    function porProducto(p) { ponerFoto({ tipo: 'producto', producto: p.id, nombre: p.nombre, vista: p.imagen_url }); }
    function porProveedor(id) { buscarTexto('', { proveedor: String(id), stock_min: 0 }); }
    return { montar, cargar: () => { if (entrada) { entrada.value = f.q; pintarFoto(); pintarProv(); } return cargar(); }, usarArchivo, buscarTexto, porProducto, porProveedor, foco: () => entrada && entrada.focus() };
  })();
  function buscarParecidos(p) { if ($('#ficha').open) $('#ficha').close(); Buscador.porProducto(p); }

  function reducirImagen(archivo, max = 640) {
    return new Promise((ok, mal) => {
      const url = URL.createObjectURL(archivo);
      const img = new Image();
      img.onload = () => {
        const esc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? ok(new File([b], 'foto.jpg', { type: 'image/jpeg' })) : mal(new Error('sin blob'))), 'image/jpeg', 0.9);
      };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('imagen inválida')); };
      img.src = url;
    });
  }

  // Pegar (Ctrl+V) y arrastrar fotos: funcionan en cualquier pestaña y llevan al Buscador.
  document.addEventListener('paste', (e) => {
    if (!S.conectado) return;
    const it = [...(e.clipboardData?.items || [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (!it) return;
    e.preventDefault();
    Buscador.usarArchivo(it.getAsFile());
  });
  let arrastres = 0;
  const tieneArchivo = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => { if (!S.conectado || !tieneArchivo(e)) return; arrastres++; $('#drop-overlay').hidden = false; });
  document.addEventListener('dragleave', () => { arrastres = Math.max(0, arrastres - 1); if (!arrastres) $('#drop-overlay').hidden = true; });
  document.addEventListener('dragover', (e) => { if (tieneArchivo(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    arrastres = 0; $('#drop-overlay').hidden = true;
    if (!tieneArchivo(e)) return;
    e.preventDefault();
    if (!S.conectado) return;
    const fl = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
    if (!fl) { aviso('Arrastra una imagen (JPG, PNG o WebP).', 'error'); return; }
    Buscador.usarArchivo(fl);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') && !$('#ficha').open && S.conectado) {
      e.preventDefault(); if (S.tab !== 'buscar') location.hash = '#buscar'; setTimeout(() => Buscador.foco(), 50);
    }
  });

  // ================= Vista: Mercado =================
  const Mercado = (() => {
    let colStock, colAnuncios, vivo;
    function montar(root) {
      colStock = h('div'); colAnuncios = h('div'); vivo = h('div');
      root.append(
        h('div', { class: 'view-head' }, h('div', null, h('h1', null, 'Mercado'), h('p', null, 'Señales de lo que se está vendiendo: stock que baja día tras día y anuncios que llevan varios días activos.'))),
        h('div', { class: 'mercado' },
          h('section', { class: 'panel' }, h('h2', null, 'Movimiento sostenido · stock bajando ≥ 5 de 7 días'), colStock, vivo),
          h('section', { class: 'panel' }, h('h2', null, 'Anuncios activos de 5 a 8 días'), colAnuncios)));
    }
    async function cargar() {
      vaciar(colStock, h('div', { class: 'skel', style: { height: '90px' } }));
      vaciar(colAnuncios, h('div', { class: 'skel', style: { height: '90px' } }));
      vaciar(vivo);
      try {
        const r = await api('GET', '/api/senales');
        const todas = itemsDe(r).slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
        const st = todas.filter((x) => x.fuente === 'stock');
        const an = todas.filter((x) => x.fuente !== 'stock');
        vaciar(colStock, st.length ? st.map(senal) : h('p', { class: 'muted' }, 'Aún no hay señales escritas. Abajo ves lo que el motor detecta solo.'));
        vaciar(colAnuncios, an.length ? an.map(senal) : vacio('Sin señales de anuncios todavía', 'Cuando Claude revise la Biblioteca de anuncios, aquí aparecerán los productos con anuncios activos de 5 a 8 días.'));
      } catch (e) {
        if (esAbort(e)) return;
        vaciar(colStock, h('p', { class: 'muted' }, errorTexto(e)));
        vaciar(colAnuncios, h('p', { class: 'muted' }, errorTexto(e)));
      }
      // Detección automática a partir del stock diario
      try {
        const r = await api('GET', '/api/buscar', { query: { solo: 'sostenido', orden: 'mov', stock_min: 1, excluir: 'Sex Shop', por: 12, pagina: 0 } });
        const items = itemsDe(r);
        vaciar(vivo, h('div', { class: 'res-head', style: { marginTop: '14px' } },
          h('strong', null, 'Detectado hoy por el motor'),
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => Buscador.buscarTexto('', { solo: 'sostenido', orden: 'mov' }) }, `Ver todos${n(r && r.total) ? ` (${num(r.total)})` : ''}`)),
        items.length ? h('div', { class: 'mini-grid' }, items.map((p) => mini(p, `Mov. 7 d: ${num(p.mov7)} · ${num(p.dias_bajando_7)}/7 días`)))
          : h('p', { class: 'muted' }, 'Se necesitan al menos 5 días de fotos de stock para detectar movimiento sostenido.'));
      } catch { /* opcional */ }
    }
    function senal(x) {
      const d = x.datos && typeof x.datos === 'object' ? x.datos : {};
      const ids = lista(d.producto_ids || d.productos_ids || d.ids).map(Number).filter(Boolean);
      const prods = Array.isArray(d.productos) ? d.productos.filter((p) => p && typeof p === 'object' && p.id) : [];
      const consulta = d.q || d.busqueda || d.consulta || d.palabra || '';
      const kv = Object.entries(d).filter(([k, v]) => !['producto_ids', 'productos_ids', 'ids', 'productos', 'q', 'busqueda', 'consulta', 'palabra'].includes(k) && (typeof v !== 'object' || v === null));
      const zona = h('div');
      const verRel = async () => {
        if (prods.length) { vaciar(zona, h('div', { class: 'mini-grid' }, prods.map((p) => mini(p)))); return; }
        if (ids.length) {
          vaciar(zona, h('div', { class: 'skel', style: { height: '120px', marginTop: '10px' } }));
          const res = await Promise.all(ids.slice(0, 12).map((id) => obtenerProducto(id).catch(() => null)));
          vaciar(zona, h('div', { class: 'mini-grid' }, res.filter(Boolean).map((p) => mini(p))));
          return;
        }
        Buscador.buscarTexto(String(consulta || x.titulo || ''), { solo: '' });
      };
      return h('article', { class: 'senal' },
        h('div', { class: 'senal-head' }, h('span', null, x.fuente === 'stock' ? 'Stock' : 'Anuncios'), h('span', null, x.fecha ? fmtDia(x.fecha) : '')),
        h('h3', null, x.titulo || 'Señal'),
        kv.length ? h('dl', { class: 'kv' }, kv.slice(0, 8).flatMap(([k, v]) => [h('dt', null, k.replace(/_/g, ' ')), h('dd', null, typeof v === 'number' ? num(v) : String(v))])) : null,
        h('button', { type: 'button', class: 'btn btn-sm', onclick: verRel }, 'Ver productos relacionados'),
        zona);
    }
    return { montar, cargar };
  })();

  // ================= Elegidos =================
  async function obtenerProducto(id) {
    if (S.cacheProd.has(id)) return S.cacheProd.get(id);
    const p = await api('GET', `/api/producto/${encodeURIComponent(id)}`);
    S.cacheProd.set(id, p);
    return p;
  }
  async function cargarElegidos() {
    const r = await api('GET', '/api/elegidos');
    S.elegidos = itemsDe(r).map((e) => ({ ...e, estado: normEstado(e.estado), dia: String(e.dia || '').slice(0, 10) }));
    return S.elegidos;
  }
  async function agregarHoy(p) {
    const dia = diaBogota();
    try {
      await cargarElegidos();
      const hoy = S.elegidos.filter((e) => e.dia === dia);
      if (hoy.some((e) => Number(e.producto_id) === Number(p.id))) { aviso('Ese producto ya está en los 5 de hoy.'); return; }
      if (hoy.length >= 5) { aviso('Ya tienes 5 productos hoy. Quita uno en “Elegidos” para agregar otro.', 'error'); return; }
      await api('POST', '/api/elegidos', { body: { dia, producto_id: p.id, estado: 'por_validar', notas: '' } });
      if (p.nombre) S.cacheProd.set(p.id, { ...(S.cacheProd.get(p.id) || {}), ...p });
      aviso(`Agregado a los 5 de hoy (${hoy.length + 1}/5).`, 'ok');
      if (S.vistas.elegidos) S.vistas.elegidos.sucia = true;
    } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
  }

  const Elegidos = (() => {
    let hoyBox, histBox, filtro = '';
    function montar(root) {
      hoyBox = h('div'); histBox = h('div');
      const chips = h('div', { class: 'chips' }, [['', 'Todos'], ...ESTADOS].map(([k, t]) => h('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(filtro === k), dataset: { k },
        onclick: (e) => { filtro = k; chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.k === filtro))); pintarHist(); e.currentTarget.blur(); },
      }, t)));
      root.append(
        h('div', { class: 'view-head' }, h('div', null, h('h1', null, 'Los 5 de hoy'), h('p', null, fmtDia(new Date(), true)))),
        hoyBox,
        h('div', { class: 'view-head', style: { marginTop: '30px' } }, h('div', null, h('h1', null, 'Historial'), h('p', null, 'Todo lo que has elegido, con su estado y tus notas.')), chips),
        histBox);
    }
    async function cargar() {
      vaciar(hoyBox, h('div', { class: 'skel', style: { height: '120px' } }));
      try { await cargarElegidos(); } catch (e) { if (!esAbort(e)) vaciar(hoyBox, vacio('No se pudieron cargar los elegidos', errorTexto(e))); return; }
      const dia = diaBogota();
      const hoy = S.elegidos.filter((e) => e.dia === dia);
      const slots = h('div', { class: 'slots' });
      hoy.slice(0, 5).forEach((e, i) => slots.append(fila(e, i + 1)));
      for (let i = hoy.length; i < 5; i++) {
        slots.append(h('div', { class: 'slot-vacio' }, h('span', { class: 'slot-num' }, String(i + 1)),
          h('span', null, 'Espacio libre. Elige desde ', h('a', { href: '#viables' }, 'Viables hoy'), ' o el ', h('a', { href: '#buscar' }, 'Buscador'), ' con el botón “+ Hoy”.')));
      }
      vaciar(hoyBox, h('p', { class: 'muted', style: { margin: '-6px 0 12px' } }, `${hoy.length} de 5 elegidos`), slots);
      pintarHist();
    }
    function pintarHist() {
      const dia = diaBogota();
      const pas = S.elegidos.filter((e) => e.dia !== dia && (!filtro || e.estado === filtro));
      if (!pas.length) { vaciar(histBox, vacio(filtro ? 'Nada con ese estado' : 'Aún no hay historial', 'Los días anteriores aparecerán aquí.')); return; }
      const porDia = new Map();
      for (const e of pas.sort((a, b) => b.dia.localeCompare(a.dia))) { if (!porDia.has(e.dia)) porDia.set(e.dia, []); porDia.get(e.dia).push(e); }
      vaciar(histBox, [...porDia].map(([d, arr]) => h('section', { class: 'historial-dia' }, h('h3', null, fmtDia(d, true)), h('div', { class: 'slots' }, arr.map((e) => fila(e, null))))));
    }
    function fila(e, numero) {
      const base = e.producto && typeof e.producto === 'object' ? e.producto : (e.nombre ? e : null);
      const pid = e.producto_id;
      const img = imagen(base && base.imagen_url, '');
      const titulo = h('h3', null, (base && base.nombre) || `Producto ${pid}`);
      const precio = h('div', { class: 'muted', style: { fontSize: '13px' } }, base ? [cop(base.costo), base.sugerido ? ` · sug. ${cop(base.sugerido)}` : '', ` · stock ${num(base.stock)}`] : 'Cargando…');
      const insBox = h('div', { style: { marginTop: '4px' } }, base ? insignia(base.insignia) : null);
      if (!base) {
        obtenerProducto(pid).then((p) => {
          titulo.textContent = p.nombre || `Producto ${pid}`;
          img.src = urlSegura(p.imagen_url) || SIN_FOTO;
          vaciar(precio, cop(p.costo), p.sugerido ? ` · sug. ${cop(p.sugerido)}` : '', ` · stock ${num(p.stock)}`);
          vaciar(insBox, insignia(p.insignia));
        }).catch(() => { precio.textContent = 'No se encontró el producto en el catálogo.'; });
      }
      const abrir = () => abrirFicha(pid, base || undefined);
      img.addEventListener('click', abrir); titulo.addEventListener('click', abrir);
      const ok = h('div', { class: 'guardado' });
      const guardarE = async () => {
        try {
          await api('POST', '/api/elegidos', { body: { dia: e.dia, producto_id: pid, estado: e.estado, notas: e.notas || '' } });
          ok.textContent = 'Guardado ✓'; setTimeout(() => { ok.textContent = ''; }, 1800);
        } catch (er) { const m = errorTexto(er); if (m) aviso(m, 'error'); }
      };
      const sel = selectDe(ESTADOS, e.estado, { class: 'input estado-sel est-' + e.estado, 'aria-label': 'Estado' });
      sel.addEventListener('change', () => { e.estado = sel.value; sel.className = 'input estado-sel est-' + e.estado; guardarE(); });
      const notas = h('textarea', { class: 'input', placeholder: 'Notas: ángulos, competencia, landing, resultados…', 'aria-label': 'Notas', value: e.notas || '' });
      const guardarNotas = debounce(() => { e.notas = notas.value; guardarE(); }, 900);
      notas.addEventListener('input', guardarNotas);
      const quitar = h('button', { type: 'button', class: 'btn btn-xs', title: 'Quitar de la lista', onclick: async () => {
        if (!confirm('¿Quitar este producto de la lista de ' + fmtDia(e.dia) + '?')) return;
        try { await api('DELETE', `/api/elegidos/${encodeURIComponent(e.dia)}/${encodeURIComponent(pid)}`); aviso('Quitado.'); cargar(); } catch (er) { const m = errorTexto(er); if (m) aviso(m, 'error'); }
      } }, 'Quitar');
      return h('div', { class: 'slot' },
        h('span', { class: 'slot-num' }, numero ? String(numero) : '•'),
        img,
        h('div', null, titulo, precio, insBox, h('div', { style: { marginTop: '8px', maxWidth: '200px' } }, sel)),
        h('div', { class: 'slot-notas' }, notas, ok),
        h('div', { class: 'slot-acc', style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
          h('button', { type: 'button', class: 'btn btn-xs', onclick: abrir }, 'Ver ficha'), quitar));
    }
    return { montar, cargar };
  })();

  // ================= Proveedores =================
  const Proveedores = (() => {
    let todos = [], filtroTxt = '', filtroIns = '', pagina = 0, cuerpo;
    const POR = 50;
    function montar(root) {
      cuerpo = h('div');
      const buscar = h('input', { class: 'input', type: 'search', placeholder: 'Buscar por ID o nombre', style: { maxWidth: '260px' }, oninput: debounce((e) => { filtroTxt = e.target.value.trim().toLowerCase(); pagina = 0; pintar(); }, 200) });
      const ins = selectDe([['', 'Todas las insignias'], ['con', 'Con insignia'], ['sin', 'Sin insignia'], ...INSIGNIAS], filtroIns, { style: { maxWidth: '200px' }, onchange: (e) => { filtroIns = e.target.value; pagina = 0; pintar(); } });
      root.append(
        h('div', { class: 'view-head' }, h('div', null, h('h1', null, 'Proveedores'), h('p', null, 'Dropi no entrega el nombre ni la insignia del proveedor: márcalos aquí y se aplican a todos sus productos.')),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, buscar, ins)),
        cuerpo);
    }
    async function cargar() {
      vaciar(cuerpo, h('div', { class: 'skel', style: { height: '300px' } }));
      try {
        const r = await api('GET', '/api/proveedores');
        todos = itemsDe(r).slice().sort((a, b) => (n(b.productos) || 0) - (n(a.productos) || 0));
        pintar();
      } catch (e) { if (!esAbort(e)) vaciar(cuerpo, vacio('No se pudieron cargar los proveedores', errorTexto(e))); }
    }
    function pintar() {
      const lst = todos.filter((p) => {
        if (filtroTxt && !String(p.id).includes(filtroTxt) && !String(p.nombre || '').toLowerCase().includes(filtroTxt)) return false;
        if (filtroIns === 'con') return !!p.insignia;
        if (filtroIns === 'sin') return !p.insignia;
        if (filtroIns) return p.insignia === filtroIns;
        return true;
      });
      if (!lst.length) { vaciar(cuerpo, vacio('Sin proveedores', todos.length ? 'Ningún proveedor coincide con el filtro.' : 'Aparecerán cuando termine el primer barrido del catálogo.')); return; }
      const trozo = lst.slice(pagina * POR, pagina * POR + POR);
      vaciar(cuerpo,
        h('div', { class: 'res-head' }, h('div', null, h('strong', null, num(lst.length)), ' proveedores', lst.length !== todos.length ? ` de ${num(todos.length)}` : '')),
        h('div', { class: 'panel tabla-wrap', style: { padding: 0 } },
          h('table', { class: 'tabla' },
            h('thead', null, h('tr', null, h('th', null, 'ID'), h('th', null, 'Nombre (tuyo)'), h('th', null, 'Insignia'), h('th', { class: 'num' }, 'Productos'), h('th', null, ''))),
            h('tbody', null, trozo.map(filaProv)))),
        paginador(lst.length, pagina, POR, (i) => { pagina = i; pintar(); window.scrollTo({ top: 0 }); }));
    }
    function filaProv(p) {
      const nombre = h('input', { class: 'input', value: p.nombre || '', placeholder: 'Ponle un nombre', 'aria-label': 'Nombre del proveedor' });
      nombre.addEventListener('change', () => marcarProveedor(p.id, p.insignia || null, nombre.value.trim()).then((ok) => { if (ok) p.nombre = nombre.value.trim(); }));
      const sel = selectorInsignia(p.insignia, async (v) => { if (await marcarProveedor(p.id, v, p.nombre || nombre.value.trim() || null)) { p.insignia = v; return true; } return false; }, true);
      return h('tr', null,
        h('td', null, h('code', null, String(p.id))),
        h('td', null, nombre),
        h('td', null, sel),
        h('td', { class: 'num' }, num(p.productos)),
        h('td', null, h('button', { type: 'button', class: 'btn btn-xs', onclick: () => Buscador.porProveedor(p.id) }, 'Ver productos')));
    }
    return { montar, cargar };
  })();

  async function marcarProveedor(id, insig, nombre) {
    try {
      await api('POST', `/api/proveedor/${encodeURIComponent(id)}`, { body: { insignia: insig || null, nombre: nombre || null } });
      aviso(insig ? `Proveedor #${id} marcado como ${insig}.` : `Proveedor #${id} actualizado.`, 'ok');
      for (const [k, v] of Object.entries(S.vistas)) if (k !== S.tab) v.sucia = true;
      S.cacheProd.clear();
      return true;
    } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); return false; }
  }
  function selectorInsignia(actual, alElegir, compacto) {
    const caja = h('div', { class: 'insig-sel', role: 'group', 'aria-label': 'Insignia del proveedor' });
    const opciones = [['', 'Ninguna'], ...INSIGNIAS];
    const pintar = (v) => caja.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === (v || ''))));
    for (const [k, t] of opciones) {
      caja.append(h('button', {
        type: 'button', class: 'insig insig-' + (k || 'ninguna'), dataset: { v: k }, title: k ? `Marcar como ${t}` : 'Quitar insignia',
        onclick: async () => { const ok = await alElegir(k || null); if (ok) pintar(k); },
      }, k === 'exclusivo' ? '★ ' : '', compacto && !k ? '—' : t));
    }
    pintar(actual);
    return caja;
  }

  // ================= Ficha del producto =================
  let fichaCtrl = null;
  async function abrirFicha(id, previo) {
    const dlg = $('#ficha'); const body = $('#ficha-body');
    if (fichaCtrl) fichaCtrl.abort();
    fichaCtrl = new AbortController(); const miCtrl = fichaCtrl;
    vaciar(body, previo && previo.nombre ? fichaContenido(previo, true) : h('div', { class: 'skel', style: { height: '420px' } }));
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    try {
      const p = await api('GET', `/api/producto/${encodeURIComponent(id)}`, { signal: miCtrl.signal });
      if (miCtrl.signal.aborted) return;
      S.cacheProd.set(Number(id), p);
      vaciar(body, fichaContenido(p, false));
    } catch (e) {
      if (esAbort(e)) return;
      if (!previo) vaciar(body, vacio('No se pudo abrir el producto', errorTexto(e)));
      else aviso(errorTexto(e) || 'Error', 'error');
    }
  }
  $('#ficha-cerrar').addEventListener('click', () => $('#ficha').close());
  $('#ficha').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $('#ficha').addEventListener('close', () => { if (fichaCtrl) fichaCtrl.abort(); });

  function enlacesBusqueda(p) {
    const nombre = String(p.nombre || '').replace(/\s+/g, ' ').trim();
    const corto = nombre.split(' ').slice(0, 6).join(' ');
    const img = urlSegura(p.imagen_url);
    const lk = (href, txt, titulo) => h('a', { class: 'btn btn-sm', href, target: '_blank', rel: 'noopener noreferrer', title: titulo }, txt);
    return h('div', { class: 'enlaces' },
      lk(`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=CO&q=${encodeURIComponent(corto)}&search_type=keyword_unordered&media_type=all`, 'Biblioteca de anuncios (CO)', 'Anuncios activos en Colombia'),
      lk(`https://www.tiktok.com/search?q=${encodeURIComponent(corto)}`, 'TikTok', 'Buscar en TikTok'),
      img && /^https?:/i.test(img) ? lk(`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(img)}`, 'Google Lens', 'Buscar la foto en Google Lens') : null,
      lk(`https://listado.mercadolibre.com.co/${encodeURIComponent(corto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]/g, '').trim().replace(/\s+/g, '-'))}`, 'Mercado Libre', 'Buscar en Mercado Libre Colombia'));
  }

  function fichaContenido(p, preliminar) {
    const galeria = [...new Set([p.imagen_url, ...lista(p.galeria).map((g) => (typeof g === 'string' ? g : g && (g.url || g.urlS3)))].filter((u) => urlSegura(u)))];
    const principal = imagen(galeria[0], p.nombre);
    principal.loading = 'eager';
    const thumbs = h('div', { class: 'thumbs' });
    galeria.forEach((u, i) => thumbs.append(h('button', { type: 'button', 'aria-pressed': String(i === 0), 'aria-label': `Foto ${i + 1}`, onclick: (e) => {
      principal.src = urlSegura(u); thumbs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true');
    } }, imagen(u, ''))));
    const g = ganancia(p);
    const cats = lista(p.categorias);
    const anun = p.anuncios && typeof p.anuncios === 'object' ? p.anuncios : null;
    const nombreProv = h('input', { class: 'input', value: p.proveedor_nombre || '', placeholder: 'Nombre del proveedor (opcional)', style: { maxWidth: '260px' } });
    let insActual = p.insignia || null;
    const provBox = p.proveedor_id != null ? h('div', { class: 'prov-box' },
      h('div', { class: 'linea' }, h('span', null, 'Proveedor ', h('code', null, '#' + p.proveedor_id)), nombreProv,
        h('button', { type: 'button', class: 'btn btn-xs', onclick: () => marcarProveedor(p.proveedor_id, insActual, nombreProv.value.trim()) }, 'Guardar nombre'),
        h('button', { type: 'button', class: 'btn btn-xs', onclick: () => { $('#ficha').close(); Buscador.porProveedor(p.proveedor_id); } }, 'Ver sus productos')),
      h('div', { class: 'linea' }, h('span', { class: 'muted', style: { fontSize: '13px' } }, 'Insignia en Dropi:'),
        selectorInsignia(insActual, async (v) => { const ok = await marcarProveedor(p.proveedor_id, v, nombreProv.value.trim()); if (ok) insActual = v; return ok; }))) : null;

    return h('div', null,
      h('div', { class: 'ficha-top' },
        h('div', null, h('div', { class: 'galeria-main' }, principal), galeria.length > 1 ? thumbs : null),
        h('div', null,
          h('h2', null, p.nombre || `Producto ${p.id}`),
          h('div', { class: 'ids' }, `ID ${p.id}`, p.sku ? ` · SKU ${p.sku}` : '', n(p.n_variantes) > 1 ? ` · ${num(p.n_variantes)} variantes` : '',
            p.primera_vez ? ` · en Dropi desde ${fmtDia(p.primera_vez)}` : ''),
          h('div', { class: 'chips' }, p.es_nuevo && h('span', { class: 'tag tag-nuevo' }, 'Nuevo'), insignia(p.insignia), cats.map((c) => h('span', { class: 'criterio' }, c))),
          h('div', { class: 'precios' },
            h('div', null, h('small', null, 'Costo proveedor'), h('b', null, cop(p.costo))),
            h('div', null, h('small', null, 'Precio sugerido'), h('b', null, cop(p.sugerido))),
            g && h('div', null, h('small', null, 'Margen sugerido'), h('b', { class: 'bueno' }, `${cop(g.valor)} · ${g.pct} %`))),
          h('div', { class: 'kpis' },
            kpi('Stock real', num(p.stock), claseStock(p.stock)),
            kpi('Mov. 7 días', num(p.mov7)),
            kpi('Días bajando', `${num(p.dias_bajando_7 ?? 0)}/7`, n(p.dias_bajando_7) >= 5 ? 'bueno' : ''),
            kpi('Precio 30 d', n(p.cambio30) == null ? '—' : `${p.cambio30 > 0 ? '+' : ''}${cop(p.cambio30)}`, n(p.cambio30) < 0 ? 'bueno' : n(p.cambio30) > 0 ? 'malo' : ''),
            kpi('Prov. misma foto', n(p.proveedores_foto) == null ? '—' : (p.proveedores_estimado ? '≈' : '') + num(p.proveedores_foto), claseProv(p.proveedores_foto)),
            kpi('Anuncios activos', anun ? num(anun.activos) : n(p.anuncios_activos) == null ? 'Sin revisar' : num(p.anuncios_activos), (anun ? n(anun.activos) : n(p.anuncios_activos)) > 0 ? 'medio' : '')),
          h('div', { class: 'acciones' },
            h('button', { type: 'button', class: 'btn btn-primary', onclick: () => agregarHoy(p) }, '+ Agregar a los 5 de hoy'),
            h('button', { type: 'button', class: 'btn', onclick: () => buscarParecidos(p) }, 'Buscar parecidos por foto')),
          enlacesBusqueda(p),
          provBox ? h('div', { class: 'bloque' }, h('h3', null, 'Proveedor'), provBox) : null)),
      preliminar ? h('div', { class: 'cargando-linea', style: { marginTop: '18px' } }) : [
        bloqueHistorial(lista(p.historial)),
        bloqueVariantes(lista(p.variantes)),
        anun ? bloqueAnuncios(anun) : null,
        bloqueMismaFoto(lista(p.misma_foto), p),
      ]);
  }
  function kpi(t, v, cls) { return h('div', { class: 'kpi' }, h('small', null, t), h('b', { class: cls || null }, v)); }

  function bloqueVariantes(vs) {
    if (!vs.length) return null;
    const attrs = (v) => {
      const a = v.atributos || v.attributes || v.attrs;
      if (Array.isArray(a)) return a.map((x) => (x && typeof x === 'object' ? `${x.name ?? x.nombre ?? ''}: ${x.value ?? x.valor ?? ''}` : String(x))).join(' · ');
      if (a && typeof a === 'object') return Object.entries(a).map(([k, x]) => `${k}: ${x}`).join(' · ');
      return v.nombre || v.name || (a ? String(a) : '—');
    };
    return h('div', { class: 'bloque' }, h('h3', null, `Variantes (${vs.length})`),
      h('div', { class: 'tabla-wrap' }, h('table', { class: 'tabla var-tabla' },
        h('thead', null, h('tr', null, h('th', null, 'Variante'), h('th', null, 'SKU'), h('th', { class: 'num' }, 'Stock'), h('th', { class: 'num' }, 'Costo'), h('th', { class: 'num' }, 'Sugerido'))),
        h('tbody', null, vs.map((v) => h('tr', null,
          h('td', null, attrs(v)), h('td', null, v.sku || '—'),
          h('td', { class: 'num ' + claseStock(v.stock, 30) }, num(v.stock)),
          h('td', { class: 'num' }, cop(v.costo ?? v.sale_price)), h('td', { class: 'num' }, cop(v.sugerido ?? v.suggested_price))))))));
  }
  function bloqueAnuncios(a) {
    const det = a.detalle && typeof a.detalle === 'object' && !Array.isArray(a.detalle) ? Object.entries(a.detalle).filter(([, v]) => typeof v !== 'object' || v === null) : [];
    return h('div', { class: 'bloque' }, h('h3', null, 'Anuncios (Biblioteca de anuncios)'),
      h('dl', { class: 'kv' },
        h('dt', null, 'Activos'), h('dd', null, num(a.activos)),
        h('dt', null, 'Con landing'), h('dd', null, a.con_landing == null ? '—' : num(a.con_landing)),
        h('dt', null, 'Revisado'), h('dd', null, a.revisado ? fmtFechaHora(a.revisado) : '—'),
        det.slice(0, 10).flatMap(([k, v]) => [h('dt', null, k.replace(/_/g, ' ')), h('dd', null, String(v))])));
  }
  function bloqueMismaFoto(arr, p) {
    const otros = arr.filter((x) => x && x.id !== p.id);
    return h('div', { class: 'bloque' }, h('h3', null, `Otros proveedores con la misma foto (${otros.length})`),
      otros.length ? h('div', { class: 'misma' }, otros.map((x) => mini(x, x.proveedor_id != null ? `Proveedor #${x.proveedor_id}` : null)))
        : h('p', { class: 'muted', style: { margin: 0 } }, p.proveedores_estimado ? 'Aún no se han procesado las fotos de este producto; el conteo de proveedores es estimado por nombre.' : 'Nadie más vende esta foto en Dropi. 👌'));
  }

  // Gráfico simple de historial (stock y costo) en SVG, con tooltip.
  function bloqueHistorial(hist) {
    const pts = hist.map((x) => ({ dia: String(x.dia || x.fecha || '').slice(0, 10), stock: n(x.stock), costo: n(x.costo) }))
      .filter((x) => x.dia).sort((a, b) => a.dia.localeCompare(b.dia));
    const caja = h('div', { class: 'bloque' }, h('h3', null, 'Historial de stock y precio'));
    if (pts.length < 2) { caja.append(h('p', { class: 'muted', style: { margin: 0 } }, pts.length ? 'Solo hay una foto diaria. Vuelve mañana para ver la tendencia.' : 'Todavía no hay historial.')); return caja; }
    const W = 760, H = 220, L = 52, R = 70, T = 12, B = 28;
    const xs = (i) => L + (i * (W - L - R)) / (pts.length - 1);
    const rango = (arr) => { const v = arr.filter((x) => x != null); if (!v.length) return [0, 1]; let a = Math.min(...v), b = Math.max(...v); if (a === b) { a = a * 0.9; b = b * 1.1 || 1; } return [a, b]; };
    const [s0, s1] = rango(pts.map((x) => x.stock)); const [c0, c1] = rango(pts.map((x) => x.costo));
    const ys = (v) => T + (1 - (v - s0) / (s1 - s0)) * (H - T - B);
    const yc = (v) => T + (1 - (v - c0) / (c1 - c0)) * (H - T - B);
    const linea = (key, fy) => pts.map((x, i) => (x[key] == null ? null : `${xs(i).toFixed(1)},${fy(x[key]).toFixed(1)}`)).filter(Boolean).join(' ');
    const area = `${L},${H - B} ${linea('stock', ys)} ${xs(pts.length - 1)},${H - B}`;
    const guia = s('line', { x1: 0, x2: 0, y1: T, y2: H - B, stroke: '#94a3b8', 'stroke-dasharray': '3 3', visibility: 'hidden' });
    const pS = s('circle', { r: 4, fill: '#2563eb', visibility: 'hidden' }); const pC = s('circle', { r: 4, fill: '#f97316', visibility: 'hidden' });
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'grafico', role: 'img', 'aria-label': 'Gráfico de stock y costo por día' },
      [0, 0.5, 1].map((f) => s('line', { x1: L, x2: W - R, y1: T + f * (H - T - B), y2: T + f * (H - T - B), stroke: '#eef2f7' })),
      s('polygon', { points: area, fill: 'rgba(37,99,235,.10)' }),
      s('polyline', { points: linea('stock', ys), fill: 'none', stroke: '#2563eb', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }),
      s('polyline', { points: linea('costo', yc), fill: 'none', stroke: '#f97316', 'stroke-width': 2, 'stroke-dasharray': '5 3' }),
      s('text', { x: L - 6, y: T + 4, 'text-anchor': 'end' }, FMT_N.format(Math.round(s1))),
      s('text', { x: L - 6, y: H - B, 'text-anchor': 'end' }, FMT_N.format(Math.round(s0))),
      s('text', { x: W - R + 6, y: T + 4 }, cop(c1)), s('text', { x: W - R + 6, y: H - B }, cop(c0)),
      s('text', { x: L, y: H - 8 }, fmtDia(pts[0].dia)), s('text', { x: W - R, y: H - 8, 'text-anchor': 'end' }, fmtDia(pts[pts.length - 1].dia)),
      guia, pS, pC);
    const tip = h('div', { class: 'tip' }, 'Pasa el mouse sobre el gráfico para ver cada día.');
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(pts.length - 1, Math.round(((x - L) / (W - L - R)) * (pts.length - 1))));
      const pt = pts[i]; const X = xs(i);
      guia.setAttribute('x1', X); guia.setAttribute('x2', X); guia.setAttribute('visibility', 'visible');
      if (pt.stock != null) { pS.setAttribute('cx', X); pS.setAttribute('cy', ys(pt.stock)); pS.setAttribute('visibility', 'visible'); } else pS.setAttribute('visibility', 'hidden');
      if (pt.costo != null) { pC.setAttribute('cx', X); pC.setAttribute('cy', yc(pt.costo)); pC.setAttribute('visibility', 'visible'); } else pC.setAttribute('visibility', 'hidden');
      const prev = pts[i - 1];
      const dif = prev && prev.stock != null && pt.stock != null ? pt.stock - prev.stock : null;
      tip.textContent = `${fmtDia(pt.dia, true)} · stock ${num(pt.stock)}${dif ? ` (${dif > 0 ? '+' : ''}${num(dif)})` : ''} · costo ${cop(pt.costo)}`;
    });
    svg.addEventListener('pointerleave', () => { [guia, pS, pC].forEach((x) => x.setAttribute('visibility', 'hidden')); });
    caja.append(h('div', { class: 'leyenda' }, h('span', null, h('i', { style: { background: '#2563eb' } }), 'Stock (izquierda)'), h('span', null, h('i', { style: { background: '#f97316' } }), 'Costo (derecha)')), svg, tip);
    return caja;
  }

  // ================= Registro de vistas =================
  const VISTAS = { viables: Viables, buscar: Buscador, mercado: Mercado, elegidos: Elegidos, proveedores: Proveedores };

  // ================= Botones del encabezado =================
  const guia = $('#guia');
  const abrirGuia = () => { try { guia.showModal(); } catch { guia.setAttribute('open', ''); } };
  $('#btn-guia').addEventListener('click', abrirGuia);
  $('#guia-cerrar').addEventListener('click', () => guia.close());
  guia.addEventListener('click', (e) => { if (e.target === guia) guia.close(); });
  $('#usb').addEventListener('click', () => {
    if (S.conectado) { aviso('Tu USB está conectada: la bitácora está leyendo tu catálogo.', 'ok'); sondear(); }
    else if (REMOTO) location.href = 'http://127.0.0.1:8765/';
    else abrirGuia();
  });
  try { if (!localStorage.getItem(LS + 'guiaVista')) { localStorage.setItem(LS + 'guiaVista', '1'); setTimeout(abrirGuia, 600); } } catch {}
  $('#btn-login').addEventListener('click', async () => {
    try {
      const r = await api('GET', '/api/login');
      const u = r && urlSegura(r.url);
      if (u) window.open(u, '_blank', 'noopener'); else aviso('El motor abrió la página de Dropi en tu navegador.');
    } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
  });
  $('#btn-novedades').addEventListener('click', async () => {
    try { await api('POST', '/api/sync/novedades'); aviso('Buscando productos nuevos…'); setTimeout(sondear, 600); } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
  });
  $('#btn-pausar').addEventListener('click', async () => {
    try { await api('POST', '/api/sync/pausar'); aviso('Actualización en pausa. Seguirá desde donde quedó.'); setTimeout(sondear, 600); } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sondear(); });

  // ================= Arranque =================
  S.tab = tabDeHash() || leer('tab', 'viables');
  if (!location.hash) history.replaceState(null, '', '#' + S.tab);
  mostrarTab(S.tab);
  if (DEMO) {
    cargarDemo().then(() => {
      const b = h('button', { type: 'button', class: 'demo-pill', title: 'Simula conectar/desconectar la USB' }, 'DEMO · simular desconexión');
      b.addEventListener('click', () => {
        window.BitacoraDemo.conectado = !window.BitacoraDemo.conectado;
        b.textContent = window.BitacoraDemo.conectado ? 'DEMO · simular desconexión' : 'DEMO · simular conexión';
        sondear();
      });
      document.body.append(b);
    });
  }
  sondear();
})();
