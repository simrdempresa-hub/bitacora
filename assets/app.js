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
    ['por_validar', 'Por validar'], ['testear', 'Testear'], ['testeo', 'En testeo'], ['descartado', 'Descartado'],
    ['en_pauta', 'En pauta'], ['vende', 'Vende'],
  ];
  // Enlace al producto en Dropi (no verificado contra Dropi: si cambia la ruta, ajustar solo aquí).
  const DROPI_PRODUCTO = (id) => `https://app.dropi.co/dashboard/product-details/${encodeURIComponent(id)}`;
  // Códigos con los que un motor viejo dice "esa ruta aún no existe": la página sigue con un respaldo.
  const noExiste = (e) => !!e && [404, 405, 501].includes(e.status);
  const INSIGNIAS = [['premium', 'Premium'], ['verificado', 'Verificado'], ['exclusivo', 'Exclusivo']];
  const ORDENES = [
    ['score', 'Más relevantes'], ['mov', 'Más movimiento'], ['nuevo', 'Más nuevos'], ['margen', 'Mayor margen'],
    ['bajada', 'Mayor bajada de precio'], ['costo_asc', 'Menor costo'], ['costo_desc', 'Mayor costo'], ['stock', 'Más stock'],
  ];
  const SOLO = [['', 'Todos'], ['nuevos', 'Nuevos'], ['movimiento', 'Con movimiento'], ['sostenido', 'Mov. sostenido'], ['bajo_precio', 'Bajó de precio']];
  const VIAB_DEF = { stock_min: 90, excluir: 'Sex Shop', prov_max: 4, exigir_insignia: false, insignias: ['premium', 'verificado', 'exclusivo'], sin_anuncios: true, cat: '', costo_min: '', costo_max: '', orden: 'score' };
  const BUSQ_DEF = { q: '', cats: [], excluir: ['Sex Shop', 'Bienestar Sexual'], costo_min: '', costo_max: '', sug_min: '', sug_max: '', margen_min: '', stock_min: 90, prov_max: 4,
    insignia: '', nuevos_dias: '', dias_bajando_min: '0', mov_min: '', analizado: '', orden: 'relevancia', proveedor: '' };
  const ORDENES_B = [['relevancia', 'Relevancia'], ['mov', 'Más vendido 7 d'], ['nuevo', 'Más nuevos'], ['costo_asc', 'Menor costo'], ['costo_desc', 'Mayor costo'], ['margen', 'Mayor margen'], ['stock', 'Más stock']];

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
  class ApiError extends Error { constructor(msg, status, codigo) { super(msg); this.status = status; this.codigo = codigo || null; } }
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
        const obj = datos && typeof datos === 'object' ? datos : null;
        const eo = obj && obj.error && typeof obj.error === 'object' ? obj.error : null; // a veces error = {error, mensaje}
        const cod = eo ? (eo.error || eo.code || eo.codigo || null) : (obj && typeof obj.error === 'string' ? obj.error : null);
        const msg = obj ? (obj.mensaje || (eo && (eo.mensaje || eo.message)) || (typeof obj.error === 'string' ? obj.error : null) || (typeof obj.detail === 'string' ? obj.detail : null)) : (typeof datos === 'string' && datos.length < 300 && !datos.trim().startsWith('<') ? datos : null);
        throw new ApiError(msg ? String(msg) : `El motor respondió ${r.status}`, r.status, cod ? String(cod) : null);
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
    // Tolerante: el motor puede tardar mientras guarda o indexa. Solo "desconectada" tras 3 fallos seguidos.
    let est = null; const t0 = Date.now();
    try { est = await api('GET', '/api/estado', { timeout: 10000 }); } catch { est = null; }
    const ok = !!est && typeof est === 'object' && est.ok !== false;
    if (ok) { S.fallos = 0; S.lento = Date.now() - t0 > 3000; await alConectar(est); }
    else {
      S.fallos = (S.fallos || 0) + 1;
      if (S.fallos >= 3) { S.lento = false; alDesconectar(); }
      else if (S.conectado) { S.lento = true; pintarEstado(); }
    }
    const corriendo = est && ((est.sync && est.sync.corriendo) || (est.ejecutando && est.ejecutando.length));
    const espera = !ok ? (S.fallos < 3 ? 2000 : 3000) : corriendo ? 2500 : 5000;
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
      if (S.esperaNovedades) { // terminó "Buscar novedades": mostrar Novedades (en Inicio)
        S.esperaNovedades = false;
        if (S.tab !== 'inicio') { location.hash = '#inicio'; mostrarTab('inicio'); }
        Novedades.cargar(); irASeccion('#inicio-novedades');
      } else mostrarTab(S.tab, true);
    }
  }
  function alDesconectar() {
    if (S.conectado === false) return;
    S.conectado = false;
    S.autoLanzado = false; // la próxima conexión vuelve a llamar /api/sync/auto
    S.syncCorriendo = false;
    pintarEstado();
    for (const id of TABS) $('#view-' + id).hidden = true;
    $('#offline').hidden = false;
    if ($('#ficha').open) $('#ficha').close();
    if ($('#analisis').open) $('#analisis').close();
    if ($('#tienda-modal').open) $('#tienda-modal').close();
    if ($('#rent-modal').open) $('#rent-modal').close();
  }
  function pintarEstado() {
    const usb = $('#usb'); const est = S.estado;
    if (!S.conectado) {
      usb.dataset.estado = S.conectado === false ? 'off' : 'buscando';
      $('#usb-txt').textContent = S.conectado === false ? 'USB desconectada' : 'Buscando USB…';
      $('#sync').hidden = true; $('#aviso-login').hidden = true;
      $('#btn-novedades').hidden = true; $('#btn-pausar').hidden = true; $('#btn-actualizar').hidden = true;
      $('#meta-extra').textContent = '';
      return; // conserva "Última actualización" de la conexión anterior
    }
    usb.dataset.estado = S.lento ? 'ocupada' : 'ok';
    $('#usb-txt').textContent = S.lento ? 'USB ocupada (actualizando)' : 'USB conectada';
    usb.title = S.lento ? 'El motor está ocupado (guardando o actualizando el catálogo) y responde lento. No desconectes la USB.' : 'Estado de tu USB.';
    // 28 dic: qué se está ejecutando ahora en toda la bitácora
    const sy = est.sync || {}; const completa = !!sy.corriendo && sy.tipo === 'completa';
    const hoy = !!est.ultima_completa && diaBogota(parseFecha(est.ultima_completa) || new Date(0)) === diaBogota();
    const corre = Array.isArray(est.ejecutando) ? est.ejecutando : [];
    const cuando = est.ultima_completa ? 'Catálogo actualizado: ' + fmtFechaHora(est.ultima_completa) : 'Todavía no hay un catálogo completo';
    vaciar($('#ultima'), corre.length
      ? h('span', { title: cuando }, 'Ejecutando ahora: ', h('span', { class: 'hoy' }, corre.join(' · ')))
      : h('span', { title: cuando }, Array.isArray(est.ejecutando) ? 'Nada en ejecución' : cuando));
    const extra = [];
    if (!hoy && !completa) extra.push(h('span', { class: 'viejo' }, est.ultima_completa ? `Catálogo sin actualizar desde el ${fmtFechaHora(est.ultima_completa)}` : 'Todavía no hay un catálogo completo'));
    if (DEMO) extra.push(h('span', null, 'MODO DEMO (datos de ejemplo)'));
    vaciar($('#meta-extra'), ...extra);
    // Barra de carga: solo mientras se actualiza el catálogo completo
    $('#sync').hidden = !completa;
    if (completa) {
      const pag = n(sy.pagina) || 0; const total = n(sy.paginas) || 0;
      const pct = total ? Math.min(99, (pag / total) * 100) : null;
      const falta = n(sy.eta_min);
      const det = [];
      if (falta != null) det.push(falta <= 1 ? 'falta menos de 1 min' : `faltan ~${num(Math.ceil(falta))} min`);
      if (/esperar|Reintentando|Pausando/.test(sy.mensaje || '')) det.push(String(sy.mensaje));
      $('#sync-titulo').textContent = 'Actualizando el catálogo' + (pct == null ? '' : `: ${Math.floor(pct)} %`);
      $('#sync-detalle').textContent = det.length ? '· ' + det.join(' · ') : '';
      const bar = $('#sync-bar');
      bar.parentElement.classList.toggle('indeterminado', pct == null);
      bar.style.width = pct == null ? '' : pct.toFixed(1) + '%';
    }
    $('#aviso-login').hidden = !est.necesita_login;
    $('#btn-pausar').hidden = !sy.corriendo;
    $('#btn-novedades').hidden = !!sy.corriendo || !!est.necesita_login;
    const ba = $('#btn-actualizar');
    ba.hidden = !!est.necesita_login; ba.disabled = completa; ba.textContent = completa ? 'Actualizando catálogo…' : 'Actualizar catálogo';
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
  const TABS = ['inicio', 'buscar', 'analizados', 'testeados', 'tiendas', 'rentabilidad']; // 18 dic: Novedades vive en Inicio
  function irASeccion(sel) { const el = $(sel); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 150, behavior: 'smooth' }); }
  function tabDeHash() { const t = location.hash.replace('#', '').split('/')[0]; return TABS.includes(t) ? t : null; }
  function mostrarTab(tab, forzar = false) {
    if (!TABS.includes(tab)) tab = 'inicio';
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
    if (c && sg && sg > c) return { valor: sg - c, pct: Math.round(((sg - c) / sg) * 100), dudoso: sg / c > 10 };
    return null;
  }
  function iconoLupa(tam = 18) {
    return s('svg', { viewBox: '0 0 24 24', width: tam, height: tam, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'aria-hidden': 'true' },
      s('circle', { cx: 10.5, cy: 10.5, r: 6.5 }), s('path', { d: 'm15.5 15.5 5 5' }));
  }
  function botonLupa(p) {
    return h('button', { type: 'button', class: 'lupa', title: 'Análisis del producto (lupa)', 'aria-label': 'Abrir análisis del producto',
      onclick: (e) => { e.stopPropagation(); abrirAnalisis(p.id, p); } }, iconoLupa());
  }
  function claseStock(st, min = 90) { const v = n(st); return v == null ? '' : v >= min ? 'bueno' : v >= min / 3 ? 'medio' : 'malo'; }
  function claseProv(pf) { const v = n(pf); return v == null ? '' : v <= 3 ? 'bueno' : v <= 4 ? 'medio' : 'malo'; }

  function tarjeta(p, opc = {}) {
    const g = ganancia(p);
    const c30 = n(p.cambio30_pct) != null ? n(p.cambio30_pct) : null;
    const provF = n(p.proveedores_foto);
    const abrir = () => abrirAnalisis(p.id, p);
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
      n(p.iguales) > 0 ? h('div', { class: 'muted', style: { fontSize: '12px' }, title: 'Publicaciones con el mismo nombre, costo y sugerido (otro ID de proveedor). Se muestran como una sola tarjeta.' }, `+${num(p.iguales)} ${n(p.iguales) === 1 ? 'publicación idéntica' : 'publicaciones idénticas'}`) : null,
      opc.nota ? h('div', { class: 'nota' }, opc.nota) : null,
      opc.extra || null,
      h('div', { class: 'precio' },
        h('span', { class: 'costo', title: 'Costo proveedor' }, cop(p.costo)),
        n(p.sugerido) != null && h('span', { class: 'sug' }, 'Sug. ', cop(p.sugerido))),
      g && (g.dudoso
        ? h('div', { class: 'ganancia medio', title: 'El precio sugerido es más de 10 veces el costo: probablemente es un error de Dropi.' }, 'Sugerido dudoso (> 10× el costo)')
        : h('div', { class: 'ganancia' }, `Margen ${cop(g.valor)} (${g.pct} %)`)),
      h('div', { class: 'stats' },
        h('div', null, h('span', null, 'Stock'), h('b', { class: claseStock(p.stock) }, num(p.stock))),
        h('div', null, h('span', null, 'Mov. 7 d'), h('b', null, num(p.mov7))),
        h('div', { style: { gridColumn: '1 / -1' } }, h('span', null, 'Días bajando'), puntosDias(p.dias_bajando_7)),
        h('div', { title: p.proveedores_estimado ? 'Estimado por nombre (aún sin procesar fotos)' : 'Proveedores con la misma foto' },
          h('span', null, 'Prov. foto'), h('b', { class: claseProv(provF) }, provF == null ? '—' : (p.proveedores_estimado ? '≈' : '') + num(provF))),
        h('div', { title: 'Anuncios activos en la biblioteca (lo revisa Claude)' },
          h('span', null, 'Anuncios'), h('b', { class: n(p.anuncios_activos) > 0 ? 'medio' : '' }, n(p.anuncios_activos) == null ? '—' : num(p.anuncios_activos)))),
      h('div', { class: 'card-acc' }, botonAnalisis(p), botonTesteo(p, () => analisisLocal(p.id) || {}, 'btn btn-xs btn-testeo'))));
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
    // 21 dic: todas las páginas a la vista (con «1 2 3 … 69» parecía que solo había 3); con muchísimas, ±10 alrededor
    const todas = paginas <= 150;
    const set = new Set((todas ? Array.from({ length: paginas }, (_, i) => i) : [0, paginas - 1, ...Array.from({ length: 21 }, (_, j) => pagina - 10 + j)]).filter((i) => i >= 0 && i < paginas));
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
  function crearResultados(cont, onTotal) {
    let ctrl = null;
    return async function cargar({ titulo, consulta, pagina = 0, ir, encabezado, vacioEl, local, tarjetaDe, sinSubir }) {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController(); const miCtrl = ctrl;
      const viejo = cont.querySelector('.grid');
      if (viejo) cont.prepend(h('div', { class: 'cargando-linea' })); else vaciar(cont, esqueleto());
      try {
        const r = local ? local : await consulta(miCtrl.signal);
        if (miCtrl.signal.aborted) return;
        const items = itemsDe(r);
        const total = n(r && r.total) != null ? n(r.total) : items.length;
        if (onTotal) onTotal(total);
        const por = r && n(r.por) ? n(r.por) : POR_PAGINA;
        const desde = pagina * por;
        vaciar(cont,
          h('div', { class: 'res-head' },
            h('div', null, total ? [h('strong', null, num(total)), ' ', titulo, items.length < total ? ` · mostrando ${num(desde + 1)}–${num(desde + items.length)}` : ''] : null),
            encabezado || null),
          items.length ? h('div', { class: 'grid' }, items.map((p) => (tarjetaDe ? tarjetaDe(p) : tarjeta(p)))) : (vacioEl || vacio('Sin resultados', 'Prueba con otros filtros.')),
          paginador(total, pagina, por, (i) => { ir(i); if (!sinSubir) window.scrollTo({ top: 0, behavior: 'smooth' }); }));
      } catch (e) {
        if (esAbort(e)) return;
        if (onTotal) onTotal(null);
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
    const limpioF = () => ({ ...BUSQ_DEF, cats: [], excluir: [...BUSQ_DEF.excluir] });
    const cargarF = () => {
      const g = { ...limpioF(), ...leer('busq2', {}) };
      if (!Array.isArray(g.cats)) g.cats = [];
      if (!Array.isArray(g.excluir)) g.excluir = [...BUSQ_DEF.excluir];
      if (!ORDENES_B.some(([k]) => k === g.orden)) g.orden = BUSQ_DEF.orden;
      return { ...g, q: '', proveedor: '' };
    };
    let f = cargarF();
    let pagina = 0; let foto = null; // {tipo:'archivo'|'url'|'producto', archivo, url, producto, vista}
    let root, cont, entrada, fotoBox, cargarRes, provBox, contador, activosEl;
    const filtrosQuery = () => ({
      cat: f.cats, excluir: f.excluir, costo_min: f.costo_min, costo_max: f.costo_max, sug_min: f.sug_min, sug_max: f.sug_max,
      margen_min: f.margen_min, stock_min: f.stock_min, prov_max: f.prov_max, insignia: f.insignia, nuevos_dias: f.nuevos_dias,
      dias_bajando_min: String(f.dias_bajando_min) === '0' ? '' : f.dias_bajando_min, mov_min: f.mov_min, analizado: f.analizado,
      proveedor: f.proveedor, orden: f.orden === 'relevancia' ? (f.q ? 'relevancia' : 'score') : f.orden,
    });
    const CLAVES = ['cats', 'excluir', 'costo_min', 'costo_max', 'sug_min', 'sug_max', 'margen_min', 'stock_min', 'prov_max', 'insignia', 'nuevos_dias', 'dias_bajando_min', 'mov_min', 'analizado', 'orden'];
    const comoTxt = (v) => (Array.isArray(v) ? v.join(',') : String(v ?? ''));
    const pintarActivos = () => {
      if (!activosEl) return;
      const c = CLAVES.filter((k) => comoTxt(f[k]) !== comoTxt(BUSQ_DEF[k])).length;
      activosEl.textContent = c ? `${c} ${c === 1 ? 'filtro cambiado' : 'filtros cambiados'}` : 'Filtros por defecto';
    };
    const cambiar = debounce(() => { guardar('busq2', { ...f, q: '', proveedor: '' }); pagina = 0; pintarActivos(); cargar(); }, 350);
    function multiCat(k, titulo, vacioTxt) {
      const resumen = h('span', { class: 'multi-res' });
      const lista = h('div', { class: 'multi-lista' });
      const filtro = h('input', { class: 'input', type: 'search', placeholder: 'Filtrar categorías…', 'aria-label': 'Filtrar categorías' });
      const pintarRes = () => { resumen.textContent = f[k].length ? (f[k].length <= 2 ? f[k].join(', ') : `${f[k].length} seleccionadas`) : vacioTxt; };
      const pintarLista = () => {
        const t = sinTilde(filtro.value);
        const nombres = [...new Set([...f[k], ...S.categorias.map((c) => c.nombre)])].filter(Boolean);
        vaciar(lista, nombres.filter((nm) => !t || sinTilde(nm).includes(t)).slice(0, 400).map((nm) => {
          const cb = h('input', { type: 'checkbox', checked: f[k].includes(nm) });
          cb.addEventListener('change', () => { f[k] = cb.checked ? [...f[k], nm] : f[k].filter((x) => x !== nm); pintarRes(); cambiar(); });
          return h('label', { class: 'check' }, cb, h('span', null, nm));
        }), nombres.length ? null : h('p', { class: 'muted' }, 'Cargando categorías…'));
      };
      filtro.addEventListener('input', pintarLista);
      const det = h('details', { class: 'multi' }, h('summary', null, resumen),
        h('div', { class: 'multi-in' }, filtro, lista,
          h('button', { type: 'button', class: 'btn btn-xs', onclick: () => { f[k] = []; pintarRes(); pintarLista(); cambiar(); } }, 'Quitar todas')));
      det.addEventListener('toggle', () => { if (det.open) pintarLista(); });
      pintarRes();
      return h('div', { class: 'campo' }, titulo, det);
    }
    // Insignia: casillas que se combinan. f.insignia va separado por comas; vacío = Todos (también los que no tienen insignia).
    function casillasInsignia() {
      const elegidas = () => String(f.insignia || '').split(',').filter(Boolean);
      const cajas = [['', 'Todos'], ...INSIGNIAS].map(([k, t]) => {
        const cb = h('input', { type: 'checkbox' });
        cb.addEventListener('change', () => {
          const e = elegidas().filter((x) => x !== k);
          f.insignia = k ? (cb.checked ? [...e, k] : e).sort().join(',') : '';
          pintar(); cambiar();
        });
        return { k, cb, el: h('label', { class: 'check', title: k ? `Solo proveedores con insignia ${t}` : 'Incluye los que no tienen insignia' }, cb, h('span', null, t)) };
      });
      const pintar = () => { const e = elegidas(); cajas.forEach(({ k, cb }) => { cb.checked = k ? e.includes(k) : !e.length; }); };
      pintar();
      return h('div', { role: 'group', 'aria-label': 'Insignia', style: { fontSize: '12.5px', fontWeight: '600', color: 'var(--ink-2)', marginBottom: '12px' } },
        'Insignia', h('div', { style: { fontWeight: '400' } }, cajas.map((c) => c.el)));
    }
    function restablecer() {
      const q = f.q;
      f = { ...limpioF(), q, proveedor: '' };
      guardar('busq2', { ...f, q: '', proveedor: '' });
      root.replaceChildren(); montar(root);
      entrada.value = q; pintarFoto(); pintarProv(); pagina = 0; cargar();
      aviso('Filtros restablecidos.', 'ok');
    }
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
      const sel = (k, ops) => selectDe(ops, f[k], { onchange: (e) => { f[k] = e.target.value; cambiar(); } });
      contador = h('span', { class: 'f-contador' }, '—'); activosEl = h('span', { class: 'muted' });
      const filtros = h('aside', { class: 'panel filtros' },
        h('h2', null, 'Filtros'),
        h('div', { class: 'f-top' }, h('div', null, contador, h('br'), activosEl),
          h('button', { type: 'button', class: 'btn btn-xs', title: 'Volver a los filtros por defecto', onclick: restablecer }, 'Restablecer')),
        multiCat('cats', 'Categorías', 'Todas'),
        multiCat('excluir', 'Excluir categorías', 'Ninguna'),
        h('div', { class: 'fila2' }, campo('Costo desde', inp('costo_min', { placeholder: '$' })), campo('Costo hasta', inp('costo_max', { placeholder: '$' }))),
        h('div', { class: 'fila2' }, campo('Sugerido desde', inp('sug_min', { placeholder: '$' })), campo('Sugerido hasta', inp('sug_max', { placeholder: '$' }))),
        h('div', { class: 'fila2' }, campo('Margen mínimo %', inp('margen_min', { max: '99', placeholder: '0' })), campo('Stock mínimo', inp('stock_min'))),
        h('div', { class: 'fila2' }, campo('Prov. por foto ≤', inp('prov_max', { min: '1', placeholder: 'Todos' })), casillasInsignia()),
        h('div', { class: 'fila2' }, campo('Solo nuevos (días)', inp('nuevos_dias', { min: '1', placeholder: 'Todos' })),
          campo('Días bajando stock ≥', sel('dias_bajando_min', Array.from({ length: 8 }, (_, i) => [String(i), i ? `${i} de 7` : 'Cualquiera'])))),
        h('div', { class: 'fila2' }, campo('Unidades bajadas 7 d ≥', inp('mov_min', { placeholder: '0' })), campo('Analizado', sel('analizado', [['', 'Todos'], ['si', 'Sí'], ['no', 'No']]))),
        h('div', { class: 'grupo' }, campo('Ordenar por', sel('orden', ORDENES_B))));
      cont = h('div');
      root.append(
        h('div', { class: 'view-head' }, h('div', null, h('h1', null, 'Buscador'), h('p', null, 'Encuentra el producto aunque tenga otro nombre o esté mal escrito. También por foto. Tus filtros quedan guardados.'))),
        formBusq,
        h('p', { class: 'pista' }, 'Consejo: arrastra una foto aquí o pégala con Ctrl+V para buscar productos iguales. Presiona “/” para escribir.'),
        fotoBox, provBox,
        h('div', { class: 'layout' }, filtros, cont));
      cargarRes = crearResultados(cont, (t) => { contador.textContent = t == null ? '—' : `${num(t)} ${t === 1 ? 'resultado' : 'resultados'}`; });
      pintarActivos();
    }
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
        consulta: (signal) => api('GET', '/api/buscar', { query: { q: f.q, ...filtrosQuery(), pagina, por: POR_PAGINA }, signal }),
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
          h('button', { type: 'button', class: 'btn btn-xs btn-lupa', onclick: () => abrirAnalisis(pid, base || undefined) }, iconoLupa(13), ' Análisis'),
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
  // v25: número del proveedor debajo del ID, tal cual para copiar (sin abrir WhatsApp).
  // Colombia: se muestra y copia el celular de 10 dígitos (sin el 57); otros países, todos los dígitos.
  const waNacional = (d) => { const s = String(d || '').replace(/\D/g, ''); return s.length === 12 && s.startsWith('573') ? s.slice(2) : s; };
  function numeroWhatsApp(p) {
    const pr = p.proveedor && typeof p.proveedor === 'object' ? p.proveedor : {};
    const id = Number(pr.id ?? p.proveedor_id);
    if (!Number.isFinite(id)) return null;
    const caja = h('div', { class: 'wa-numero', style: { marginTop: '4px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } });
    const pintar = (d) => {
      const nro = waNacional(d);
      if (!nro) { vaciar(caja, h('span', { class: 'muted' }, 'WhatsApp proveedor: sin anotar')); return; }
      const copiar = h('button', { type: 'button', class: 'btn btn-xs' }, 'Copiar');
      copiar.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(nro); }
        catch { const r = document.createRange(); r.selectNodeContents(numEl); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); document.execCommand('copy'); }
        copiar.textContent = 'Copiado ✓'; setTimeout(() => { copiar.textContent = 'Copiar'; }, 1500);
      });
      const numEl = h('b', { style: { userSelect: 'all', fontSize: '15px', letterSpacing: '.3px' } }, nro);
      vaciar(caja, h('span', { class: 'muted' }, 'WhatsApp proveedor:'), numEl, copiar);
    };
    pintar(pr.whatsapp);
    const oir = (e) => { if (!caja.isConnected) { document.removeEventListener('wa-proveedor', oir); return; } if (e.detail.id === id) pintar(e.detail.whatsapp); };
    document.addEventListener('wa-proveedor', oir);
    return caja;
  }
  // v24: WhatsApp del proveedor (Dropi no lo da por la API: se anota una vez y sale en todas sus fichas)
  function campoWhatsApp(p) {
    const pr = p.proveedor && typeof p.proveedor === 'object' ? p.proveedor : {};
    const id = pr.id ?? p.proveedor_id;
    if (id == null) return null;
    const enlace = h('a', { class: 'btn btn-xs btn-wa', target: '_blank', rel: 'noopener noreferrer', title: 'Abrir el chat de WhatsApp del proveedor' }, ICONO_WA(), ' ');
    const entrada = h('input', { class: 'input', type: 'tel', inputmode: 'tel', value: pr.whatsapp || '', placeholder: 'WhatsApp del proveedor', 'aria-label': 'WhatsApp del proveedor', style: { maxWidth: '190px' } });
    const pintar = (num, url) => {
      if (url) { enlace.href = url; enlace.lastChild.textContent = ' +' + num; enlace.hidden = false; }
      else enlace.hidden = true;
    };
    pintar(pr.whatsapp, pr.whatsapp_url);
    const guardar = h('button', { type: 'button', class: 'btn btn-xs' }, 'Guardar');
    guardar.addEventListener('click', async () => {
      try {
        const r = await api('POST', `/api/proveedor/${encodeURIComponent(id)}`, { body: { whatsapp: entrada.value.trim() } });
        pr.whatsapp = r.whatsapp; pr.whatsapp_url = r.whatsapp_url;
        entrada.value = r.whatsapp || ''; pintar(r.whatsapp, r.whatsapp_url);
        document.dispatchEvent(new CustomEvent('wa-proveedor', { detail: { id: Number(id), whatsapp: r.whatsapp } }));
        S.cacheProd.clear();
        aviso(r.whatsapp ? `WhatsApp del proveedor #${id} guardado.` : `WhatsApp del proveedor #${id} borrado.`, 'ok');
      } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
    });
    entrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') guardar.click(); });
    // v31: si falta el número, un clic lo trae del perfil del proveedor en Dropi (Chrome) y queda guardado
    const claveWa = `whatsapp.${id}`;
    const traer = h('button', { type: 'button', class: 'btn btn-xs btn-wa', title: 'Trae el WhatsApp desde el perfil del proveedor en Dropi y lo guarda' }, ICONO_WA(), ' Traer de Dropi');
    const progWa = h('div', { class: 'ia-progreso mini', role: 'status', style: { flexBasis: '100%' } });
    const perfil = () => h('a', { href: `https://app.dropi.co/dashboard/provider/${encodeURIComponent(id)}/x`, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir su perfil en Dropi');
    traer.hidden = !!pr.whatsapp;
    const seguirWa = () => {
      const t = TRAB[claveWa]; if (!t) return;
      traer.disabled = true;
      oirTrabajo(claveWa, (a) => vaciar(progWa, h('span', { class: 'spin', 'aria-hidden': 'true' }), ` Trayendo el WhatsApp de Dropi… ${n(a.seg) || 0} s`));
      t.promesa.then((r) => {
        vaciar(progWa);
        const x = (r && r.resultado) || {};
        pr.whatsapp = x.whatsapp; pr.whatsapp_url = x.whatsapp_url;
        entrada.value = x.whatsapp || ''; pintar(x.whatsapp, x.whatsapp_url); traer.hidden = !!x.whatsapp;
        document.dispatchEvent(new CustomEvent('wa-proveedor', { detail: { id: Number(id), whatsapp: x.whatsapp } }));
        S.cacheProd.clear();
      }, (e) => vaciar(progWa, errorTexto(e) || 'No se pudo traer.', ' ', perfil())).finally(() => { traer.disabled = false; });
    };
    traer.addEventListener('click', () => {
      correrTrabajo(claveWa, (av) => lanzarTrabajo(claveWa, '/api/ia/whatsapp', av, { proveedor_id: Number(id) })).catch(() => { /* se muestra abajo */ });
      seguirWa();
    });
    setTimeout(() => {
      if (TRAB[claveWa]) { seguirWa(); return; }
      const pend = trabajoPendiente(claveWa);
      if (pend) { correrTrabajo(claveWa, (av) => seguirTrabajo(claveWa, pend.id, av)).catch(() => {}); seguirWa(); }
    }, 0);
    return h('span', { class: 'wa-prov', style: { display: 'inline-flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } }, enlace, traer, entrada, guardar, progWa);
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

  // 28 dic: las páginas de afuera se abren en Google Chrome aunque la bitácora esté en Brave (en Brave TikTok no carga).
  // Las abre el motor; si no puede, se abren en este mismo navegador.
  const EN_CHROME = !navigator.brave && /Chrome\//.test(navigator.userAgent) && !/Edg\/|OPR\//.test(navigator.userAgent);
  function abrirFuera(url) {
    const aqui = () => { window.open(url, '_blank', 'noopener'); };
    if (EN_CHROME || REMOTO || DEMO) { aqui(); return; }
    api('POST', '/api/abrir', { body: { url }, timeout: 4000 }).catch(aqui);
  }
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || EN_CHROME || REMOTO || DEMO) return;
    const a = e.target.closest && e.target.closest('a[target="_blank"]');
    if (!a || !/^https?:/i.test(a.href) || new URL(a.href).origin === location.origin) return;
    e.preventDefault(); abrirFuera(a.href);
  });
  function enlacesBusqueda(p) {
    const nombre = String(p.nombre || '').replace(/\s+/g, ' ').trim();
    const corto = nombre.split(' ').slice(0, 6).join(' ');
    const img = urlSegura(p.imagen_url);
    const lk = (href, txt, titulo) => h('a', { class: 'btn btn-sm', href, target: '_blank', rel: 'noopener noreferrer', title: titulo }, txt);
    return h('div', { class: 'enlaces' },
      lk(`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=CO&q=${encodeURIComponent(corto)}&search_type=keyword_unordered&media_type=all`, 'Biblioteca de anuncios (CO)', 'Anuncios activos en Colombia'),
      lk(`https://www.tiktok.com/search/video?q=${encodeURIComponent(corto)}`, 'TikTok', 'Buscar en TikTok'),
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
        selectorInsignia(insActual, async (v) => { const ok = await marcarProveedor(p.proveedor_id, v, nombreProv.value.trim()); if (ok) insActual = v; return ok; })),
      preliminar ? null : h('div', { class: 'linea' }, h('span', { class: 'muted', style: { fontSize: '13px' } }, 'WhatsApp:'), campoWhatsApp(p))) : null;

    return h('div', null,
      h('div', { class: 'ficha-top' },
        h('div', null, h('div', { class: 'galeria-main' }, principal), galeria.length > 1 ? thumbs : null),
        h('div', null,
          h('h2', null, p.nombre || `Producto ${p.id}`),
          h('div', { class: 'ids' }, `ID ${p.id}`, p.sku ? ` · SKU ${p.sku}` : '', n(p.n_variantes) > 1 ? ` · ${num(p.n_variantes)} variantes` : '',
            p.primera_vez ? ` · en Dropi desde ${fmtDia(p.primera_vez)}` : ''),
          preliminar ? null : numeroWhatsApp(p),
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
            h('button', { type: 'button', class: 'btn btn-lupa', onclick: () => abrirAnalisis(p.id, p) }, iconoLupa(15), ' Análisis (lupa)'),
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

  // ================= Análisis del producto (lupa) =================
  // Campos de u.analisis.datos (SPEC "Cambios 2026-12-12 (2)"). Solo estos se aceptan al importar la respuesta de Claude.
  const CAMPOS_ANALISIS = ['que_es', 'quien_compra', 'como_se_vende', 'por_que_compra', 'necesidad', 'efecto_wow', 'percepcion_valor', 'ticket',
    'proveedores_n', 'tiendas_vendiendo', 'anuncios_activos', 'dias_pautando', 'con_landing', 'precio_competencia', 'anuncio_cautivador',
    'es_black', 'quemado', 'generico', 'nicho', 'importar_desarrollar', 'palabras_clave', 'nombres_comerciales', 'angulos', 'veredicto',
    'motivo', 'enlaces', 'calc', 'proveedores_cat', 'precio_venta_real', 'competidores', 'importar', 'suple_necesidad',
    'catalogo_publico', 'puntuacion', 'decision', 'diferencial'];
  const CAMPOS_ENTEROS = ['proveedores_n', 'tiendas_vendiendo', 'anuncios_activos', 'dias_pautando', 'precio_competencia', 'precio_venta_real', 'puntuacion'];
  const CALC_DEF = { flete: 23000, cpa: 18000, util: 10, efec: 75, canc: 20, d2: 20, d3: 30, aj: 4000, pv: null };
  const lsAnalisis = (id) => LS + 'analisis.' + id;
  function analisisLocal(id) { try { const v = JSON.parse(localStorage.getItem(lsAnalisis(id))); return v && typeof v === 'object' ? v : null; } catch { return null; } }
  function datosAnalisis(a) { // acepta {datos:{...}} o el objeto plano
    if (!a || typeof a !== 'object') return {};
    return a.datos && typeof a.datos === 'object' && !Array.isArray(a.datos) ? a.datos : a;
  }
  async function leerAnalisis(id, signal) {
    const local = analisisLocal(id) || {};
    try {
      const r = await api('GET', `/api/producto/${encodeURIComponent(id)}/analisis`, { signal });
      return { datos: { ...local, ...datosAnalisis(r) }, meta: r && typeof r === 'object' ? { autor: r.autor, actualizado: r.actualizado } : {} };
    } catch (e) {
      if (noExiste(e)) return { datos: local, meta: {} }; // sin análisis aún, o motor sin esa ruta
      throw e;
    }
  }
  // Guarda una parte del análisis (el motor hace merge). Siempre deja copia en este navegador por si el motor aún no tiene la ruta.
  async function guardarAnalisis(id, parcial) {
    try { localStorage.setItem(lsAnalisis(id), JSON.stringify({ ...(analisisLocal(id) || {}), ...parcial })); } catch { /* sin espacio */ }
    try { await api('PUT', `/api/producto/${encodeURIComponent(id)}/analisis`, { body: parcial }); return 'motor'; }
    catch (e) { if (noExiste(e)) return 'local'; throw e; }
  }

  const arriba9700 = (v) => Math.max(0, Math.ceil((Math.round(v) - 9700) / 10000)) * 10000 + 9700; // 89.700, 99.700, 119.700… siempre hacia arriba
  // Calculadora COD: mismas fórmulas del artefacto "Desglose de costos COD".
  function calcularCOD(c, proveedor) {
    const efec = n(c.efec) / 100, neto = (n(c.efec) - n(c.canc)) / 100;
    const fleteDev = efec > 0 ? n(c.flete) / efec : NaN;
    const cpaCost = neto > 0 ? n(c.cpa) / neto : NaN;
    const costos = proveedor + fleteDev + cpaCost;
    const sugerido = n(c.util) < 100 ? arriba9700(costos / (1 - n(c.util) / 100)) : NaN;
    const pv = n(c.pv) != null && n(c.pv) > 0 ? n(c.pv) : sugerido;
    const utilidad = pv - costos;
    const oferta = (u, desc) => { const valor = u * pv * (1 - n(desc) / 100) + n(c.aj); return { u, desc: n(desc), valor, utilidad: valor - (u * proveedor + fleteDev + cpaCost) }; };
    return {
      fleteDev, cpaCost, costos, sugerido, pv, utilidad, pctUtilidad: costos > 0 ? (utilidad / costos) * 100 : NaN, breakeven: n(c.cpa) + utilidad,
      ofertas: [{ u: 1, desc: 0, valor: pv, utilidad }, oferta(2, c.d2), oferta(3, c.d3)],
    };
  }
  const copF = (v) => (isFinite(v) ? cop(Math.round(v)) : '—');
  const ticketDe = (v) => (!isFinite(v) || v <= 0 ? '' : v < 100000 ? 'bajo' : v <= 200000 ? 'medio' : 'alto');

  // ---- Prompts para Claude ----
  const ETIQUETAS = {
    que_es: 'Qué es', quien_compra: 'A quién se vende (quién compra)', como_se_vende: 'Cómo se vende', por_que_compra: 'Por qué lo compran',
    necesidad: 'Necesidad que suple', efecto_wow: 'Efecto wow', percepcion_valor: 'Percepción de valor', ticket: 'Ticket',
    proveedores_n: 'Proveedores (misma foto)', tiendas_vendiendo: 'Tiendas vendiendo', anuncios_activos: 'Anuncios activos', dias_pautando: 'Días pautando',
    con_landing: 'Con landing', precio_competencia: 'Precio de la competencia', anuncio_cautivador: 'Anuncio cautivador', es_black: '¿Producto black?',
    quemado: '¿Quemado?', generico: '¿Genérico?', nicho: 'Nicho', importar_desarrollar: 'Importar / desarrollar', palabras_clave: 'Palabras clave',
    nombres_comerciales: 'Nombres comerciales', veredicto: 'Veredicto', motivo: 'Motivo',
    proveedores_cat: 'Cantidad de proveedores', competidores: 'Cantidad de competidores', importar: '¿Se puede importar o desarrollar?',
    suple_necesidad: '¿Suple una necesidad?', catalogo_publico: '¿Disponible en catálogo público?', precio_venta_real: 'Precio de venta real',
    decision: 'Decisión de la hoja', puntuacion: 'Puntuación (de 10)', diferencial: 'Qué lo hace diferente',
  };
  function textoProducto(p, A) {
    const L = [];
    L.push(`Producto: ${p.nombre || 'sin nombre'} (ID Dropi ${p.id}${p.sku ? `, SKU ${p.sku}` : ''})`);
    L.push(`Enlace Dropi: ${DROPI_PRODUCTO(p.id)}`);
    const foto = urlSegura(p.imagen_url); if (/^https?:/i.test(foto)) L.push(`Foto: ${foto}`);
    const cats = lista(p.categorias); if (cats.length) L.push(`Categorías: ${cats.join(', ')}`);
    L.push(`Costo proveedor: ${cop(p.costo)} · Precio sugerido del proveedor: ${cop(p.sugerido)}`);
    L.push(`Stock real: ${num(p.stock)}${n(p.n_variantes) > 1 ? ` (${num(p.n_variantes)} variantes)` : ''}`);
    if (n(p.proveedores_foto) != null) L.push(`Proveedores con la misma foto: ${p.proveedores_estimado ? '≈' : ''}${num(p.proveedores_foto)}`);
    if (n(p.mov7) != null) L.push(`Movimiento de stock: bajó ${num(p.mov7)} unidades en 7 días; bajó ${num(p.dias_bajando_7 ?? 0)} de los últimos 7 días`);
    if (n(p.anuncios_activos) != null) L.push(`Anuncios activos (biblioteca, según mi bitácora): ${num(p.anuncios_activos)}`);
    const an = Object.entries(ETIQUETAS).filter(([k]) => A[k] != null && A[k] !== '').map(([k, t]) => `- ${t}: ${A[k] === true ? 'sí' : A[k] === false ? 'no' : A[k]}`);
    const ang = Array.isArray(A.angulos) ? A.angulos.filter((x) => x && (x.frase || x.guion)) : [];
    if (an.length || ang.length) {
      L.push('', 'Lo que ya tengo en mi análisis:', ...an);
      if (ang.length) L.push('- Ángulos:', ...ang.map((x) => `  · ${x.tipo ? x.tipo + ': ' : ''}${x.guion || x.frase}`));
    }
    return L.join('\n');
  }
  function textoCalc(p, A) {
    const c = { ...CALC_DEF, ...(A.calc || {}) };
    const r = calcularCOD(c, n(p.costo) || 0);
    return [
      `Mis costos COD (Colombia): flete ${cop(c.flete)}, CPA ${cop(c.cpa)}, efectividad ${c.efec} %, cancelados ${c.canc} %, utilidad buscada ${c.util} %.`,
      `Flete con devoluciones ${copF(r.fleteDev)} · CPA costeado ${copF(r.cpaCost)} · costos totales ${copF(r.costos)}.`,
      `PRECIO DE VENTA ELEGIDO: ${copF(r.pv)} (utilidad ${copF(r.utilidad)}, ${isFinite(r.pctUtilidad) ? Math.round(r.pctUtilidad) : '—'} %; CPA breakeven ${copF(r.breakeven)}).`,
      `Ofertas que calculé: 2 unidades ${copF(r.ofertas[1].valor)} (utilidad ${copF(r.ofertas[1].utilidad)}), 3 unidades ${copF(r.ofertas[2].valor)} (utilidad ${copF(r.ofertas[2].utilidad)}).`,
    ].join('\n');
  }
  function promptTesteo(p, A) {
    return `Hola Claude. Voy a TESTEAR este producto de Dropi Colombia (venta contraentrega / COD). Usa la metodología de producto de Leo Contra el Tiempo.

${textoProducto(p, A)}

${textoCalc(p, A)}

Necesito, en español de Colombia:
1. Ángulos de venta (metodología de Leo): mínimo 5, cada uno con su tipo (dolor, deseo, beneficio, emocional, lógico, regalo…) y una frase gancho para el anuncio.
2. Landing page: estructura sección por sección (titular, problema, solución, beneficios, prueba social, oferta, garantía, preguntas frecuentes, llamada a la acción) con los textos listos para pegar.
3. Montaje en Shopify paso a paso: producto, variantes, precio, formulario COD y apps recomendadas.
4. Ofertas por cantidad (1, 2 y 3 unidades) con precio y utilidad según mis costos de arriba.`;
  }
  function promptAnalizar(p, A) {
    return `Hola Claude. Analiza este producto de Dropi Colombia con la metodología de producto de Leo Contra el Tiempo, para decidir si lo testeo (venta contraentrega / COD).

${textoProducto(p, A)}

Revisa la Biblioteca de anuncios de Meta (Colombia), TikTok y Mercado Libre Colombia. Llena la tabla de la mentoría: qué es, a quién se vende, cómo se vende, por qué lo compran, necesidad que suple, efecto wow, percepción de valor, ticket (bajo < 100 mil, medio 100–200 mil, alto > 200 mil), tiendas vendiendo, anuncios activos, días pautando, si tiene landing, precio de la competencia, anuncio más cautivador, si es black, quemado o genérico, nicho, importar o desarrollar, palabras clave, nombres comerciales, ángulos de venta y veredicto (testear / no testear / falta info) con el motivo.

Al final dame un bloque JSON (para pegarlo en mi bitácora) con estas claves: ${CAMPOS_ANALISIS.filter((k) => k !== 'calc' && k !== 'enlaces').join(', ')}. "angulos" son 5, uno por tipo (Beneficio, Testimonio, Comparación, Validación, Emocional), cada uno {"tipo","titulo","dolor_deseo","guion","cta"} con un dolor o deseo distinto y guion de unas 50 palabras; "diferencial" es qué lo hace diferente en 2 a 4 líneas; los números van sin puntos; "con_landing" es true o false. Para la hoja usa exactamente estas opciones: ${Object.entries(HOJA_PILDORAS).map(([k, [, ops]]) => `${k}: ${ops.map((o) => o[0]).join(' / ')}`).join('; ')}.`;
  }
  function promptAnuncios(excluir = []) {
    const ids = [...new Set(excluir.map(Number).filter(Boolean))];
    return `Hola Claude. Soy dropshipper en Colombia (Dropi, venta contraentrega / COD) y uso la metodología de producto de Leo Contra el Tiempo. Hazme un análisis de mercado con la Biblioteca de anuncios.

Herramientas: usa el conector Meta Ads (ads_library_search, país CO, solo anuncios activos) y el conector Dropi para buscar en el catálogo.

Metodología:
1. Un anuncio activo con 8 o más días valida la NECESIDAD, no el producto. Anota qué necesidad o deseo resuelve y por qué la gente lo compra.
2. NO me propongas el producto que ya se pauta: busca en Dropi un producto SIMILAR que resuelva el mismo porqué y que nadie esté pautando a landing.
3. Filtros del producto en Dropi: stock ≥ 90, máximo 4 proveedores con la misma foto, proveedor verificado, premium o exclusivo, nada de juguetes ni Sex Shop, necesidad clara y valor visible en el anuncio, idealmente con efecto wow.
4. No inventes cifras: si no tienes un dato, déjalo vacío.${ids.length ? `
5. Excluye estos IDs de Dropi que ya revisé: ${ids.join(', ')}.` : ''}

Dame 5 productos. Para cada uno explica brevemente el anuncio que valida la necesidad (anunciante, enlace y desde qué fecha está activo) y por qué el producto de Dropi la resuelve.

AL FINAL entrega un bloque \`\`\`json con exactamente esta forma (5 productos):
{"mercado":[{"producto_id":0,"nombre":"","necesidad":"","anunciante":"","anuncio_url":"","anuncio_desde":"AAAA-MM-DD","que_es":"","quien_compra":"","como_se_vende":"","por_que_compra":"","precio_venta_real":0,"competidores":"Menos de 2|2 a 5|Más de 5","precio_competencia":0,"efecto_wow":"Sí|No","percepcion_valor":"Sí|No","suple_necesidad":"Sí|No","ticket":"Bajo|Medio|Alto","nombres_comerciales":"","palabras_clave":""}]}
Los números van sin puntos ni signos. "producto_id" es el ID de Dropi.`;
  }
  // ---- Resultado del análisis de mercado pegado desde claude.ai ----
  function extraerJSON(texto) {
    const t = String(texto || '');
    const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const cands = [cerca && cerca[1], t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1), t.slice(t.indexOf('['), t.lastIndexOf(']') + 1)];
    for (const c of cands) { if (!c) continue; try { return JSON.parse(c); } catch { /* sigue */ } }
    return null;
  }
  const CAMPOS_MERCADO_TXT = ['necesidad', 'anunciante', 'anuncio_url', 'anuncio_desde', 'que_es', 'quien_compra', 'como_se_vende', 'por_que_compra', 'nombres_comerciales', 'palabras_clave'];
  function datosDeMercado(x) {
    const d = {};
    for (const k of CAMPOS_MERCADO_TXT) if (x[k] != null && String(x[k]).trim() !== '') d[k] = String(x[k]).trim();
    if (d.anuncio_url && !urlSegura(d.anuncio_url)) delete d.anuncio_url;
    for (const k of ['precio_venta_real', 'precio_competencia']) { const v = n(String(x[k] ?? '').replace(/[.,]\d{1,2}$/, '').replace(/[^\d]/g, '')); if (v) d[k] = Math.round(v); } // "89.900" = 89900 (punto de miles)
    for (const k of ['competidores', 'efecto_wow', 'percepcion_valor', 'suple_necesidad', 'ticket']) { const v = opcionValida(k, x[k]); if (v) d[k] = v; }
    const partes = [d.anunciante ? `Anunciante: ${d.anunciante}` : '', d.anuncio_desde ? `desde ${d.anuncio_desde}` : '', d.anuncio_url || ''].filter(Boolean);
    if (partes.length) d.nota = 'Necesidad validada en la biblioteca de anuncios · ' + partes.join(' · ');
    return d;
  }
  function esSexShop(p) { return (Array.isArray(p.categorias) ? p.categorias : []).some((c) => /sex\s*shop|bienestar\s*sexual/i.test(sinTilde(c))); }
  function copiarTexto(t) {
    const viejo = () => {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0', top: '0' } }); ta.value = t; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); } catch { /* sin portapapeles */ } ta.remove();
    };
    try { navigator.clipboard.writeText(t).catch(viejo); } catch { viejo(); }
  }
  // Copia el prompt y abre Claude. Llamar SINCRÓNICAMENTE dentro del clic (si no, el navegador bloquea la ventana nueva).
  function abrirClaude(prompt) {
    copiarTexto(prompt);
    const url = 'https://claude.ai/new?q=' + encodeURIComponent(prompt);
    if (url.length <= 6000) { abrirFuera(url); aviso('Abrí Claude con el prompt. También quedó copiado por si lo necesitas.', 'ok'); }
    else { abrirFuera('https://claude.ai/new'); aviso('El prompt es largo: quedó copiado. Pégalo en Claude con Ctrl+V.', 'ok'); }
  }
  async function marcarTesteo(p) {
    try {
      await api('POST', `/api/producto/${encodeURIComponent(p.id)}/testeo`);
    } catch (e) {
      if (!noExiste(e)) { const m = errorTexto(e); if (m) aviso(m, 'error'); return; }
      try { // motor sin la ruta nueva: lo marco como elegido de hoy en estado "testeo", conservando las notas
        const dia = diaBogota();
        const prev = (await cargarElegidos()).find((x) => x.dia === dia && Number(x.producto_id) === Number(p.id));
        await api('POST', '/api/elegidos', { body: { dia, producto_id: p.id, estado: 'testeo', notas: (prev && prev.notas) || '' } });
      } catch (e2) { const m = errorTexto(e2); if (m) aviso(m, 'error'); return; }
    }
    aviso('Marcado en TESTEO (lo ves en la pestaña Testeados).', 'ok');
    if (S.vistas.elegidos) S.vistas.elegidos.sucia = true;
    if (S.vistas.inicio) S.vistas.inicio.sucia = true;
    if (S.vistas.testeados) S.vistas.testeados.sucia = true;
  }
  function botonTesteo(p, obtenerA, clase = 'btn btn-testeo') {
    return h('button', { type: 'button', class: clase, title: 'Marca el producto en TESTEO y abre Claude con ángulos, landing, Shopify y ofertas',
      onclick: (e) => { e.stopPropagation(); const A = obtenerA(); abrirClaude(promptTesteo(p, A)); marcarTesteo(p); } }, 'TESTEO');
  }
  function botonAnalizar(p, obtenerA, clase = 'btn btn-sm') {
    return h('button', { type: 'button', class: clase, title: 'Abre Claude con los datos del producto para llenar el análisis',
      onclick: (e) => { e.stopPropagation(); abrirClaude(promptAnalizar(p, obtenerA())); } }, 'Pedir en claude.ai (copia el prompt)');
  }

  // ---- Modal ----
  const dlgA = $('#analisis');
  let anCtrl = null; let anVaciar = null; // anVaciar: guarda lo pendiente antes de cerrar
  async function abrirAnalisis(id, previo) {
    if ($('#ficha').open) $('#ficha').close();
    if (anVaciar) anVaciar();
    if (anCtrl) anCtrl.abort();
    anCtrl = new AbortController(); const mi = anCtrl;
    const body = $('#analisis-body');
    vaciar(body, h('div', { class: 'skel', style: { height: '460px' } }));
    if (!dlgA.open) dlgA.showModal();
    dlgA.scrollTop = 0;
    try {
      const [p, an] = await Promise.all([
        api('GET', `/api/producto/${encodeURIComponent(id)}`, { signal: mi.signal }).catch((e) => { if (previo && previo.nombre && !esAbort(e)) return previo; throw e; }),
        leerAnalisis(id, mi.signal),
      ]);
      if (mi.signal.aborted) return;
      vaciar(body, contenidoAnalisis({ ...(previo || {}), ...p }, an.datos || {}, an.meta || {}));
    } catch (e) {
      if (!esAbort(e)) vaciar(body, vacio('No se pudo abrir el análisis', errorTexto(e)));
    }
  }
  $('#analisis-cerrar').addEventListener('click', () => dlgA.close());
  dlgA.addEventListener('click', (e) => { if (e.target === dlgA) dlgA.close(); });
  dlgA.addEventListener('close', () => { Calc.contexto(null); if ($('#calc-dlg').open) $('#calc-dlg').close(); if (anVaciar) anVaciar(); if (anCtrl) anCtrl.abort(); if (S.tab === 'inicio' && S.vistas.inicio) { S.vistas.inicio.sucia = true; mostrarTab('inicio'); } });

  function fotosDe(p) {
    return [...new Set([p.imagen_url, ...lista(p.galeria).map((g) => (typeof g === 'string' ? g : g && (g.url || g.urlS3)))].filter((u) => urlSegura(u)))];
  }
  function galeriaGrande(p) {
    const fotos = fotosDe(p); if (!fotos.length) fotos.push('');
    let i = 0;
    const img = h('img', { alt: p.nombre || '', referrerpolicy: 'no-referrer', decoding: 'async' });
    const cuenta = h('span', { class: 'gal-cuenta' });
    const zoom = h('a', { class: 'gal-zoom', target: '_blank', rel: 'noopener noreferrer', title: 'Abrir la foto en tamaño original' }, 'Ver original ↗');
    const thumbs = h('div', { class: 'thumbs' });
    const ir = (k) => {
      i = (k + fotos.length) % fotos.length;
      img.onerror = () => { img.onerror = null; img.src = SIN_FOTO; };
      img.src = urlSegura(fotos[i]) || SIN_FOTO;
      cuenta.textContent = `${i + 1} / ${fotos.length}`;
      const u = urlSegura(fotos[i]);
      if (/^https?:/i.test(u)) { zoom.href = u; zoom.hidden = false; } else { zoom.removeAttribute('href'); zoom.hidden = true; }
      thumbs.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    };
    fotos.forEach((u, j) => thumbs.append(h('button', { type: 'button', 'aria-label': `Foto ${j + 1}`, onclick: () => ir(j) }, imagen(u, ''))));
    const varias = fotos.length > 1;
    const caja = h('div', { class: 'gal' },
      h('div', { class: 'gal-main', tabindex: '0', 'aria-label': 'Galería de fotos. Usa las flechas del teclado para cambiar.',
        onkeydown: (e) => { if (e.key === 'ArrowLeft') { ir(i - 1); e.preventDefault(); } if (e.key === 'ArrowRight') { ir(i + 1); e.preventDefault(); } } },
      img,
      varias && h('button', { type: 'button', class: 'gal-nav gal-prev', 'aria-label': 'Foto anterior', onclick: () => ir(i - 1) }, '‹'),
      varias && h('button', { type: 'button', class: 'gal-nav gal-next', 'aria-label': 'Foto siguiente', onclick: () => ir(i + 1) }, '›'),
      cuenta),
      h('div', { class: 'gal-pie' }, h('span', { class: 'muted' }, varias ? `${fotos.length} fotos del producto` : '1 foto'), zoom),
      varias ? thumbs : null);
    ir(0);
    return caja;
  }

  // ---- Hoja de la mentoría de Leo (SPEC "Cambios 2026-12-12 (3)") ----
  const SN = [['Sí', 'Sí'], ['No', 'No']];
  // [clave, etiqueta, opciones [valor, texto], valores favorables]
  const HOJA_PILDORAS = {
    proveedores_cat: ['¿CANTIDAD DE PROVEEDORES?', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5 o más', '5 o más']], ['1', '2', '3']],
    competidores: ['¿CANTIDAD DE COMPETIDORES?', [['Menos de 2', 'Menos de 2'], ['2 a 5', '2 a 5'], ['Más de 5', 'Más de 5']], ['Menos de 2']],
    importar: ['¿SE PUEDE IMPORTAR O DESARROLLAR?', SN, ['Sí']],
    ticket: ['TICKET', [['Bajo', 'Bajo (<100k)'], ['Medio', 'Medio (100-200k)'], ['Alto', 'Alto (>200k)']], ['Bajo']],
    suple_necesidad: ['¿SUPLE UNA NECESIDAD?', SN, ['Sí']],
    efecto_wow: ['¿EFECTO WOW?', SN, ['Sí']],
    anuncio_cautivador: ['¿ANUNCIO CAUTIVADOR?', SN, ['Sí']],
    percepcion_valor: ['¿ALTA PERCEPCIÓN DE VALOR?', SN, ['Sí']],
    catalogo_publico: ['¿DISPONIBLE EN PLATAFORMAS DE CATÁLOGO PÚBLICO?', SN, ['No']],
    es_black: ['¿ES BLACK?', SN, ['No']],
  };
  const sinTilde = (v) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  // Devuelve el valor válido de la opción, o null si lo guardado no es una opción (p. ej. texto viejo de v7).
  function opcionValida(k, v) {
    if (v == null || v === '') return null;
    if (v === true) v = 'Sí'; if (v === false) v = 'No';
    if (typeof v === 'number') v = k === 'competidores' ? catCompetidores(v) : k === 'proveedores_cat' ? catProveedores(v) : v;
    if (v == null) return null;
    const t = sinTilde(v);
    const op = HOJA_PILDORAS[k][1].find(([val, txt]) => sinTilde(val) === t || sinTilde(txt) === t);
    return op ? op[0] : null;
  }
  const ticketOpcion = (pv) => (!isFinite(pv) || pv <= 0 ? null : pv < 100000 ? 'Bajo' : pv <= 200000 ? 'Medio' : 'Alto');
  // Valores precargados (se guardan solo cuando el usuario cambia algo)
  function defaultsHoja(p, A) {
    const calc = calcularCOD({ ...CALC_DEF, ...(A.calc || {}) }, n(p.costo) || 0);
    const pvReal = n(A.precio_venta_real) ?? (isFinite(calc.pv) ? calc.pv : null);
    const pf = n(p.proveedores_foto);
    return {
      proveedores_cat: pf == null ? null : pf >= 5 ? '5 o más' : String(Math.max(1, Math.round(pf))),
      ticket: ticketOpcion(pvReal),
      catalogo_publico: 'Sí',
      precio_venta_real: pvReal,
    };
  }
  function puntuarHoja(A, defs = {}) {
    let pts = 0;
    for (const [k, [, , fav]] of Object.entries(HOJA_PILDORAS)) {
      const v = opcionValida(k, A[k]) ?? defs[k] ?? null;
      if (v != null && fav.includes(v)) pts++;
    }
    return { puntuacion: pts, decision: pts >= 7 ? 'Testeo fijo' : pts >= 5 ? 'Testeo opcional' : 'No testear' };
  }
  const claseDecision = (d) => (/fijo/i.test(d || '') ? 'fijo' : /opcional/i.test(d || '') ? 'opcional' : /no/i.test(d || '') ? 'no' : '');

  // ================= IA del motor (Claude Code en la USB, con el plan del usuario) =================
  const FALTA_LOGIN = 'Falta conectar Claude en este computador (es aparte del chat de Claude). Pulsa «Conectar Claude» y autoriza en el navegador.';
  const IA_TIMEOUT = 200000;
  const TIPOS_ANGULO = ['Beneficio', 'Testimonio', 'Comparación', 'Validación', 'Emocional'];
  function textoErrorIA(e) {
    if (esAbort(e)) return 'Claude tardó demasiado en responder. Intenta otra vez.';
    const cod = e && (e.codigo || e.message);
    if (cod === 'falta_login' || cod === 'falta_claude') {
      const propio = e.message && e.message !== 'falta_login' && e.message !== 'falta_claude' ? e.message : null;
      return { login: true, texto: propio || (cod === 'falta_claude' ? 'Abre la app de Claude en este PC (la bitácora usa tu Claude para los ángulos).' : FALTA_LOGIN) };
    }
    if (noExiste(e)) return 'Aún no disponible: tu motor todavía no tiene la IA. Cuando lo actualicen, este botón funciona solo.';
    return errorTexto(e) || 'No se pudo completar.';
  }
  const textoIA = (e) => { const t = textoErrorIA(e); return typeof t === 'string' ? { login: false, texto: t } : t; };
  // Botón «Conectar Claude»: el motor abre en el navegador el login del Claude Code de ESE computador (cualquier PC).
  function botonConectarClaude() {
    const estado = h('div', { class: 'ia-login-estado', role: 'status' });
    const btn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Conectar Claude');
    btn.addEventListener('click', async () => {
      btn.disabled = true; estado.textContent = 'Abriendo el navegador…';
      try {
        const r = await api('POST', '/api/ia/login', { timeout: 30000 });
        if (r && r.logueado) { estado.textContent = 'Claude ya está conectado ✓ Vuelve a pulsar el botón.'; return; }
        vaciar(estado, 'Se abrió el navegador: pulsa «Autorizar» allá y vuelve aquí. ',
          r && r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, '¿No se abrió? Ábrelo aquí') : '');
        for (let i = 0; i < 200; i++) { // hasta 10 min
          await pausa(3000);
          const s = await api('GET', '/api/ia/login', { timeout: 30000 }).catch(() => null);
          if (s && s.logueado) { estado.textContent = 'Claude conectado ✓ Ya puedes volver a pulsar el botón.'; return; }
        }
        estado.textContent = 'No se completó la conexión. Pulsa «Conectar Claude» otra vez.';
      } catch (e) { estado.textContent = errorTexto(e) || 'No se pudo abrir el inicio de sesión.'; }
      finally { btn.disabled = false; }
    });
    return h('div', { class: 'ia-login-acciones' }, btn, estado);
  }
  const avisoIA = (t) => h('div', { class: 'aviso-suave' + (t.login ? ' ia-login' : '') }, t.texto, t.login ? botonConectarClaude() : '');
  // Peticiones largas (hasta 200 s): el botón muestra "trabajando… N s" y no se puede tocar dos veces.
  async function conCarga(btn, texto, fn) {
    const orig = [...btn.childNodes]; const t0 = Date.now();
    btn.disabled = true; btn.classList.add('cargando');
    const pintar = () => { btn.textContent = `${texto} ${Math.round((Date.now() - t0) / 1000)} s`; };
    pintar(); const iv = setInterval(pintar, 1000);
    try { return await fn(); } finally { clearInterval(iv); btn.disabled = false; btn.classList.remove('cargando'); btn.replaceChildren(...orig); }
  }
  function botonAnalisis(p, clase = 'btn btn-xs btn-analisis') {
    return h('button', { type: 'button', class: clase, title: 'Abrir la hoja de análisis del producto', onclick: (e) => { e.stopPropagation(); abrirAnalisis(p.id, p); } }, 'Análisis');
  }
  function normAngulo(x) {
    return { tipo: String(x.tipo || ''), titulo: String(x.titulo || '').replace(/^\s*\d+\s*[.)]\s*[^–—:-]{2,20}\s*[–—:-]\s*/, ''), dolor_deseo: String(x.dolor_deseo || ''), guion: String(x.guion || x.frase || ''), cta: String(x.cta || '') };
  }
  function seccionAngulos(p, A, alActualizar) {
    const msg = h('div', { class: 'ia-msg', role: 'status' });
    const cuerpo = h('div');
    const mostrarError = (e) => { vaciar(msg, avisoIA(textoIA(e))); };
    const lista = () => (Array.isArray(A.angulos) ? A.angulos.filter((x) => x && typeof x === 'object') : []);
    const mismo = (a, b) => sinTilde(a) === sinTilde(b);
    const deTipo = (t) => lista().find((x) => mismo(x.tipo, t));
    const aplicar = (r) => {
      const d = datosAnalisis(r);
      const parcial = {};
      if (Array.isArray(d.angulos)) parcial.angulos = d.angulos;
      if (d.diferencial != null) parcial.diferencial = d.diferencial;
      alActualizar(parcial); pintar();
    };
    const pedir = (ruta, body) => api('POST', ruta, { body: { producto_id: p.id, ...body }, timeout: IA_TIMEOUT });
    const genTodos = h('button', { type: 'button', class: 'btn btn-primary' }, 'Generar los 5 ángulos');
    genTodos.addEventListener('click', () => conCarga(genTodos, 'Escribiendo los 5 ángulos…', async () => {
      vaciar(msg, h('p', { class: 'muted' }, 'Claude está escribiendo los 5 ángulos con la metodología de la mentoría. Puede tardar de 1 a 3 minutos; puedes seguir llenando la hoja.'));
      try { aplicar(await pedir('/api/ia/angulos')); vaciar(msg); aviso('Listos los 5 ángulos.', 'ok'); } catch (e) { mostrarError(e); }
    }));
    function tarjetaAngulo(tipo, i) {
      const a = deTipo(tipo);
      const re = h('button', { type: 'button', class: 'btn btn-xs btn-re', title: `Regenerar solo el ángulo ${tipo}`, 'aria-label': `Regenerar el ángulo ${tipo}` }, '⟳');
      const estadoRe = h('p', { class: 'muted re-estado', role: 'status' });
      re.addEventListener('click', (e) => { e.stopPropagation(); conCarga(re, '⟳', async () => {
        estadoRe.textContent = 'Generando un ángulo nuevo…'; art.classList.add('regenerando');
        try {
          const r = await pedir('/api/ia/angulo', { tipo });
          const d = datosAnalisis(r);
          let nuevo = Array.isArray(d.angulos) ? d.angulos.find((y) => y && mismo(y.tipo, tipo)) : null;
          if (!nuevo && r && typeof r === 'object') nuevo = r.angulo && typeof r.angulo === 'object' ? r.angulo : (r.tipo && (r.guion || r.titulo) ? r : null);
          if (!nuevo) throw new ApiError('El motor no devolvió el ángulo nuevo.', 502);
          const l = lista(); const i2 = l.findIndex((y) => mismo(y.tipo, tipo));
          const nl = i2 >= 0 ? l.map((y, j) => (j === i2 ? nuevo : y)) : [...l, nuevo];
          alActualizar({ angulos: nl });
          art.replaceWith(tarjetaAngulo(tipo, i)); vaciar(msg);
        } catch (err) { estadoRe.textContent = ''; art.classList.remove('regenerando'); mostrarError(err); }
      }); });
      const x = a ? normAngulo(a) : null;
      const copiar = x && x.guion ? h('button', { type: 'button', class: 'btn btn-xs', onclick: () => { copiarTexto([x.titulo, x.guion, x.cta].filter(Boolean).join('\n\n')); aviso('Guion copiado.', 'ok'); } }, 'Copiar') : null;
      const art = h('article', { class: 'angulo-ia' + (x ? '' : ' sin') },
        h('div', { class: 'angulo-top' },
          h('h4', null, `${i + 1}. ${tipo}`, x && x.titulo ? ` – ${x.titulo}` : ''),
          h('div', { class: 'angulo-acc' }, copiar, re)),
        estadoRe,
        x ? [x.dolor_deseo ? h('span', { class: 'dolor' }, x.dolor_deseo) : null,
          x.guion ? h('p', { class: 'guion' }, x.guion) : null,
          x.cta ? h('p', { class: 'cta' }, h('b', null, 'CTA: '), x.cta) : null]
          : h('p', { class: 'muted' }, 'Sin generar. Toca ⟳ para escribir solo este.'));
      return art;
    }
    function pintar() {
      const otros = lista().filter((x) => !TIPOS_ANGULO.some((t) => mismo(x.tipo, t)));
      vaciar(cuerpo,
        h('div', { class: 'diferencial' }, h('h4', null, 'Qué lo hace diferente'),
          A.diferencial ? h('p', null, String(A.diferencial)) : h('p', { class: 'muted' }, 'Se genera junto con los 5 ángulos.')),
        h('div', { class: 'angulos-lista' }, TIPOS_ANGULO.map(tarjetaAngulo)),
        otros.length ? h('details', { class: 'otros-angulos' }, h('summary', null, `Otros ángulos guardados (${otros.length})`),
          h('ul', null, otros.map((x) => { const y = normAngulo(x); return h('li', null, h('b', null, y.tipo || 'Ángulo'), ': ', y.guion || y.titulo); }))) : null);
    }
    pintar();
    return h('section', { class: 'bloque angulos-ia' },
      h('div', { class: 'angulos-head' },
        h('div', null, h('h3', null, 'Ángulos de venta'), h('p', { class: 'muted' }, 'Los 5 tipos de la mentoría, cada uno con un dolor o deseo distinto y un guion corto estilo mentor. ⟳ cambia solo ese ángulo.')),
        genTodos),
      msg, cuerpo);
  }
  // "Analizar con Claude" con la IA del motor: llena la hoja (no toca competidores, precio de competencia ni proveedores).
  function botonIA(p, antes, despues, alError) {
    const b = h('button', { type: 'button', class: 'btn btn-ia', title: 'Claude llena la hoja: qué es, quién compra, necesidad, efecto wow, percepción de valor… No toca competidores, precio de competencia ni proveedores.' }, 'Analizar con Claude');
    b.addEventListener('click', (e) => { e.stopPropagation(); conCarga(b, 'Analizando…', async () => {
      try { await antes(); despues(await api('POST', '/api/ia/analizar', { body: { producto_id: p.id }, timeout: IA_TIMEOUT })); }
      catch (err) { alError(textoIA(err)); }
    }); });
    return b;
  }

  // ---- v13: proveedor con insignia, ⟳ proveedores y ⟳ competidores en la hoja ----
  function etiquetaProveedor(p) {
    const pr = p.proveedor && typeof p.proveedor === 'object' ? p.proveedor : {};
    const id = pr.id ?? p.proveedor_id;
    const nombre = pr.nombre || p.proveedor_nombre;
    const ins = pr.insignia || p.insignia;
    return h('span', { class: 'prov-tag' },
      h('span', { class: 'prov-nom', title: id != null ? `Proveedor ID ${id}` : null }, nombre ? String(nombre) : id != null ? `ID ${id}` : 'Proveedor sin dato'),
      insignia(ins) || h('span', { class: 'insig insig-ninguna' }, nombre || id == null ? 'Sin verificar' : 'sin dato de insignia'));
  }
  const ICONO_WA = () => s('svg', { viewBox: '0 0 24 24', width: 14, height: 14, 'aria-hidden': 'true', class: 'ico-wa' },
    s('path', { d: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z', fill: 'currentColor' }));
  const catProveedores = (t) => (t == null || t < 1 ? null : t >= 5 ? '5 o más' : String(Math.round(t)));
  const catCompetidores = (t) => (t == null ? null : t < 2 ? 'Menos de 2' : t <= 5 ? '2 a 5' : 'Más de 5');
  // Lista desplegable con los proveedores encontrados por el recuento
  function listaProveedores(r) {
    const provs = Array.isArray(r.proveedores) ? r.proveedores : [];
    const dud = Array.isArray(r.dudosos) ? r.dudosos : [];
    const nDud = Array.isArray(r.dudosos) ? dud.length : n(r.dudosos) || 0;
    const filaP = (x, dudoso) => h('li', { class: dudoso ? 'dudoso' : null },
      h('div', { class: 'lp-top' }, h('b', null, x.nombre ? String(x.nombre) : x.proveedor_id != null ? `Proveedor ${x.proveedor_id}` : 'Proveedor'), ' ', insignia(x.insignia),
        dudoso ? h('span', { class: 'tag-dudoso', title: x.motivo ? String(x.motivo) : 'Mismo precio exacto y misma foto: puede ser el mismo dueño' }, 'dudoso') : null),
      h('div', { class: 'muted' }, [x.nombre_producto ? String(x.nombre_producto) : null, x.producto_id != null ? `ID ${x.producto_id}` : null,
        n(x.costo) != null ? cop(x.costo) : null, n(x.stock) != null ? `stock ${num(x.stock)}` : null,
        n(x.similitud) != null ? `similitud ${Math.round(n(x.similitud) <= 1 ? n(x.similitud) * 100 : n(x.similitud))} %` : null].filter(Boolean).join(' · ')));
    return h('details', { class: 'lista-det' },
      h('summary', null, `${num(n(r.total) ?? provs.length)} proveedores encontrados${nDud ? ` · ${num(nDud)} dudosos` : ''}`),
      provs.length || dud.length ? h('ul', null, provs.map((x) => filaP(x, !!x.dudoso)), dud.map((x) => (typeof x === 'object' ? filaP(x, true) : null)))
        : h('p', { class: 'muted' }, 'El motor no devolvió el detalle.'));
  }
  function listaAnunciantes(lista) {
    if (!Array.isArray(lista) || !lista.length) return null;
    const nDud = lista.filter((a) => a.coincide === 'dudoso').length; // 18 dic: los dudosos se listan pero no cuentan
    return h('details', { class: 'lista-det' }, h('summary', null, `${num(lista.length - nDud)} anunciantes encontrados${nDud ? ` · ${num(nDud)} ${nDud === 1 ? 'dudoso' : 'dudosos'} (no cuentan)` : ''}`),
      h('ul', null, lista.map((a) => {
        const u = urlSegura(a.url);
        const wa = /whats|wa\.me|mensaje/i.test(String(a.destino || ''));
        return h('li', { class: a.coincide === 'dudoso' ? 'dudoso' : null },
          h('div', { class: 'lp-top' }, u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, String(a.nombre || u)) : h('b', null, String(a.nombre || 'Anunciante')),
            ' ', h('span', { class: 'tag-dest' + (wa ? ' wa' : '') }, wa ? [ICONO_WA(), ' WhatsApp'] : 'Landing'),
            a.coincide === 'dudoso' ? h('span', { class: 'tag-dudoso', title: 'El texto del anuncio no confirma que sea el mismo producto' }, 'dudoso') : null),
          a.texto_anuncio ? h('div', { class: 'muted' }, `«${a.texto_anuncio}»`) : null,
          a.desde ? h('div', { class: 'muted' }, `Anuncia desde ${fmtDia(a.desde)}`) : null);
      })));
  }

  function contenidoAnalisis(p, datos, meta) {
    const A = { ...datos };
    const defs = defaultsHoja(p, A);
    let pend = {}; let primera = true;
    let ticketManual = A.ticket_manual === true; // si lo elegiste a mano, ya no sigue al precio
    const estadoG = h('span', { class: 'guardado' });
    const enviar = async () => {
      const parcial = pend; pend = {};
      if (!Object.keys(parcial).length) return;
      estadoG.textContent = 'Guardando…';
      try {
        const donde = await guardarAnalisis(p.id, parcial);
        estadoG.textContent = donde === 'motor' ? 'Guardado en tu USB ✓' : 'Guardado en este navegador (el motor aún no guarda análisis)';
        estadoG.className = 'guardado' + (donde === 'motor' ? '' : ' medio');
        if (S.vistas.analizados) S.vistas.analizados.sucia = true;
      } catch (e) { estadoG.textContent = ''; const m = errorTexto(e); if (m) aviso(m, 'error'); }
    };
    const enviarLuego = debounce(enviar, 800);
    anVaciar = () => { if (Object.keys(pend).length) enviar(); };
    const resBar = h('div', { class: 'hoja-res' });
    const pintarRes = () => {
      const r = puntuarHoja(A, defs);
      resBar.className = 'hoja-res ' + claseDecision(r.decision);
      resBar.textContent = `${r.decision}, Puntuación: ${r.puntuacion}`;
      return r;
    };
    const cambiar = (k, v) => {
      if (primera) { // la primera vez que se guarda, también van los valores precargados
        primera = false;
        for (const [dk, dv] of Object.entries(defs)) if (dv != null && (A[dk] == null || A[dk] === '') && dk !== k) { A[dk] = dv; pend[dk] = dv; }
      }
      A[k] = v; pend[k] = v;
      const r = pintarRes(); pend.puntuacion = r.puntuacion; pend.decision = r.decision; A.puntuacion = r.puntuacion; A.decision = r.decision;
      estadoG.textContent = '…'; enviarLuego();
    };

    // Controles
    const txt = (k, ph, multi) => {
      const el = h(multi ? 'textarea' : 'input', { class: 'input', placeholder: ph || '', rows: multi ? '2' : null, value: A[k] == null ? '' : String(A[k]) });
      el.addEventListener('input', () => cambiar(k, el.value)); return el;
    };
    const entero = (k, ph, def) => {
      const el = h('input', { class: 'input', type: 'number', min: '0', step: '100', inputmode: 'numeric', placeholder: ph || '', value: n(A[k]) ?? def ?? '' });
      el.addEventListener('input', () => cambiar(k, el.value === '' ? null : Math.round(Number(el.value)))); return el;
    };
    const pildoras = {};
    const pildora = (k) => {
      const [, ops, fav] = HOJA_PILDORAS[k];
      const guardado = A[k];
      const valido = opcionValida(k, guardado);
      const inicial = valido ?? (guardado == null || guardado === '' ? defs[k] : null) ?? '';
      const sel = selectDe([['', 'Elegir…'], ...ops], inicial, { class: 'pill', 'aria-label': HOJA_PILDORAS[k][0] });
      const pintar = () => { sel.className = 'pill ' + (sel.value === '' ? 'vacia' : fav.includes(sel.value) ? 'fav' : 'desf'); };
      sel.addEventListener('change', () => { if (k === 'ticket') { ticketManual = true; A.ticket_manual = pend.ticket_manual = true; } pintar(); cambiar(k, sel.value || null); });
      pintar();
      pildoras[k] = { sel, pintar };
      const nota = guardado != null && guardado !== '' && !valido && typeof guardado !== 'object'
        ? h('div', { class: 'hoja-nota' }, 'Nota guardada: ', String(guardado)) : null;
      return [sel, nota];
    };
    const fila = (t, ...ctrl) => h('tr', null, h('th', { scope: 'row' }, t), h('td', null, ctrl));
    const sugEl = h('b');
    const pvReal = entero('precio_venta_real', '$', defs.precio_venta_real);
    pvReal.addEventListener('input', () => { // el ticket sigue al precio real mientras no lo elijas a mano
      if (ticketManual || !pildoras.ticket) return;
      const t = ticketOpcion(n(pvReal.value)); defs.ticket = t;
      pildoras.ticket.sel.value = t || ''; pildoras.ticket.pintar();
      if (t && A.ticket !== t) cambiar('ticket', t); else pintarRes();
    });
    const pintarSug = () => { const r = calcularCOD({ ...CALC_DEF, ...(A.calc || {}) }, n(p.costo) || 0); sugEl.textContent = copF(r.sugerido); };
    pintarSug();

    // ⟳ proveedores: recuento en todo el catálogo (rápido)
    const provDet = h('div', { class: 'det-hoja' });
    const reProv = h('button', { type: 'button', class: 'btn btn-xs btn-re', title: 'Volver a contar proveedores en todo el catálogo (foto, nombre y SKU)', 'aria-label': 'Volver a contar proveedores' }, '⟳');
    reProv.addEventListener('click', () => conCarga(reProv, '⟳', async () => {
      try {
        const r = await api('POST', `/api/producto/${encodeURIComponent(p.id)}/proveedores/recontar`, { timeout: 60000 });
        const tot = n(r && r.total) ?? (Array.isArray(r && r.proveedores) ? r.proveedores.length : null);
        const cat = catProveedores(tot);
        if (cat && pildoras.proveedores_cat) { pildoras.proveedores_cat.sel.value = cat; pildoras.proveedores_cat.pintar(); cambiar('proveedores_cat', cat); }
        vaciar(provDet, listaProveedores(r || {}));
      } catch (e) {
        vaciar(provDet, h('small', { class: 'muted' }, noExiste(e) ? 'Recontar proveedores: aún no disponible en tu motor.' : errorTexto(e)));
      }
    }));
    // ⟳ competidores: trabajo de Claude con la biblioteca de anuncios (asíncrono)
    const compDet = h('div', { class: 'det-hoja' });
    const compProg = h('div', { class: 'ia-progreso mini', role: 'status' });
    const reComp = h('button', { type: 'button', class: 'btn btn-xs btn-re', title: 'Claude cuenta los competidores en la biblioteca de anuncios (landing y WhatsApp)', 'aria-label': 'Contar competidores con Claude' }, '⟳');
    const pintarComp = (landing, wa, lista) => {
      vaciar(compDet,
        landing != null || wa != null ? h('div', { class: 'comp-cifras' },
          landing != null ? h('span', { class: 'comp-land' }, `${num(landing)} ${landing === 1 ? 'tienda' : 'tiendas'} a landing`) : null,
          wa != null ? h('span', { class: 'comp-wa', title: 'Anunciantes que venden por WhatsApp' }, ICONO_WA(), ` WhatsApp: ${num(wa)}`) : null) : null,
        listaAnunciantes(lista));
    };
    pintarComp(n(A.competidores_landing ?? (typeof A.competidores === 'number' ? A.competidores : null)), n(A.competidores_whatsapp), A.competidores_detalle);
    const claveComp = `competidores.${p.id}`;
    const seguirComp = () => {
      const t = TRAB[claveComp]; if (!t) return;
      reComp.disabled = true;
      oirTrabajo(claveComp, (a) => vaciar(compProg, h('span', { class: 'spin', 'aria-hidden': 'true' }), textoAvance(a, 'Claude está buscando competidores en la biblioteca de anuncios')));
      t.promesa.then((r) => {
        vaciar(compProg);
        const x = (r && (r.resultado || r)) || {};
        const landing = n(x.landing); const wa = n(x.whatsapp);
        const lista = Array.isArray(x.anunciantes) ? x.anunciantes : [];
        alActualizar({ competidores_landing: landing, competidores_whatsapp: wa, competidores_detalle: lista });
        pintarComp(landing, wa, lista);
        const cat = catCompetidores(landing);
        if (cat && pildoras.competidores) { pildoras.competidores.sel.value = cat; pildoras.competidores.pintar(); cambiar('competidores', cat); }
      }, (e) => vaciar(compProg, avisoIA(noExiste(e) ? { texto: 'Contar competidores: aún no disponible en tu motor.' } : textoIA(e))))
        .finally(() => { reComp.disabled = false; });
    };
    reComp.addEventListener('click', () => {
      correrTrabajo(claveComp, (av) => lanzarTrabajo(claveComp, '/api/ia/competidores', av, { producto_id: p.id })).catch(() => { /* se muestra abajo */ });
      seguirComp();
    });
    setTimeout(() => { // retomar un conteo que seguía corriendo (después de montar la hoja)
      if (TRAB[claveComp]) seguirComp();
      else { const pend = trabajoPendiente(claveComp); if (pend) { correrTrabajo(claveComp, (av) => seguirTrabajo(claveComp, pend.id, av)).catch(() => {}); seguirComp(); } }
    }, 0);

    const hoja = h('table', { class: 'hoja' }, h('tbody', null,
      fila('PRECIO PROVEEDOR', h('b', null, cop(p.costo)), ' ', etiquetaProveedor(p)),
      fila('WHATSAPP PROVEEDOR', campoWhatsApp(p) || h('span', { class: 'muted' }, 'Sin proveedor')),
      fila('¿CANTIDAD DE PROVEEDORES?', pildora('proveedores_cat'), ' ', reProv, n(p.proveedores_foto) != null ? h('small', { class: 'muted' }, ` Por foto: ${p.proveedores_estimado ? '≈' : ''}${num(p.proveedores_foto)}`) : null, provDet),
      fila('PRECIO DE VENTA SUGERIDO', sugEl, h('small', { class: 'muted' }, ' (de la calculadora)')),
      fila('PRECIO DE VENTA REAL', pvReal),
      fila('¿CANTIDAD DE COMPETIDORES?', pildora('competidores'), ' ', reComp, compProg, compDet),
      fila('PRECIO COMPETENCIA', entero('precio_competencia', '$')),
      fila('¿SE PUEDE IMPORTAR O DESARROLLAR?', pildora('importar')),
      fila('TICKET', pildora('ticket')),
      fila('¿SUPLE UNA NECESIDAD?', pildora('suple_necesidad')),
      fila('¿QUÉ NECESIDAD SUPLE?', txt('necesidad', 'Dolor o deseo que resuelve', true)),
      fila('¿EFECTO WOW?', pildora('efecto_wow')),
      fila('¿ANUNCIO CAUTIVADOR?', pildora('anuncio_cautivador')),
      fila('¿ALTA PERCEPCIÓN DE VALOR?', pildora('percepcion_valor')),
      fila('¿DISPONIBLE EN PLATAFORMAS DE CATÁLOGO PÚBLICO?', pildora('catalogo_publico')),
      fila('¿ES BLACK?', pildora('es_black'))));
    pintarRes();

    const iaMsg = h('div', { class: 'ia-msg', role: 'status' });
    const alActualizar = (parcial) => { // lo que la IA ya guardó en el motor: solo copia local
      Object.assign(A, parcial);
      try { localStorage.setItem(lsAnalisis(p.id), JSON.stringify({ ...(analisisLocal(p.id) || {}), ...parcial })); } catch { /* sin espacio */ }
      if (S.vistas.analizados) S.vistas.analizados.sucia = true;
    };
    const alIA = async (r) => {
      const d = datosAnalisis(r);
      const nuevos = { ...A, ...d };
      const sc = puntuarHoja(nuevos, defaultsHoja(p, nuevos));
      alActualizar({ ...d, puntuacion: sc.puntuacion, decision: sc.decision });
      if (sc.puntuacion !== n(d.puntuacion) || sc.decision !== d.decision) { try { await guardarAnalisis(p.id, { puntuacion: sc.puntuacion, decision: sc.decision }); } catch { /* queda la copia local */ } }
      aviso('Claude llenó la hoja. Revisa y ajusta lo que haga falta.', 'ok');
      vaciar($('#analisis-body'), contenidoAnalisis(p, { ...nuevos, puntuacion: sc.puntuacion, decision: sc.decision }, { autor: 'claude', actualizado: (r && r.actualizado) || new Date().toISOString() }));
    };

    // La calculadora flotante trabaja sobre este producto mientras la ventana esté abierta
    Calc.contexto({
      p, calc: A.calc,
      alCambiar: (c) => {
        const pvAntes = n((A.calc || {}).pv);
        cambiar('calc', c); pintarSug();
        if (n(c.pv) != null && n(c.pv) !== pvAntes) { pvReal.value = c.pv; pvReal.dispatchEvent(new Event('input')); }
      },
    });

    const g = ganancia(p);
    const enlaces = Array.isArray(A.enlaces) ? A.enlaces.filter((x) => x && /^https?:/i.test(urlSegura(x.url))) : [];
    const detalle = h('table', { class: 'tabla-an' }, h('tbody', null,
      ...[['Qué es', txt('que_es', 'En una frase, qué es', true)], ['Quién compra', txt('quien_compra', 'A quién se le vende', true)],
        ['Cómo se vende', txt('como_se_vende', 'Formato del anuncio, demostración, oferta…', true)], ['Por qué lo compran', txt('por_que_compra', 'La razón de compra', true)],
        ['Palabras clave', txt('palabras_clave', 'Para buscar en la biblioteca y TikTok')],
        ['Nombres comerciales', txt('nombres_comerciales', 'Cómo lo llaman otras tiendas')],
        ['Enlaces', enlaces.length ? h('div', { class: 'enlaces', style: { marginTop: 0 } }, enlaces.map((x) => h('a', { class: 'btn btn-sm', href: urlSegura(x.url), target: '_blank', rel: 'noopener noreferrer' }, x.texto || 'Enlace'))) : h('span', { class: 'muted' }, '—')],
      ].map(([t, c]) => h('tr', null, h('th', { scope: 'row' }, t), h('td', null, c)))));

    // Importar la respuesta de Claude (bloque JSON)
    const pegado = h('textarea', { class: 'input', rows: '3', placeholder: 'Pega aquí la respuesta de Claude (con su bloque JSON) y toca Importar.' });
    const importar = h('button', { type: 'button', class: 'btn btn-sm', onclick: () => {
      const m = pegado.value.match(/\{[\s\S]*\}/);
      let obj = null; try { obj = m ? JSON.parse(m[0]) : null; } catch { obj = null; }
      if (!obj || typeof obj !== 'object') { aviso('No encontré un JSON válido en lo que pegaste.', 'error'); return; }
      let k2 = 0;
      for (const k of CAMPOS_ANALISIS) {
        if (!(k in obj) || k === 'calc' || k === 'puntuacion' || k === 'decision') continue;
        let v = obj[k];
        if (CAMPOS_ENTEROS.includes(k)) v = n(String(v).replace(/[^\d.-]/g, '')) == null ? null : Math.round(n(String(v).replace(/[^\d.-]/g, '')));
        else if (k === 'angulos') v = Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map(normAngulo) : [];
        else if (k === 'enlaces') v = Array.isArray(v) ? v.filter((x) => x && urlSegura(x.url)).map((x) => ({ texto: String(x.texto || x.url), url: String(x.url) })) : [];
        else if (k === 'con_landing') v = v === true || /^s[ií]/i.test(String(v)) ? true : v === false || /^no/i.test(String(v)) ? false : null;
        else if (HOJA_PILDORAS[k]) v = opcionValida(k, v) ?? (v == null ? null : String(v));
        else if (v != null && typeof v === 'object') continue;
        else if (v != null) v = String(v);
        pend[k] = v; A[k] = v; k2++;
      }
      if (!k2) { aviso('El JSON no trae campos del análisis.', 'error'); return; }
      const r = puntuarHoja(A, defs); pend.puntuacion = A.puntuacion = r.puntuacion; pend.decision = A.decision = r.decision;
      enviar().then(() => { aviso(`Importé ${k2} campos del análisis.`, 'ok'); vaciar($('#analisis-body'), contenidoAnalisis(p, A, meta)); });
    } }, 'Importar');

    return h('div', { class: 'an' },
      p.volver ? h('button', { type: 'button', class: 'btn btn-sm', style: { marginBottom: '10px' }, onclick: () => abrirAnalisis(p.volver.id, p.volver) }, `‹ Volver a ${p.volver.nombre || 'el producto que se vende'}`) : null,
      h('div', { class: 'an-head' },
        h('div', null,
          h('h2', null, p.nombre || `Producto ${p.id}`),
          h('div', { class: 'ids' }, `ID ${p.id}`, p.sku ? ` · SKU ${p.sku}` : '', ` · stock ${num(p.stock)}`, meta && meta.actualizado ? ` · análisis ${hace(meta.actualizado)}${meta.autor ? ` (${meta.autor})` : ''}` : ''),
          numeroWhatsApp(p),
          g && g.dudoso ? h('div', { class: 'medio', style: { fontSize: '12.5px' } }, 'Ojo: el sugerido de Dropi es más de 10× el costo (dato raro).') : null),
        h('div', { class: 'acciones' },
          botonTesteo(p, () => A, 'btn btn-testeo btn-grande'),
          botonIA(p, enviar, alIA, (tx) => { vaciar(iaMsg, avisoIA(tx)); }),
          h('a', { class: 'btn', href: DROPI_PRODUCTO(p.id), target: '_blank', rel: 'noopener noreferrer' }, 'Ver en Dropi ↗'),
          estadoG)),
      iaMsg,
      n(p.dias_seguidos) != null && !p.volver && !p.ya_elegido ? bloqueViables(p) : null, // 28 dic: si llegó desde los viables de otro, ya está elegido
      h('div', { class: 'an-top' },
        h('div', null, galeriaGrande(p), enlacesBusqueda(p), bloqueStock(p.id, false, p.costo)),
        h('div', null,
          h('div', { class: 'hoja-wrap' }, hoja, resBar),
          h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'btn', onclick: () => Calc.abrir() }, iconoCalc(16), ' Abrir calculadora')))),
      seccionAngulos(p, A, alActualizar),
      h('details', { class: 'bloque mas-detalle' }, h('summary', null, 'Más detalle'), h('div', { class: 'tabla-wrap', style: { marginTop: '10px' } }, detalle),
        h('h3', { style: { marginTop: '16px' } }, 'Traer la respuesta de Claude'),
        h('p', { class: 'muted', style: { margin: '0 0 8px', fontSize: '13px' } }, 'Si la IA del motor no está disponible: toca «Pedir en claude.ai», y cuando Claude te responda copia todo y pégalo aquí. Se llenan la hoja, el detalle y los ángulos.'),
        pegado, h('div', { class: 'acciones', style: { marginTop: '8px' } }, importar, botonAnalizar(p, () => A, 'btn btn-sm'))));
  }

  function editorAngulos(lst, alCambiar) {
    const caja = h('div', { class: 'angulos' });
    const tipos = h('datalist', { id: 'tipos-angulo' }, ['Dolor', 'Deseo', 'Beneficio', 'Emocional', 'Lógico', 'Regalo', 'Urgencia', 'Autoridad', 'Comparación'].map((t) => h('option', { value: t })));
    const pintar = () => {
      vaciar(caja, tipos, lst.map((a, i) => {
        const tipo = h('input', { class: 'input', list: 'tipos-angulo', placeholder: 'Tipo', value: a.tipo });
        const frase = h('input', { class: 'input', placeholder: 'Frase del ángulo', value: a.frase });
        tipo.addEventListener('input', () => { a.tipo = tipo.value; alCambiar(lst.map((x) => ({ ...x }))); });
        frase.addEventListener('input', () => { a.frase = frase.value; alCambiar(lst.map((x) => ({ ...x }))); });
        return h('div', { class: 'angulo' }, tipo, frase, h('button', { type: 'button', class: 'btn btn-xs', 'aria-label': 'Quitar ángulo', onclick: () => { lst.splice(i, 1); alCambiar(lst.map((x) => ({ ...x }))); pintar(); } }, '×'));
      }), h('button', { type: 'button', class: 'btn btn-xs', onclick: () => { lst.push({ tipo: '', frase: '' }); pintar(); caja.querySelector('.angulo:last-of-type input')?.focus(); } }, '+ Agregar ángulo'));
    };
    pintar();
    return caja;
  }

  function iconoCalc(tam = 22) {
    return s('svg', { viewBox: '0 0 24 24', width: tam, height: tam, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true' },
      s('rect', { x: 5, y: 3, width: 14, height: 18, rx: 2.5 }), s('path', { d: 'M8 7h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01' }));
  }

  // ================= Calculadora flotante ("Desglose de costos", diseño oscuro del artefacto) =================
  const Calc = (() => {
    const DEF = { prov: 30000, flete: 23000, cpa: 18000, util: 10, efec: 75, canc: 20, d2: 20, d3: 30, aj: 4000, pv: null };
    const PCT = { util: 1, efec: 1, canc: 1, d2: 1, d3: 1 };
    const dlg = $('#calc-dlg'); const cuerpo = $('#calc-body');
    let st = { ...DEF }; let ctx = null; const inp = {}; const out = {};
    const FMT = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
    const money = (v) => (isFinite(v) ? FMT.format(Math.round(v)) + ' COP' : '—');
    const dec = (v) => (v / 100).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const digitos = (v) => { const d = String(v).replace(/[^\d]/g, ''); return d ? parseInt(d, 10) : 0; };
    const signo = (el, v) => { el.classList.toggle('pos', v >= 0.5); el.classList.toggle('neg', v <= -0.5); };
    function calcular() {
      const r = calcularCOD(st, st.prov);
      return { ...r, utc: r.sugerido - r.costos };
    }
    function render(saltar) {
      for (const k of Object.keys(inp)) if (k !== saltar) inp[k].value = PCT[k] ? String(st[k]) : FMT.format(st[k] ?? 0);
      const r = calcular();
      out.f_fdev.textContent = 'flete ÷ ' + dec(st.efec);
      out.f_cpac.textContent = 'CPA ÷ ' + dec(st.efec - st.canc) + ' (efect. − cancel.)';
      out.f_sug.textContent = 'costos ÷ ' + dec(100 - st.util) + ', hacia arriba a 9.700';
      out.fdev.textContent = money(r.fleteDev); out.cpac.textContent = money(r.cpaCost); out.tot.textContent = money(r.costos);
      out.utc.textContent = money(r.utc); out.sug.textContent = money(r.sugerido);
      out.utr.textContent = money(r.utilidad); signo(out.utr, r.utilidad);
      out.pct.textContent = isFinite(r.pctUtilidad) ? r.pctUtilidad.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %' : '—'; signo(out.pct, r.utilidad);
      out.be.textContent = money(r.breakeven); signo(out.be, r.breakeven);
      out.v2.textContent = money(r.ofertas[1].valor); out.u2.textContent = money(r.ofertas[1].utilidad); signo(out.u2, r.ofertas[1].utilidad);
      out.v3.textContent = money(r.ofertas[2].valor); out.u3.textContent = money(r.ofertas[2].utilidad); signo(out.u3, r.ofertas[2].utilidad);
    }
    const guardarLuego = debounce(() => {
      const c = { flete: st.flete, cpa: st.cpa, util: st.util, efec: st.efec, canc: st.canc, d2: st.d2, d3: st.d3, aj: st.aj, pv: st.pv };
      if (ctx) ctx.alCambiar(c); else guardar('calc.v2', st);
    }, 400);
    function cambio(saltar) { render(saltar); guardarLuego(); }
    function stepper(k, paso, chico) {
      const el = h('input', { inputmode: 'numeric', autocomplete: 'off', 'aria-label': k });
      el.addEventListener('input', () => { st[k] = digitos(el.value); if (PCT[k] && st[k] > 100) st[k] = 100; el.value = el.value.replace(/[^\d.]/g, ''); cambio(k); });
      el.addEventListener('blur', () => render());
      el.addEventListener('focus', () => el.select());
      inp[k] = el;
      return h('div', { class: 'stepper' + (chico ? ' sm' : '') },
        h('button', { type: 'button', 'aria-label': 'Restar', onclick: () => { st[k] = Math.max(0, (st[k] || 0) - paso); cambio(); } }, '−'), el,
        h('button', { type: 'button', 'aria-label': 'Sumar', onclick: () => { st[k] = (st[k] || 0) + paso; if (PCT[k] && st[k] > 100) st[k] = 100; cambio(); } }, '+'));
    }
    const o = (k) => (out[k] = h('div', { class: 'val' }));
    const fx = (k) => (out[k] = h('small'));
    const fila = (cls, lbl, der) => h('div', { class: 'row ' + cls }, lbl, der);
    const ed = (t, extra) => h('div', { class: 'lbl' }, h('span', { class: 'tag' }, 'Editable'), h('b', null, t), extra || null);
    const lb = (t, sub) => h('div', { class: 'lbl' }, h('b', null, t), typeof sub === 'string' ? h('small', null, sub) : sub);
    const titulo = h('span', { class: 'calc-prod' });
    function montar() {
      const pct = (k, t) => h('div', { class: 'param' }, h('label', null, t, ' ', h('span', null, '%')), stepper(k, 1, true));
      const desc = (k) => { const el = h('input', { inputmode: 'numeric', 'aria-label': 'Descuento' }); el.addEventListener('input', () => { st[k] = Math.min(100, digitos(el.value)); cambio(k); }); inp[k] = el; return el; };
      vaciar(cuerpo, h('div', { class: 'calc-wrap' },
        h('div', { class: 'calc-top' }, titulo, h('button', { type: 'button', class: 'calc-x', 'aria-label': 'Cerrar calculadora', onclick: () => dlg.close() }, '×')),
        h('div', { class: 'col' },
          h('div', { class: 'card' },
            h('div', { class: 'head' }, h('h2', null, 'Desglose de costos'), h('span', { class: 'cur' }, 'COP')),
            fila('in', ed('Precio proveedor'), stepper('prov', 1000)),
            fila('in', ed('Flete base'), stepper('flete', 1000)),
            fila('', lb('Flete con devoluciones', fx('f_fdev')), o('fdev')),
            fila('in', ed('CPA base'), stepper('cpa', 1000)),
            fila('', lb('CPA costeado', fx('f_cpac')), o('cpac')),
            fila('strong', lb('Costos totales', 'proveedor + flete dev. + CPA cost.'), o('tot')),
            fila('', lb('Utilidad calculada', 'sugerido − costos'), o('utc')),
            fila('sug', lb('Precio de venta sugerido', fx('f_sug')), o('sug')),
            fila('in', ed('Precio de venta manual', h('button', { type: 'button', class: 'link', onclick: () => { const r = calcular(); if (isFinite(r.sugerido)) { st.pv = r.sugerido; cambio(); } } }, 'Usar el sugerido')), stepper('pv', 100)),
            fila('strong', lb('Utilidad real', 'precio manual − costos'), o('utr')),
            fila('', lb('% de utilidad', 'utilidad real ÷ costos'), o('pct')),
            fila('strong', lb('CPA breakeven', 'CPA base + utilidad real'), o('be')))),
        h('div', { class: 'col' },
          h('div', { class: 'card' }, h('div', { class: 'head' }, h('h2', null, 'Parámetros'), h('span', { class: 'cur' }, '%')),
            h('div', { class: 'params' }, pct('util', 'Utilidad'), pct('efec', 'Efectividad'), pct('canc', 'Cancelados/rech.'))),
          h('div', { class: 'card' }, h('div', { class: 'head' }, h('h2', null, 'Ofertas de cantidad'), h('span', { class: 'cur' }, 'COP')),
            h('div', { class: 'offers' },
              h('div', { class: 'offer' }, h('div', { class: 't' }, '2 unidades · −', desc('d2'), '%'), h('div', { class: 'kv' }, h('span', null, 'Valor'), (out.v2 = h('b'))), h('div', { class: 'kv' }, h('span', null, 'Utilidad'), (out.u2 = h('b')))),
              h('div', { class: 'offer' }, h('div', { class: 't' }, '3 unidades · −', desc('d3'), '%'), h('div', { class: 'kv' }, h('span', null, 'Valor'), (out.v3 = h('b'))), h('div', { class: 'kv' }, h('span', null, 'Utilidad'), (out.u3 = h('b'))))),
            h('div', { class: 'extra' }, h('span', null, 'Ajuste fijo por oferta (calculadora de la mentoría: 4.000)'), stepper('aj', 1000))),
          h('div', { class: 'card notes' }, h('h2', null, 'Fórmulas fijas'), h('ul', null,
            h('li', null, 'Flete con devoluciones = ', h('code', null, 'flete ÷ efectividad')),
            h('li', null, 'CPA costeado = ', h('code', null, 'CPA base ÷ (efectividad − cancelados)')),
            h('li', null, 'Costos totales = ', h('code', null, 'proveedor + flete dev. + CPA costeado')),
            h('li', null, 'Precio sugerido = ', h('code', null, 'costos ÷ (1 − utilidad %)'), ', redondeado hacia arriba a 9.700'),
            h('li', null, 'Utilidad real = ', h('code', null, 'precio manual − costos'), ' · CPA breakeven = ', h('code', null, 'CPA base + utilidad real')),
            h('li', null, 'Oferta valor = ', h('code', null, 'unidades × precio manual × (1 − descuento) + ajuste')),
            h('li', null, 'Oferta utilidad = ', h('code', null, 'valor − (unidades × proveedor + flete dev. + CPA costeado)'), '. Flete y CPA se pagan una vez por pedido.')),
          h('p', { style: { margin: '10px 0 0' } }, h('button', { type: 'button', class: 'reset', onclick: () => { st = { ...DEF, prov: ctx ? n(ctx.p.costo) ?? DEF.prov : DEF.prov }; st.pv = calcular().sugerido; cambio(); } }, 'Volver a los valores por defecto'))))));
    }
    function abrir() {
      if (ctx) {
        st = { ...DEF, ...(ctx.calc && typeof ctx.calc === 'object' ? ctx.calc : {}), prov: n(ctx.p.costo) ?? DEF.prov };
        titulo.textContent = 'Producto: ' + (ctx.p.nombre || ctx.p.id) + ' · se guarda en su análisis';
      } else {
        st = { ...DEF, ...leer('calc.v2', {}) };
        titulo.textContent = 'Calculadora libre (sin producto abierto)';
      }
      for (const k of Object.keys(DEF)) if (k !== 'pv' && !isFinite(n(st[k]))) st[k] = DEF[k];
      if (n(st.pv) == null || n(st.pv) <= 0) { const r = calcularCOD({ ...st, pv: null }, st.prov); st.pv = isFinite(r.sugerido) ? r.sugerido : 0; }
      render();
      if (!dlg.open) dlg.showModal();
    }
    function contexto(c) { ctx = c; if (c) c.calc = c.calc || null; }
    montar();
    $('#calc-fab').addEventListener('click', abrir);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { if (ctx && ctx.p) { /* lo pendiente ya va por guardarLuego */ } });
    return { abrir, contexto };
  })();

  // ================= Vistas: Analizados y Testeados =================
  function partesItem(it) {
    const p = it && it.producto && typeof it.producto === 'object' ? { ...it.producto } : { ...(it || {}) };
    if (p.id == null && it && it.producto_id != null) p.id = it.producto_id;
    const an = it && it.analisis ? it.analisis : (p.analisis || null);
    const datos = { ...(analisisLocal(p.id) || {}), ...datosAnalisis(an) };
    return { p, datos, fecha: (an && an.actualizado) || it.actualizado || null, testeo: it && it.testeo ? it.testeo : null };
  }
  function filaHoja(it, modo) {
    const { p, datos, fecha, testeo } = partesItem(it);
    const r = n(datos.puntuacion) != null && datos.decision ? { puntuacion: n(datos.puntuacion), decision: datos.decision } : puntuarHoja(datos, defaultsHoja(p, datos));
    const abrir = () => abrirAnalisis(p.id, p);
    const pvReal = n(datos.precio_venta_real) ?? n((datos.calc || {}).pv);
    return h('tr', { tabindex: '0', 'aria-label': p.nombre || 'Producto', onclick: abrir, onkeydown: (e) => { if (e.key === 'Enter') abrir(); } },
      h('td', { class: 'l-foto' }, imagen(p.imagen_url, '')),
      h('td', { class: 'l-nombre' }, h('div', { class: 'n', title: p.nombre || '' }, p.nombre || `Producto ${p.id}`), h('div', { class: 'muted' }, `ID ${p.id}`)),
      h('td', { class: 'num', 'data-t': 'Costo' }, cop(p.costo)),
      h('td', { class: 'num', 'data-t': 'Precio real' }, pvReal ? cop(pvReal) : '—'),
      h('td', { 'data-t': 'Decisión' }, h('span', { class: 'pill-dec ' + claseDecision(r.decision) }, `${r.decision} · ${r.puntuacion}/10`)),
      h('td', { class: 'l-fecha', 'data-t': modo === 'testeados' ? 'Testeo' : 'Analizado' },
        modo === 'testeados' ? (testeo && testeo.dia ? fmtDia(testeo.dia) : '—') : (fecha ? fmtFechaHora(fecha) : '—')),
      h('td', { class: 'l-acc' }, botonAnalisis(p), modo === 'analizados' ? botonTesteo(p, () => datos, 'btn btn-xs btn-testeo') : null));
  }
  function tablaHojas(items, modo) {
    return h('div', { class: 'lista-hojas' }, h('table', null,
      h('thead', null, h('tr', null, ['', 'Producto', 'Costo', 'Precio real', 'Decisión', modo === 'testeados' ? 'Testeo' : 'Analizado', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, items.map((it) => filaHoja(it, modo)))));
  }
  function vistaHojas(modo) {
    const POR = 48;
    let cont, pagina = 0, ctrl;
    // Motor sin la ruta nueva: armo la lista con lo que hay (análisis guardados en este navegador / elegidos en testeo).
    async function respaldo(signal) {
      if (modo === 'analizados') {
        const ids = [];
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LS + 'analisis.')) ids.push(Number(k.slice((LS + 'analisis.').length))); } } catch { /* sin acceso */ }
        const prods = await Promise.all(ids.filter(Boolean).slice(0, 96).map((id) => obtenerProducto(id).catch(() => null)));
        const items = prods.filter(Boolean).map((p) => ({ ...p, analisis: { datos: analisisLocal(p.id) } }));
        return { total: items.length, items, respaldo: true };
      }
      const el = (await cargarElegidos()).filter((e) => e.estado === 'testeo').sort((a, b) => b.dia.localeCompare(a.dia));
      if (signal && signal.aborted) return { items: [] };
      const items = await Promise.all(el.map(async (e) => {
        const p = e.producto && typeof e.producto === 'object' ? e.producto : await obtenerProducto(e.producto_id).catch(() => ({ id: e.producto_id }));
        return { ...p, id: p.id ?? e.producto_id, analisis: { datos: analisisLocal(e.producto_id) || {} }, testeo: { dia: e.dia, estado: e.estado } };
      }));
      return { total: items.length, items, respaldo: true };
    }
    function montar(root) {
      cont = h('div');
      root.append(h('div', { class: 'view-head' }, h('div', null,
        h('h1', null, modo === 'analizados' ? 'Analizados' : 'Testeados'),
        h('p', null, modo === 'analizados' ? 'Todos los productos con análisis guardado, el más reciente primero.' : 'Todos los productos que marcaste con TESTEO, con su fecha, precio real y puntuación.'))), cont);
    }
    async function cargar() {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController(); const mi = ctrl;
      vaciar(cont, esqueleto(8));
      let r;
      try { r = await api('GET', '/api/' + modo, { query: modo === 'analizados' ? { pagina, por: POR } : {}, signal: mi.signal }); }
      catch (e) {
        if (esAbort(e)) return;
        if (noExiste(e)) { try { r = await respaldo(mi.signal); } catch (e2) { if (!esAbort(e2)) vaciar(cont, vacio('No se pudo cargar la lista', errorTexto(e2))); return; } }
        else { vaciar(cont, vacio('No se pudo cargar la lista', errorTexto(e), h('button', { type: 'button', class: 'btn', onclick: cargar }, 'Reintentar'))); return; }
      }
      if (mi.signal.aborted) return;
      const items = itemsDe(r);
      const total = n(r && r.total) ?? items.length;
      vaciar(cont,
        h('div', { class: 'res-head' }, h('div', null, h('strong', null, num(total)), modo === 'analizados' ? ' productos analizados' : ' productos en testeo'),
          r && r.respaldo ? h('span', { class: 'muted', style: { fontSize: '12.5px' } }, 'Lista armada en este navegador (el motor aún no tiene esta sección)') : null),
        items.length ? tablaHojas(items, modo)
          : vacio(modo === 'analizados' ? 'Aún no has analizado productos' : 'Aún no has testeado productos',
            modo === 'analizados' ? 'Toca «Análisis» en cualquier producto y llena la hoja.' : 'En la ventana de análisis toca TESTEO.'),
        modo === 'analizados' ? paginador(total, pagina, POR, (i) => { pagina = i; cargar(); window.scrollTo({ top: 0, behavior: 'smooth' }); }) : null);
    }
    return { montar, cargar };
  }
  const Analizados = vistaHojas('analizados');

  // ================= Gráfica de stock de 8 días (SVG propio) =================
  const cacheStock = new Map();
  function stockSimulado(id) { // solo en demo, si la ruta aún no existe
    let x = (Number(id) || 7) % 9973; const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
    let st = 120 + Math.round(rnd() * 400); const dias = [];
    for (let i = 7; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const sin = rnd() < 0.1;
      const baja = rnd() < 0.75 ? Math.round(rnd() * 40) : -Math.round(rnd() * 15);
      const prev = st; st = Math.max(0, st - baja);
      dias.push({ fecha: diaBogota(d), stock: sin ? null : st, bajada: Math.max(0, prev - st) });
    }
    return { dias, simulado: true };
  }
  function stockDe(id) {
    if (!cacheStock.has(id)) {
      cacheStock.set(id, api('GET', `/api/producto/${encodeURIComponent(id)}/stock`, { query: { dias: 8 } })
        .catch((e) => { if (noExiste(e) && DEMO) return stockSimulado(id); cacheStock.delete(id); throw e; }));
    }
    return cacheStock.get(id);
  }
  function graficaStock(dias, mini) {
    const W = mini ? 240 : 360, H = mini ? 92 : 170;
    const top = mini ? 14 : 20, bot = mini ? 16 : 22, izq = mini ? 2 : 34, der = 2;
    const ch = H - top - bot, cw = W - izq - der;
    const vals = ventasPorDia(dias);
    const max = Math.max(1, ...vals.filter((v) => v != null));
    const paso = cw / Math.max(1, dias.length); const bw = paso * 0.62;
    const y = (v) => top + ch - (v / max) * ch;
    const kids = [];
    if (!mini) {
      for (const f of [0, 0.5, 1]) {
        const v = Math.round(max * f);
        kids.push(s('line', { x1: izq, x2: W - der, y1: y(v), y2: y(v), class: 'g-eje' }), s('text', { x: izq - 5, y: y(v) + 3, class: 'g-y', 'text-anchor': 'end' }, num(v)));
      }
    } else kids.push(s('line', { x1: izq, x2: W - der, y1: top + ch, y2: top + ch, class: 'g-eje' }));
    dias.forEach((d, i) => {
      const x = izq + i * paso + (paso - bw) / 2; const v = vals[i];
      const [, mm, dd] = String(d.fecha || '').slice(0, 10).split('-');
      const etiqueta = dd && mm ? `${dd}/${mm}` : '';
      const tip = `${etiqueta}: ${v == null ? 'sin dato' : 'vendió ' + num(v) + (v === 1 ? ' unidad' : ' unidades')}${d.estimado && v != null ? ' (estimado)' : ''}${n(d.stock) != null ? ` · stock ${num(d.stock)}` : ''}`;
      if (v == null) {
        kids.push(s('rect', { x, y: top + ch * 0.35, width: bw, height: ch * 0.65, rx: 3, class: 'g-sin' }, s('title', null, tip)),
          s('text', { x: x + bw / 2, y: top + ch * 0.35 - 3, class: 'g-num g-sin-t', 'text-anchor': 'middle' }, mini ? '—' : 'sin dato'));
      } else {
        const hh = Math.max(1.5, (v / max) * ch);
        kids.push(s('rect', { x, y: top + ch - hh, width: bw, height: hh, rx: 3, class: v > 0 ? 'g-bar g-baja' : 'g-bar', ...(d.estimado ? { style: 'opacity:.4' } : {}) }, s('title', null, tip)),
          s('text', { x: x + bw / 2, y: top + ch - hh - 3, class: 'g-num', 'text-anchor': 'middle' }, mini && v >= 10000 ? `${Math.round(v / 1000)}k` : num(v)));
      }
      kids.push(s('text', { x: x + bw / 2, y: H - (mini ? 4 : 6), class: 'g-x', 'text-anchor': 'middle' }, etiqueta));
    });
    return s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'g-stock' + (mini ? ' mini' : ''), role: 'img', 'aria-label': TIT_STOCK }, kids);
  }
  const TIT_STOCK = 'Unidades vendidas por día (8 días)';
  // Unidades vendidas cada día = lo que bajó el stock ese día (si subió por reposición, cuenta 0).
  function ventasPorDia(dias) {
    return dias.map((d, i) => {
      if (n(d.bajada) != null) return Math.max(0, n(d.bajada));
      const a = i > 0 ? n(dias[i - 1].stock) : null, b = n(d.stock);
      return a != null && b != null ? Math.max(0, a - b) : null;
    });
  }
  function bajadaTotal(dias) {
    return ventasPorDia(dias).reduce((t, v) => t + (v || 0), 0);
  }
  // Bloque que se llena solo (en mini, cuando la tarjeta se ve en pantalla)
  function bloqueStock(id, mini, precio) {
    const caja = h('div', { class: 'stock8' + (mini ? ' mini' : '') }, mini ? null : h('h3', null, TIT_STOCK), h('div', { class: 'skel g-skel' }));
    if (id == null) { caja.replaceChildren(); return caja; }
    const cargar = () => stockDe(id).then((r) => {
      const dias = (Array.isArray(r) ? r : r && Array.isArray(r.dias) ? r.dias : []).slice(-8);
      if (!dias.length) { vaciar(caja, mini ? null : h('h3', null, TIT_STOCK), h('p', { class: 'muted g-pie' }, 'Aún no hay historial de stock de este producto.')); return; }
      const b = bajadaTotal(dias); const pr = n(precio);
      vaciar(caja, mini ? null : h('h3', null, TIT_STOCK), graficaStock(dias, mini),
        h('p', { class: 'g-pie' }, b > 0 ? ['Vendió ', h('b', null, num(b)), b === 1 ? ' unidad' : ' unidades', ' en 8 días'] : 'No vendió en estos 8 días',
          r && r.simulado ? h('span', { class: 'muted' }, ' (demo)') : null),
        b > 0 && pr ? h('p', { class: 'muted g-fact', style: { fontSize: '11.5px', margin: '2px 0 0' } }, `Facturación aprox. ${cop(b * pr)} (a precio proveedor)`) : null,
        dias.some((d) => d.estimado && n(d.bajada) > 0) ? h('p', { class: 'muted', style: { fontSize: '11.5px', margin: '2px 0 0' } }, 'Barras claras: días sin actualizar (estimado)') : null);
    }).catch((e) => {
      vaciar(caja, mini ? null : h('h3', null, TIT_STOCK),
        h('p', { class: 'muted g-pie' }, noExiste(e) ? 'Gráfica de stock: aún no disponible en tu motor.' : (errorTexto(e) || 'No se pudo cargar el stock.')));
    });
    if (mini && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((ents) => { if (ents.some((x) => x.isIntersecting)) { io.disconnect(); cargar(); } }, { rootMargin: '200px' });
      setTimeout(() => io.observe(caja), 0);
    } else cargar();
    return caja;
  }

  // ================= Trabajos largos de Claude en el motor (mercado, métricas de Meta Ads) =================
  // POST devuelve {trabajo_id}; GET /api/ia/trabajo/{id} da {estado, progreso?, mensaje?, resultado?}. Si recargas la página, se retoma.
  const TRABAJO_LISTO = ['listo', 'terminado', 'completado', 'hecho', 'ok', 'exito'];
  const TRABAJO_ERROR = ['error', 'fallo', 'fallido', 'cancelado'];
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
  const TRAB = {}; // clave → { avance, promesa, oyentes }
  const trabajoPendiente = (clave) => { const t = leer('trabajo.' + clave, null); return t && t.id != null ? t : null; };
  async function seguirTrabajo(clave, id, alAvance) {
    const ini = (trabajoPendiente(clave) || {}).inicio || Date.now();
    guardar('trabajo.' + clave, { id, inicio: ini });
    let fallos = 0;
    try {
      for (;;) {
        let r;
        try { r = await api('GET', `/api/ia/trabajo/${encodeURIComponent(id)}`, { timeout: 15000 }); fallos = 0; }
        catch (e) {
          if (e && e.status === 404) throw new ApiError('El motor ya no tiene ese trabajo (¿se reinició?). Vuelve a intentarlo.', 410);
          if (e && e.status && e.status !== 503) throw e;
          if (++fallos > 20) throw new ApiError('Perdí contacto con el motor mientras Claude trabajaba. Vuelve a intentarlo.', 504);
          await pausa(5000); continue; // USB ocupada: sigo esperando
        }
        r = r && typeof r === 'object' ? r : {};
        const est = sinTilde(r.estado || r.status || '');
        alAvance({ ...r, seg: Math.round((Date.now() - ini) / 1000) });
        if (TRABAJO_LISTO.includes(est)) return r;
        if (TRABAJO_ERROR.includes(est)) {
          // el motor manda error: {error: 'falta_login', mensaje: '…'} (objeto), o a veces un texto suelto
          const eo = r.error && typeof r.error === 'object' ? r.error : null;
          const cod = eo ? (eo.error || eo.code || eo.codigo || null) : (typeof r.error === 'string' ? r.error : null);
          const msj = (eo && (eo.mensaje || eo.message)) || r.mensaje || (typeof r.error === 'string' ? r.error : '') || 'Claude no pudo terminar el trabajo.';
          throw new ApiError(String(msj), 502, cod);
        }
        const maxMin = clave === 'tiendas' ? 240 : 25; // v3: el inventario de las ~38 tiendas va en tandas y puede pasar de 1 h
        if (Date.now() - ini > maxMin * 60000) throw new ApiError(`El trabajo lleva más de ${maxMin} minutos. Revisa el motor e intenta otra vez.`, 504);
        await pausa(4000);
      }
    } finally { guardar('trabajo.' + clave, null); }
  }
  async function lanzarTrabajo(clave, ruta, alAvance, body) {
    alAvance({ seg: 0, mensaje: 'Iniciando…' });
    const r = await api('POST', ruta, { timeout: 30000, body });
    const id = r && (r.trabajo_id ?? r.id ?? (r.trabajo && r.trabajo.id));
    if (id == null) return r; // el motor respondió de una vez
    return seguirTrabajo(clave, id, alAvance);
  }
  function correrTrabajo(clave, iniciar) {
    if (TRAB[clave]) return TRAB[clave].promesa;
    const t = TRAB[clave] = { avance: { seg: 0 }, oyentes: new Set() };
    const notificar = (a) => { t.avance = a; t.oyentes.forEach((f) => f(a)); };
    t.promesa = (async () => { try { return await iniciar(notificar); } finally { delete TRAB[clave]; } })();
    return t.promesa;
  }
  function oirTrabajo(clave, f) { const t = TRAB[clave]; if (t) { t.oyentes.add(f); f(t.avance); } }
  function textoAvance(a, base) {
    const seg = n(a.seg) || 0; const m = Math.floor(seg / 60), s = seg % 60;
    let pct = n(a.progreso ?? a.porcentaje);
    if (pct != null && pct > 0 && pct <= 1 && !Number.isInteger(pct)) pct *= 100;
    const det = a.mensaje || a.paso || a.detalle || (a.progreso && typeof a.progreso === 'object' ? a.progreso.mensaje : null);
    return `${base} · ${m ? `${m} min ` : ''}${s} s${pct != null ? ` · ${Math.round(pct)} %` : ''}${det ? ` · ${det}` : ''}`;
  }
  // Botón + línea de progreso enlazados a un trabajo (sobreviven a que la vista se vuelva a pintar).
  function controlTrabajo({ clave, ruta, texto, trabajando, alTerminar, cuerpo }) {
    const prog = h('div', { class: 'ia-progreso', role: 'status' });
    const btn = h('button', { type: 'button', class: 'btn btn-primary' }, texto);
    const enCurso = (a) => { btn.disabled = true; vaciar(prog, h('span', { class: 'spin', 'aria-hidden': 'true' }), textoAvance(a, textoPropio || trabajando)); };
    let textoPropio = null;
    const vincular = (txt) => {
      const t = TRAB[clave]; if (!t) return;
      textoPropio = txt || null;
      btn.disabled = true; oirTrabajo(clave, enCurso);
      t.promesa.then(() => vaciar(prog), (e) => vaciar(prog, avisoIA(textoIA(e)))).finally(() => { btn.disabled = false; });
    };
    const iniciar = (retomar) => {
      correrTrabajo(clave, (av) => (retomar ? seguirTrabajo(clave, retomar.id, av) : lanzarTrabajo(clave, ruta, av, cuerpo ? cuerpo() : undefined)))
        .then((r) => alTerminar(r)).catch(() => { /* el error se muestra en la línea de progreso */ });
      vincular();
    };
    btn.addEventListener('click', () => iniciar(null));
    if (TRAB[clave]) vincular();
    else { const pend = trabajoPendiente(clave); if (pend) iniciar(pend); }
    return { btn, prog, vincular };
  }

  // ---- 18 dic: ficha de un producto con movimiento → otros productos para esa necesidad, máximo 4 proveedores ----
  function idsProveedores(c) {
    const fila = (x, este) => h('li', null, h('b', null, `ID ${x.id}`), ` · ${cop(x.costo)} · stock ${num(x.stock)}`, x.insignia ? [' ', insignia(x.insignia)] : null, este ? ' · este' : null);
    const otros = Array.isArray(c.otros_proveedores) ? c.otros_proveedores : [];
    return h('div', { class: 'ids-prov' }, h('b', null, `${num(c.proveedores)} ${n(c.proveedores) === 1 ? 'proveedor lo tiene' : 'proveedores lo tienen'}`),
      h('ul', null, fila(c, otros.length > 0), otros.map((x) => fila(x))));
  }
  function bloqueViables(p) {
    const clave = 'viables_' + p.id;
    const caja = h('section', { class: 'viables-ficha' });
    const tit = (extra) => h('div', { class: 'inicio-head' }, h('h3', null, 'Productos viables de testeo'), extra || null);
    const boton = (texto) => h('button', { type: 'button', class: 'btn btn-sm', onclick: () => buscar() }, texto);
    const dato = (t, v) => (v ? h('p', { class: 'nec-dato' }, h('b', null, t + ': '), String(v)) : null);
    const pintar = (r) => {
      const cands = Array.isArray(r.candidatos) ? r.candidatos : []; const rech = Array.isArray(r.rechazados) ? r.rechazados : [];
      const antes = Array.isArray(r.anteriores) ? r.anteriores : [];
      vaciar(caja, tit(boton('Buscar otra vez')),
        h('p', { class: 'muted inicio-sub' }, 'Otras soluciones de tu catálogo para la misma necesidad, sin repetir producto, con máximo 4 proveedores y stock de 90 o más. De cada uno ves el más barato, primero los de proveedor premium, verificado o exclusivo. Falta revisar si alguien los pauta: ábrelos y toca ⟳ competidores.'),
        h('div', { class: 'nec-prueba' }, dato('Necesidad', r.necesidad), dato('Quién compra', r.quien_compra), dato('Qué dolor resuelve', r.dolor)),
        cands.length ? h('div', { class: 'grid' }, cands.map((c) => tarjeta({ ...c, volver: p }, { nota: c.por_que_cumple || null, extra: idsProveedores(c) })))
          : h('p', null, h('b', null, 'Productos viables no encontrados.'), ' Ningún producto del catálogo cumplió con máximo 4 proveedores para esta necesidad. Prueba con «Buscar otra vez» o con otro producto.'),
        antes.length ? h('details', { class: 'lista-det' }, h('summary', null, `Ya mostrados antes (${antes.length})`), h('div', { class: 'grid' }, antes.map((c) => tarjeta({ ...c, volver: p }, { nota: c.por_que_cumple || null, extra: idsProveedores(c) })))) : null,
        rech.length ? h('details', { class: 'lista-det' }, h('summary', null, `${num(rech.length)} descartados`), h('ul', null, rech.map((x) => h('li', null, `${x.nombre || x.producto_id}: ${x.motivo}`)))) : null);
    };
    const leerV = () => api('GET', `/api/movimiento/${encodeURIComponent(p.id)}/viables`, { timeout: 90000 });
    async function buscar() {
      const prog = h('div', { class: 'ia-progreso', role: 'status' });
      vaciar(caja, tit(), prog);
      const pend = trabajoPendiente(clave);
      const tarea = correrTrabajo(clave, (av) => (pend ? seguirTrabajo(clave, pend.id, av) : lanzarTrabajo(clave, '/api/ia/viables', av, { producto_id: p.id })));
      oirTrabajo(clave, (a) => vaciar(prog, h('span', { class: 'spin', 'aria-hidden': 'true' }), textoAvance(a, 'Buscando productos viables para esta necesidad (tarda unos 2 minutos la primera vez; puedes cerrar la ficha y seguir)')));
      try { await tarea; pintar(await leerV()); if (!caja.isConnected) aviso(`Listos los viables de «${p.nombre}»: abre su ficha para verlos.`, 'ok'); }
      catch (e) { vaciar(caja, tit(boton('Reintentar')), avisoIA(textoIA(e))); }
    }
    vaciar(caja, tit(), h('div', { class: 'skel g-skel' }));
    if (TRAB[clave] || trabajoPendiente(clave)) buscar();
    else leerV().then((r) => (r && r.hecho ? pintar(r) : buscar())).catch((e) => vaciar(caja, tit(boton('Reintentar')), h('p', { class: 'muted' }, errorTexto(e) || 'No se pudo cargar.')));
    return caja;
  }

  // ================= Vista: Novedades =================
  const Novedades = (() => {
    let tipo = leer('nov.tipo', 'nuevo'); let dias = n(leer('nov.dias', 7)) || 7; let pagina = 0;
    let cont, cargarRes, chips, expl, revCont;
    // ---- v14: marcar a mano "Sí es nuevo" / "No es nuevo" y sección "Por revisar" ----
    const prodDe = (it) => { const p = it && it.producto && typeof it.producto === 'object' ? { ...it.producto } : { ...(it || {}) }; if (p.id == null && it && it.producto_id != null) p.id = it.producto_id; return p; };
    // tipo: 'nuevo' | 'repetido' | 'variante'; conId = la ficha con la que se junta (el "montón")
    async function enviarMarca(id, tipoM, conId) {
      const body = { es_nuevo: tipoM !== 'repetido', tipo: tipoM };
      if (conId != null) body.con_id = conId;
      try { await api('POST', `/api/novedades/${encodeURIComponent(id)}/marca`, { body }); return true; }
      catch (e) { aviso(noExiste(e) ? 'Marcar novedades: aún no disponible en tu motor.' : errorTexto(e) || 'No se pudo guardar la marca.', 'error'); return false; }
    }
    const quitar = (el, luego) => { el.classList.add('saliendo'); setTimeout(() => { el.remove(); if (luego) luego(); }, 250); };
    function ajustarTotal(delta) {
      const b = cont && cont.querySelector('.res-head strong'); if (!b) return;
      const v = (n(String(b.textContent).replace(/\D/g, '')) || 0) + delta; b.textContent = num(Math.max(0, v));
    }
    function confirmado(t) { return h('div', { class: 'marca-ok' }, t === 'variante' ? '✓ Marcado como variante' : '✓ Marcado como nuevo'); }
    // Botones de una tarjeta; donde = 'nuevo' | 'revisar'
    function botonesMarca(it, donde, getEl) {
      const p = prodDe(it);
      if (it.marca_usuario === true || it.es_nuevo_usuario === true) return confirmado(it.marca_tipo);
      const caja = h('div', { class: 'marca-btns' });
      const par = it.parecido && typeof it.parecido === 'object' ? it.parecido : null;
      const accion = async (tipoM, btn) => {
        caja.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        btn.textContent = 'Guardando…';
        const ok = await enviarMarca(p.id, tipoM, par && par.id != null ? par.id : null);
        if (!ok) { vaciar(caja, ...botones()); return; }
        const el = getEl();
        const copias = n(it.copias) ? ` (y sus ${num(it.copias)} copias)` : '';
        if (tipoM === 'repetido') {
          aviso(`Listo: no se mostrará como nuevo${copias}. Lo que se parezca a este montón tampoco.`, 'ok');
          if (donde === 'nuevo') { ajustarTotal(-1); quitar(el); } else quitar(el, revVacio);
        } else if (donde === 'revisar') {
          aviso(tipoM === 'variante' ? `Listo: pasó a «Nuevos en Dropi» como variante${copias}.` : `Listo: pasó a «Nuevos en Dropi»${copias}.`, 'ok');
          quitar(el, revVacio);
          const grid = cont.querySelector('.grid');
          const nuevoIt = { ...it, marca_usuario: true, marca_tipo: tipoM, variante_de: tipoM === 'variante' ? par : it.variante_de };
          if (grid) { const c = tarjetaNovedad(nuevoIt); grid.prepend(c); ajustarTotal(1); c.classList.add('entrando'); }
          else cargar();
        } else vaciar(caja, confirmado(tipoM));
      };
      const botones = () => [
        h('button', { type: 'button', class: 'btn btn-xs btn-no-nuevo', title: 'Es la misma ficha de un producto que ya existía', onclick: (e) => { e.stopPropagation(); accion('repetido', e.currentTarget); } }, 'No es nuevo'),
        donde === 'revisar' && par && par.id != null
          ? h('button', { type: 'button', class: 'btn btn-xs btn-variante', title: 'El mismo producto en otro color, olor, sabor o talla', onclick: (e) => { e.stopPropagation(); accion('variante', e.currentTarget); } }, 'Variante')
          : null,
        h('button', { type: 'button', class: 'btn btn-xs btn-si-nuevo', onclick: (e) => { e.stopPropagation(); accion('nuevo', e.currentTarget); } }, 'Sí es nuevo')].filter(Boolean);
      caja.append(...botones());
      caja.addEventListener('click', (e) => e.stopPropagation());
      return caja;
    }
    function revVacio() {
      const lista = revCont.querySelector('.rev-lista');
      if (lista && !lista.children.length) vaciar(revCont, h('h2', { class: 'rev-tit' }, 'Por revisar (puede ser repetido)'), h('p', { class: 'muted' }, 'Ya revisaste todos. ¡Gracias! El motor aprende de tus marcas.'));
      const cta = revCont.querySelector('.rev-n'); if (cta && lista) cta.textContent = num(lista.children.length);
    }
    function filaRevisar(it) {
      const p = prodDe(it);
      const par = it.parecido && typeof it.parecido === 'object' ? it.parecido : {};
      const pct = (v) => { const x = n(v); return x == null ? null : Math.round(x <= 1 ? x * 100 : x); };
      const pf = pct(par.similitud_foto), pn = pct(par.similitud_nombre);
      const maxPct = Math.max(pf ?? -1, pn ?? -1);
      const fPar = par.primera_vez || par.fecha || par.fecha_alta || par.creado;
      let fila;
      const abrirPar = par.id != null ? () => abrirAnalisis(par.id, { id: par.id, nombre: par.nombre, imagen_url: par.imagen_url }) : null;
      const f = it.fecha_detectado || it.detectado;
      const notaCopias = n(it.copias) ? `${num(it.copias)} copias iguales más (tu marca vale para todas)` : '';
      const card = tarjeta(p, { nota: ['Posible repetido', f ? fmtFechaHora(f) : '', notaCopias].filter(Boolean).join(' · '), extra: botonesMarca(it, 'revisar', () => fila) });
      const provPar = par.proveedor_nombre || (par.proveedor_id != null ? `Proveedor ${par.proveedor_id}` : null);
      // v15: una pareja por fila, con etiquetas; la ficha que ya existía va completa (precio, stock, proveedor)
      fila = h('div', { class: 'rev-fila' },
        h('div', { class: 'rev-lado' }, h('div', { class: 'rev-etq rev-etq-nuevo' }, 'Ficha nueva'), card),
        h('div', { class: 'rev-vs', 'aria-hidden': 'true' }, '≈'),
        h('div', { class: 'rev-lado' }, h('div', { class: 'rev-etq rev-etq-viejo' }, 'Ya existía'),
          h('div', { class: 'rev-par', tabindex: abrirPar ? '0' : null, onclick: abrirPar, onkeydown: abrirPar ? (e) => { if (e.key === 'Enter') abrirPar(); } : null, title: abrirPar ? 'Ver el producto parecido' : null },
            h('div', { class: 'rev-par-foto' }, imagen(par.imagen_url, par.nombre || '')),
            h('div', { class: 'rev-par-n' }, par.nombre ? String(par.nombre) : par.id != null ? `Producto ${par.id}` : 'Sin dato'),
            par.costo != null ? h('div', { class: 'rev-par-precio' }, h('b', null, cop(par.costo)), par.sugerido ? ` · sug. ${cop(par.sugerido)}` : '', par.stock != null ? ` · stock ${num(par.stock)}` : '') : null,
            h('div', { class: 'muted' }, [provPar, par.activo === false ? 'inactivo' : null].filter(Boolean).join(' · ')),
            h('div', { class: 'muted' }, [par.id != null ? `ID ${par.id}` : null, fPar ? `desde ${fmtDia(fPar)}` : null].filter(Boolean).join(' · ')),
            maxPct >= 0 ? h('div', { class: 'rev-pct' }, h('b', null, `${maxPct} %`), ' de parecido',
              h('small', { class: 'muted' }, [pf != null ? ` · foto ${pf} %` : '', pn != null ? ` · nombre ${pn} %` : ''].join(''))) : null)));
      return fila;
    }
    function pintarRevisar(r) {
      if (!revCont) return;
      const lista = tipo === 'nuevo' && r && Array.isArray(r.por_revisar) ? r.por_revisar : null;
      const enRev = tipo === 'nuevo' && r && n(r.en_revision) ? h('p', { class: 'muted nov-enrev' }, `${num(r.en_revision)} productos recién aparecidos aún se están revisando; salen aquí cuando el motor confirme que no son repetidos.`) : null;
      if (!lista || pagina > 0) { vaciar(revCont, ...(enRev && pagina === 0 ? [enRev] : [])); return; }
      if (!lista.length) { vaciar(revCont, ...(enRev ? [enRev] : [])); return; }
      vaciar(revCont, enRev,
        h('h2', { class: 'rev-tit' }, 'Por revisar (puede ser repetido) · ', h('span', { class: 'rev-n' }, num(lista.length))),
        h('p', { class: 'muted nov-expl' }, 'El motor no está seguro: el nombre o la foto se parecen a un producto que ya existía. Compáralos y marca: «No es nuevo» (es la misma ficha: se junta con la que ya existía y lo que se le parezca no vuelve a salir), «Variante» (el mismo producto en otro color, olor o sabor: sale en Nuevos con aviso) o «Sí es nuevo». Tu marca manda.'),
        h('div', { class: 'rev-lista' }, lista.map(filaRevisar)));
    }
    const TIPOS = [['nuevo', 'Nuevos en Dropi'], ['restock', 'Volvieron a tener stock']];
    const EXPLICA = {
      nuevo: 'Productos que de verdad no existían en Dropi: ni la misma foto ni un nombre casi igual en otro proveedor. Las fichas resubidas y el mismo producto con otro proveedor no cuentan.',
      restock: 'Productos que estaban agotados (stock 0) o inactivos y volvieron a tener stock.',
    };
    function marcar() {
      chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.k === tipo)));
      expl.textContent = EXPLICA[tipo];
    }
    function montar(root) {
      chips = h('div', { class: 'chips' }, TIPOS.map(([k, t]) => h('button', { type: 'button', class: 'chip', dataset: { k },
        onclick: () => { tipo = k; guardar('nov.tipo', k); pagina = 0; marcar(); cargar(); } }, t)));
      const selDias = selectDe([['1', 'Último día'], ['3', 'Últimos 3 días'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días']], String(dias),
        { 'aria-label': 'Periodo', onchange: (e) => { dias = Number(e.target.value); guardar('nov.dias', dias); pagina = 0; cargar(); } });
      expl = h('p', { class: 'muted nov-expl' });
      cont = h('div'); revCont = h('section', { class: 'nov-revisar' });
      root.append(
        h('div', { class: 'view-head' },
          h('div', null, h('h2', null, 'Novedades'), h('p', null, 'Productos nuevos de verdad en Dropi y productos que se agotaron y el proveedor les volvió a poner stock. Se revisan solas cada 15 min mientras la USB está conectada. Con los filtros de la mentoría: stock ≥ 90, sin Sex Shop, ≤ 4 proveedores por foto. No se muestran perfumes, joyería, juguetes ni humidificadores (sí lo de bebé o niño que resuelve una necesidad).')),
          h('button', { type: 'button', class: 'btn btn-sm', title: 'Revisa en Dropi solo lo nuevo ahora mismo', onclick: buscarNovedades }, 'Buscar novedades ahora')),
        h('div', { class: 'nov-barra' }, chips, selDias), expl, cont,
        h('details', { class: 'mas-detalle nov-dudosos' }, h('summary', null, 'Dudosos: quizá ya existían en Dropi (revísalos tú)'), revCont));
      marcar();
      cargarRes = crearResultados(cont);
    }
    function tarjetaNovedad(it) {
      const p = it && it.producto && typeof it.producto === 'object' ? { ...it.producto } : { ...(it || {}) };
      if (p.id == null && it.producto_id != null) p.id = it.producto_id;
      const t = it.tipo || tipo;
      const f = it.fecha_detectado || it.detectado;
      const pend = it.pendiente_foto || /pendiente/i.test(String(it.motivo || ''));
      const vde = it.variante_de && typeof it.variante_de === 'object' ? it.variante_de : (it.variante_de != null ? { id: it.variante_de } : null);
      const esVar = !!vde || it.marca_tipo === 'variante';
      const nota = [t === 'restock' ? 'Volvió a tener stock' : esVar ? 'Variante nueva' : 'Nuevo en Dropi', f ? fmtFechaHora(f) : '',
        it.motivo && !pend && !esVar ? String(it.motivo) : '', pend ? 'pendiente de confirmar por foto' : '',
        n(it.copias) ? `+${num(it.copias)} copias iguales` : '']
        .filter(Boolean).join(' · ');
      const avisoVar = esVar ? h('div', { class: 'aviso-variante' }, '⚠ Variante de ', h('b', null, vde && vde.nombre ? String(vde.nombre) : vde && vde.id != null ? `producto ${vde.id}` : 'un producto que ya existía'),
        vde && vde.id != null ? h('span', { class: 'muted' }, ` · ID ${vde.id}`) : null) : null;
      let card;
      const btns = t === 'restock' ? bloqueStock(p.id, true, p.costo) : botonesMarca(it, 'nuevo', () => card);
      card = tarjeta(p, { nota, extra: avisoVar ? h('div', null, avisoVar, btns) : btns });
      return card;
    }
    function cargar() {
      if (!cont) return;
      return cargarRes({
        titulo: tipo === 'nuevo' ? 'productos nuevos en Dropi' : 'productos que volvieron a tener stock', pagina,
        consulta: async (signal) => {
          try { const r = await api('GET', '/api/novedades', { query: { tipo, dias, pagina, por: POR_PAGINA }, signal, timeout: 180000 }); pintarRevisar(r); return r; }
          catch (e) { if (revCont) vaciar(revCont); if (noExiste(e)) throw new ApiError('Aún no disponible: tu motor todavía no tiene esta sección de novedades.', 404); throw e; }
        },
        sinSubir: true, ir: (i) => { pagina = i; Promise.resolve(cargar()).then(() => irASeccion('#inicio-novedades')); },
        tarjetaDe: tarjetaNovedad,
        vacioEl: vacio(tipo === 'nuevo' ? 'No hay productos nuevos en este periodo' : 'Ningún producto volvió a tener stock en este periodo', 'Prueba con un periodo más largo o toca «Buscar novedades ahora».'),
      });
    }
    return { montar, cargar };
  })();

  // ================= Vista: Testeados (campañas de Meta Ads) =================
  const Testeados = (() => {
    let cont, ctrl, ctl;
    const val = (it, ...ks) => { for (const k of ks) { const v = k.split('.').reduce((o, x) => (o == null ? o : o[x]), it); if (v != null && v !== '') return v; } return null; };
    async function respaldo(signal) { // motor sin la ruta: lo marcado con TESTEO en este navegador / elegidos
      const el = (await cargarElegidos()).filter((e) => e.estado === 'testeo').sort((a, b) => b.dia.localeCompare(a.dia));
      if (signal && signal.aborted) return { items: [] };
      const items = await Promise.all(el.map(async (e) => {
        const p = e.producto && typeof e.producto === 'object' ? e.producto : await obtenerProducto(e.producto_id).catch(() => ({ id: e.producto_id }));
        return { producto: { ...p, id: p.id ?? e.producto_id }, producto_id: p.id ?? e.producto_id, primera_fecha: e.dia };
      }));
      return { total: items.length, items, respaldo: true };
    }
    function fila(it) {
      const pr = it.producto && typeof it.producto === 'object' ? it.producto : null;
      const pid = it.producto_id ?? (pr && pr.id) ?? (it.testeo ? it.id : null);
      const datos = { ...(pid != null ? analisisLocal(pid) || {} : {}), ...datosAnalisis(it.analisis || (pr && pr.analisis)) };
      const camps = (Array.isArray(it.campanas) ? it.campanas : Array.isArray(it['campañas']) ? it['campañas'] : [])
        .map((c) => (typeof c === 'string' ? c : c && (c.name || c.nombre))).filter(Boolean).map(String);
      const nombre = pid == null ? (camps[0] || val(it, 'nombre', 'clave_producto') || 'Campaña sin nombre') : (val(it, 'producto.nombre', 'nombre') || `Producto ${pid}`);
      const costo = n(val(it, 'precio_proveedor', 'costo', 'producto.costo'));
      const pv = n(val(it, 'precio_venta', 'precio_venta_real')) ?? n(datos.precio_venta_real) ?? n((datos.calc || {}).pv);
      const vendio = n(val(it, 'vendio', 'compras')); const pagos = n(val(it, 'pagos_iniciados')); const gasto = n(val(it, 'gasto'));
      const f1 = val(it, 'primera_fecha', 'testeo.dia'); const f2 = val(it, 'ultima_fecha');
      const p = { ...(pr || {}), id: pid, nombre, imagen_url: val(it, 'imagen_url', 'foto', 'producto.imagen_url'), costo };
      const abrir = pid != null ? () => abrirAnalisis(pid, p) : null;
      const cifra = (v, fmt = num) => (v == null ? '—' : fmt(v));
      return h('tr', { class: pid == null ? 'sin-enlazar' : null, tabindex: abrir ? '0' : null, onclick: abrir, onkeydown: abrir ? (e) => { if (e.key === 'Enter') abrir(); } : null },
        h('td', { class: 'l-foto' }, imagen(p.imagen_url, '')),
        h('td', { class: 'l-nombre' }, h('div', { class: 'n', title: nombre }, nombre),
          h('div', { class: 'muted' }, pid != null ? `ID ${pid}` : 'Sin enlazar a un producto de Dropi'),
          camps.length && pid != null ? h('div', { class: 'muted camps', title: camps.join('\n') }, `Campañas: ${camps.slice(0, 2).join(' · ')}${camps.length > 2 ? ` y ${camps.length - 2} más` : ''}`) : null,
          camps.length > 1 && pid == null ? h('div', { class: 'muted camps', title: camps.join('\n') }, `${camps.length} campañas`) : null),
        h('td', { class: 'num', 'data-t': 'Precio proveedor' }, cifra(costo, cop)),
        h('td', { class: 'num', 'data-t': 'Precio venta' }, cifra(pv, cop)),
        h('td', { class: 'num fuerte', 'data-t': 'Vendió' }, cifra(vendio)),
        h('td', { class: 'num', 'data-t': 'Pagos iniciados' }, cifra(pagos)),
        h('td', { class: 'num', 'data-t': 'Gasto' }, cifra(gasto, cop)),
        h('td', { class: 'l-fecha', 'data-t': 'Fechas' }, f1 ? fmtDia(f1) : '—', f2 && String(f2).slice(0, 10) !== String(f1 || '').slice(0, 10) ? ` – ${fmtDia(f2)}` : ''),
        h('td', { class: 'l-acc' }, pid != null ? botonAnalisis(p) : null));
    }
    function montar(root) {
      cont = h('div');
      ctl = controlTrabajo({
        clave: 'metricas', ruta: '/api/ia/metricas', texto: 'Actualizar métricas de Meta Ads',
        trabajando: 'Claude está leyendo tus campañas en Meta Ads (solo lectura)',
        alTerminar: () => { aviso('Métricas de Meta Ads actualizadas.', 'ok'); guardar('metricasUltimo', new Date().toISOString()); if (S.tab === 'testeados') cargar(); else if (S.vistas.testeados) S.vistas.testeados.sucia = true; },
      });
      root.append(h('div', { class: 'view-head' },
        h('div', null, h('h1', null, 'Testeados'),
          h('p', null, 'Los productos que de verdad testeaste, con lo que dicen tus campañas de Meta Ads: «Vendió» son las compras y «Pagos iniciados» los pagos que empezaron.')),
        ctl.btn), ctl.prog, cont);
    }
    async function cargar() {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController(); const mi = ctrl;
      vaciar(cont, h('div', { class: 'skel', style: { height: '240px', borderRadius: '12px' } }));
      let r;
      try { r = await api('GET', '/api/testeados', { signal: mi.signal }); }
      catch (e) {
        if (esAbort(e)) return;
        if (noExiste(e)) { try { r = await respaldo(mi.signal); } catch (e2) { if (!esAbort(e2)) vaciar(cont, vacio('No se pudo cargar la lista', errorTexto(e2))); return; } }
        else { vaciar(cont, vacio('No se pudo cargar la lista', errorTexto(e), h('button', { type: 'button', class: 'btn', onclick: cargar }, 'Reintentar'))); return; }
      }
      if (mi.signal.aborted) return;
      const items = itemsDe(r);
      const total = n(r && r.total) ?? items.length;
      const suma = (k1, k2) => items.reduce((a, it) => a + (n(it[k1] ?? it[k2]) || 0), 0);
      const act = (r && r.actualizado) || leer('metricasUltimo', null);
      vaciar(cont,
        h('div', { class: 'res-head' },
          h('div', null, h('strong', null, num(total)), ' productos testeados',
            items.length ? [' · gasto total ', h('b', null, cop(suma('gasto'))), ' · vendió ', h('b', null, num(suma('vendio', 'compras')))] : null),
          r && r.respaldo ? h('span', { class: 'muted', style: { fontSize: '12.5px' } }, 'Métricas de Meta Ads aún no disponibles en tu motor: ves lo que marcaste con TESTEO.')
            : act ? h('span', { class: 'muted', style: { fontSize: '12.5px' } }, `Métricas actualizadas: ${fmtFechaHora(act)}`) : null),
        items.length
          ? h('div', { class: 'lista-hojas lista-testeados' }, h('table', null,
            h('thead', null, h('tr', null, ['', 'Producto', 'Precio proveedor', 'Precio venta', 'Vendió', 'Pagos iniciados', 'Gasto', 'Fechas', ''].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', null, items.map(fila))))
          : vacio('Aún no hay productos testeados', 'Toca «Actualizar métricas de Meta Ads» para traer tus campañas con gasto.'));
    }
    return { montar, cargar };
  })();

  // ================= Vista: Inicio =================
  // "Buscar novedades": baja solo lo nuevo de Dropi; al terminar, Inicio muestra los nuevos que cumplen los criterios.
  async function buscarNovedades() {
    try {
      await api('POST', '/api/sync/novedades');
      S.esperaNovedades = true;
      aviso('Buscando productos nuevos en Dropi… Cuando termine te los muestro en Novedades.');
      setTimeout(sondear, 600);
    } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
  }
  const TXT_ACTUALIZAR = 'Se actualiza solo: catálogo completo 1 vez al día y novedades cada 15 min mientras la USB esté conectada. Este botón fuerza una actualización completa ahora (≈40 min).';
  async function actualizarCatalogo() {
    if (S.syncCorriendo && S.estado && S.estado.sync && S.estado.sync.tipo === 'completa') { aviso('Ya se está actualizando: mira el avance en la barra de arriba.'); return; }
    try {
      const r = await api('POST', '/api/sync/completa');
      aviso(r && (r.ya_corriendo || r.corriendo) ? 'Ya se estaba actualizando: mira el avance en la barra de arriba.' : 'Empezó la actualización completa del catálogo (≈40 min). Puedes seguir usando la bitácora.', 'ok');
      setTimeout(sondear, 600);
    } catch (e) { const m = noExiste(e) ? 'Aún no disponible: tu motor todavía no tiene este botón.' : errorTexto(e); if (m) aviso(m, 'error'); }
  }
  const Inicio = (() => {
    let panel, bMerc, bMov, bAn, bNov, ctrl; let nT = 0;
    const TXT_MERCADO = 'Un agente de Claude revisa la biblioteca de anuncios, valida necesidades (anuncios con 8+ días) y busca en tu catálogo productos similares que nadie pauta. Se revisa cada hora entre 7 a. m. y 9 p. m. con la app de Claude abierta; cada día a las 8 a. m. se hace solo.';
    const ESTADO_PED = { pendiente: 'Pendiente', en_proceso: 'En proceso', listo: 'Listo', error: 'Error' };
    function montar(root) {
      panel = h('div');
      bMerc = h('section', { class: 'inicio-bloque mercado-ia' });
      bMov = h('section', { class: 'inicio-bloque', id: 'inicio-movimiento' }); bAn = h('section', { class: 'inicio-bloque' });
      bNov = h('section', { class: 'inicio-bloque', id: 'inicio-novedades' });
      const ir = (t, sel) => h('button', { type: 'button', class: 'chip', onclick: () => irASeccion(sel) }, t);
      root.append(panel, h('div', { class: 'chips inicio-indice' }, ir('Movimiento de stock', '#inicio-movimiento'), ir('Novedades', '#inicio-novedades')), bMov, bNov, bMerc, bAn);
      Novedades.montar(bNov);
    }
    // Motor sin /api/inicio: arma lo mismo con /api/buscar (y /api/destacados si existe).
    async function respaldo(signal) {
      const base = { stock_min: 90, excluir: 'Sex Shop', prov_max: 4, por: 12, pagina: 0, orden: 'mov' };
      let items = itemsDe(await api('GET', '/api/buscar', { query: { ...base, solo: 'sostenido' }, signal }));
      const listo = items.length > 0;
      if (!listo) items = itemsDe(await api('GET', '/api/buscar', { query: { ...base, solo: 'movimiento' }, signal }));
      const vistos = new Set(); // un producto por grupo de foto (aprox.: por nombre)
      items = items.filter((p) => { const k = p.grupo ?? String(p.nombre || '').toLowerCase().slice(0, 24); if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, 5);
      let an = []; let dia = null;
      try { const rd = await api('GET', '/api/destacados', { query: { fuente: 'anuncios' }, signal }); an = itemsDe(rd); dia = rd && rd.dia; } catch { /* aún no existe */ }
      return { ultima_completa: S.estado && S.estado.ultima_completa, dias_historial: null, respaldo: true,
        movimiento: { listo, dias_faltan: null, items: items.map((p) => ({ ...p, preliminar: !listo })) }, anuncios: { items: an, dia } };
    }
    async function cargar() {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController(); const mi = ctrl;
      pintarPanel(null);
      const esq = () => h('div', { class: 'grid grid-5' }, Array.from({ length: 5 }, () => h('div', { class: 'skel skel-card' })));
      if (!mRes) montarMov();
      if (Date.now() - mT > 600000) cargarMov(); // al cerrar una ficha la lista se queda donde estaba
      vaciar(bAn, h('h2', null, 'Viables por biblioteca de anuncios'), esq());
      pintarMercado(mi.signal);
      if (Date.now() - nT > 300000) { nT = Date.now(); Novedades.cargar(); }
      let d;
      try { d = await api('GET', '/api/inicio', { signal: mi.signal }); }
      catch (e) {
        if (esAbort(e)) return;
        if (noExiste(e)) { try { d = await respaldo(mi.signal); } catch (e2) { if (!esAbort(e2)) vaciar(bAn, vacio('No se pudo cargar el inicio', errorTexto(e2))); return; } }
        else { vaciar(bAn, vacio('No se pudo cargar el inicio', errorTexto(e), h('button', { type: 'button', class: 'btn', onclick: cargar }, 'Reintentar'))); return; }
      }
      if (mi.signal.aborted) return;
      d = d && typeof d === 'object' ? d : {};
      pintarPanel(d);
      pintarAn(d.anuncios || {});
    }
    function pintarPanel(d) {
      const est = S.estado || {};
      const ult = (d && d.ultima_completa) || est.ultima_completa;
      const dh = d ? n(d.dias_historial) : null;
      vaciar(panel, h('div', { class: 'usb-panel ok' },
        h('div', { class: 'usb-panel-icono' }, h('span', { class: 'dot' })),
        h('div', null,
          h('h1', null, 'USB conectada · lista para trabajar'),
          h('p', null, 'Última actualización: ', h('b', null, ult ? fmtFechaHora(ult) : 'todavía no hay un barrido completo'),
            ult && diaBogota(parseFecha(ult) || new Date(0)) !== diaBogota() ? h('span', { class: 'viejo' }, ' (no es de hoy)') : null),
          dh != null ? h('p', null, dh >= 5 ? `Historial de stock: ${num(dh)} días (completo)` : `Historial de stock: día ${num(Math.max(0, dh))} de 5`,
            h('span', { class: 'hist-barra', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => h('i', { class: i < dh ? 'on' : null })))) : null,
          S.syncCorriendo ? h('p', { class: 'muted' }, 'Se está actualizando el catálogo (barra de arriba). Mientras tanto ves la data anterior.') : null,
          h('p', { class: 'muted act-txt' }, TXT_ACTUALIZAR, ' ', h('button', { type: 'button', class: 'btn btn-xs', disabled: S.syncCorriendo, onclick: actualizarCatalogo }, 'Actualizar catálogo')))));
    }
    // ---- Análisis de mercado con 1 clic: el motor corre Claude Code (solo lectura en Meta Ads y Dropi) ----
    let vistos = []; // IDs ya analizados o destacados: van en el prompt del plan B
    let ultimoEl = null; let diaAnuncios = null;
    function pintarUltimo() {
      if (!ultimoEl) return;
      const loc = leer('mercadoUltimo', null);
      const f = loc || diaAnuncios;
      ultimoEl.textContent = f ? `Último análisis de mercado: ${loc ? fmtFechaHora(loc) : fmtDia(diaAnuncios)}` : 'Aún no has hecho un análisis de mercado.';
    }
    async function cargarVistos(signal) {
      const ids = new Set();
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LS + 'analisis.')) ids.add(Number(k.slice((LS + 'analisis.').length))); } } catch { /* sin acceso */ }
      try { itemsDe(await api('GET', '/api/analizados', { query: { pagina: 0, por: 500 }, signal })).forEach((it) => ids.add(Number(it.id ?? it.producto_id ?? (it.producto && it.producto.id)))); } catch { /* ruta aún no existe */ }
      try { itemsDe(await api('GET', '/api/destacados', { query: { fuente: 'anuncios' }, signal })).forEach((it) => ids.add(Number(it.producto_id ?? it.id))); } catch { /* ruta aún no existe */ }
      vistos = [...ids].filter(Boolean);
    }
    function pintarMercado(signal) {
      ultimoEl = h('div', { class: 'ped-estado' });
      const ctl = controlTrabajo({
        clave: 'mercado', ruta: '/api/ia/mercado', texto: 'Análisis de mercado · biblioteca de anuncios',
        trabajando: 'Claude está revisando la biblioteca de anuncios y tu catálogo (tarda de 5 a 15 min; puedes seguir usando la bitácora)',
        alTerminar: () => {
          guardar('mercadoUltimo', new Date().toISOString());
          aviso('Listo el análisis de mercado: abajo quedaron las necesidades validadas con sus productos.', 'ok');
          if (S.tab === 'inicio') cargar(); else if (S.vistas.inicio) S.vistas.inicio.sucia = true;
        },
      });
      ctl.btn.classList.add('btn-mercado');
      const pegarCaja = h('div', { class: 'pegar-mercado' });
      const planB = h('details', { class: 'plan-b' }, h('summary', null, 'Más detalle · plan B (hacerlo a mano en claude.ai)'),
        h('p', { class: 'muted' }, 'Si el análisis automático falla: abre Claude con el prompt de la metodología, copia toda su respuesta y pégala aquí.'),
        h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => abrirClaude(promptAnuncios(vistos)) }, 'Abrir claude.ai con el prompt')),
        pegarCaja);
      planB.addEventListener('toggle', () => { if (planB.open && !pegarCaja.firstChild) montarPegar(pegarCaja); });
      vaciar(bMerc, h('div', { class: 'mercado-caja' },
        h('div', { class: 'mercado-btns' }, ctl.btn),
        h('div', null,
          h('p', { class: 'muted' }, 'Un clic: Claude revisa la biblioteca de anuncios de Colombia. Cada anuncio activo con 8+ días prueba una necesidad: te dice quién compra, qué dolor resuelve y por qué se vende, y debajo pone productos de tu catálogo que cumplen esa misma necesidad y que nadie pauta (stock ≥ 90, ≤ 4 proveedores por foto).'),
          ultimoEl)),
        ctl.prog, planB);
      pintarUltimo();
      cargarVistos(signal);
    }
    function montarPegar(caja) {
      const ta = h('textarea', { class: 'input', rows: '5', placeholder: 'Pega aquí toda la respuesta de Claude (con su bloque ```json).' });
      const res = h('div');
      const revisar = h('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Revisar');
      revisar.addEventListener('click', async () => {
        const obj = extraerJSON(ta.value);
        const lista = Array.isArray(obj) ? obj : obj && (obj.mercado || obj.items);
        if (!Array.isArray(lista) || !lista.length) { vaciar(res, h('div', { class: 'aviso-suave' }, 'No encontré el JSON con la lista "mercado". Copia toda la respuesta de Claude, incluido el bloque ```json.')); return; }
        vaciar(res, h('p', { class: 'muted' }, 'Revisando contra tu catálogo…'));
        const filas = await Promise.all(lista.filter((x) => x && typeof x === 'object').slice(0, 10).map(async (x) => {
          const id = Number(String(x.producto_id ?? x.id ?? '').replace(/[^\d]/g, ''));
          let p = null; let err = null;
          if (!id) err = 'Sin ID de Dropi';
          else { try { p = await obtenerProducto(id); } catch (e) { err = noExiste(e) ? 'No está en tu catálogo' : (errorTexto(e) || 'No se pudo consultar'); } }
          const motivos = [];
          if (p) {
            if (n(p.stock) != null && n(p.stock) < 90) motivos.push(`stock ${num(p.stock)} (< 90)`);
            if (n(p.proveedores_foto) != null && n(p.proveedores_foto) > 4) motivos.push(`${num(p.proveedores_foto)} proveedores por foto (> 4)`);
            if (esSexShop(p)) motivos.push('categoría Sex Shop');
          }
          return { x, id, p, err, motivos };
        }));
        const marcar = new Map();
        vaciar(res,
          h('div', { class: 'lista-hojas' }, h('table', null, h('tbody', null, filas.map((f) => {
            const cb = h('input', { type: 'checkbox', checked: !!f.p && !f.motivos.length, disabled: !f.p, 'aria-label': 'Guardar este producto' });
            marcar.set(f, cb);
            return h('tr', { class: f.p ? (f.motivos.length ? 'fila-mala' : '') : 'fila-mala' },
              h('td', { class: 'l-foto' }, cb),
              h('td', { class: 'l-foto' }, f.p ? imagen(f.p.imagen_url, '') : null),
              h('td', { class: 'l-nombre' }, h('div', { class: 'n' }, (f.p && f.p.nombre) || String(f.x.nombre || 'Producto')), h('div', { class: 'muted' }, f.id ? `ID ${f.id}` : 'Sin ID'),
                f.x.necesidad ? h('div', { class: 'muted' }, 'Necesidad: ', String(f.x.necesidad)) : null),
              h('td', null, f.err ? h('span', { class: 'malo' }, f.err) : f.motivos.length ? h('span', { class: 'malo' }, 'Ojo: ', f.motivos.join(' · ')) : h('span', { class: 'bueno' }, 'Cumple los filtros')));
          })))),
          h('div', { class: 'acciones', style: { marginTop: '10px' } }, (() => {
            const g = h('button', { type: 'button', class: 'btn btn-primary' }, 'Guardar');
            g.addEventListener('click', async () => {
              const elegidos = filas.filter((f) => f.p && marcar.get(f).checked);
              if (!elegidos.length) { aviso('Marca al menos un producto.', 'error'); return; }
              g.disabled = true; g.textContent = 'Guardando…';
              let donde = 'motor';
              try {
                for (const f of elegidos) {
                  const d = datosDeMercado(f.x);
                  const previo = { ...(analisisLocal(f.id) || {}), ...d };
                  const sc = puntuarHoja(previo, defaultsHoja(f.p, previo));
                  if ((await guardarAnalisis(f.id, { ...d, puntuacion: sc.puntuacion, decision: sc.decision })) === 'local') donde = 'local';
                }
                try {
                  await api('PUT', '/api/destacados', { body: { dia: diaBogota(), fuente: 'anuncios', items: elegidos.map((f, i) => ({ producto_id: f.id, orden: i + 1, nota: String(f.x.necesidad || '') })) } });
                } catch (e) { if (!noExiste(e)) throw e; donde = 'local'; }
                guardar('mercadoUltimo', new Date().toISOString());
                aviso(donde === 'motor' ? `Guardé ${elegidos.length} productos del análisis de mercado.` : 'Guardé los análisis en este navegador; tu motor aún no guarda los destacados.', donde === 'motor' ? 'ok' : undefined);
                ta.value = ''; vaciar(res); caja.hidden = true;
                if (S.vistas.analizados) S.vistas.analizados.sucia = true;
                cargar();
              } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
              finally { g.disabled = false; g.textContent = 'Guardar'; }
            });
            return g;
          })(), h('span', { class: 'muted', style: { fontSize: '12.5px' } }, 'Los marcados en rojo no cumplen algún filtro: puedes guardarlos igual si quieres.')));
      });
      caja.append(h('h3', null, 'Pegar resultado del análisis de mercado'), ta, h('div', { style: { marginTop: '8px' } }, revisar), res);
    }
    // ---- 18 dic: TODO lo que tiene movimiento de stock (no 5), con filtros y análisis de mercado sobre esa lista ----
    const MOV_DEF = { dias_min: 5, unid_min: '', costo_min: '', costo_max: '', stock_min: '', cat: '', orden: 'unidades', sin_categorias: '' };
    let mf = { ...MOV_DEF, ...leer('mov.filtros2', {}) };
    let mPag = 0; let mRes = null; let mAnalisis = null; let mInfo = null; let mT = 0;
    const cambiarMov = debounce(() => { guardar('mov.filtros2', mf); mPag = 0; cargarMov(); }, 350);
    function montarMov() {
      const inp = (k, props = {}) => h('input', { class: 'input', type: 'number', min: '0', inputmode: 'numeric', value: mf[k], oninput: (e) => { mf[k] = e.target.value === '' ? '' : Number(e.target.value); cambiarMov(); }, ...props });
      const cat = selectCategorias(mf.cat);
      cat.addEventListener('change', () => { mf.cat = cat.value; cat.dataset.valor = cat.value; cambiarMov(); });
      const ctl = controlTrabajo({
        clave: 'movimiento', ruta: '/api/ia/movimiento', texto: 'Análisis de mercado con estos productos', cuerpo: () => ({ filtros: { ...mf } }),
        trabajando: 'Claude usa esta lista como mercado y busca OTROS productos de tu catálogo (tarda varios minutos; puedes seguir usando la bitácora)',
        alTerminar: () => { aviso('Listo: abre «Productos encontrados con este mercado», arriba de la lista.', 'ok'); if (S.vistas.analizados) S.vistas.analizados.sucia = true; mPag = 0; cargarMov(); },
      });
      ctl.btn.className = 'btn btn-sm';
      const caja = h('div'); mAnalisis = h('div'); mInfo = h('p', { class: 'muted inicio-sub', id: 'inicio-mov-lista' });
      vaciar(bMov,
        h('div', { class: 'inicio-head' }, h('h2', null, 'Productos con movimiento de stock'), ctl.btn),
        ctl.prog,
        h('p', { class: 'muted inicio-sub' }, 'Todo lo que se está vendiendo 5 días seguidos o más, sin importar cuántos proveedores tenga. Es tu análisis de mercado: abre la ficha del que te interese y ahí te salen los productos viables de testeo (máximo 4 proveedores) para esa misma necesidad.'),
        h('div', { class: 'mov-filtros' },
          campo('Días seguidos ≥', inp('dias_min', { min: '1', max: '30' })),
          campo('Unidades vendidas ≥', inp('unid_min', { placeholder: '0' })), campo('Costo desde', inp('costo_min', { placeholder: '$' })),
          campo('Costo hasta', inp('costo_max', { placeholder: '$' })), campo('Stock mínimo', inp('stock_min', { placeholder: 'Todos' })),
          campo('Categoría', cat),
          campo('Ordenar por', selectDe([['unidades', 'Más unidades vendidas'], ['dias', 'Más días seguidos'], ['costo_asc', 'Menor costo'], ['costo_desc', 'Mayor costo']], mf.orden, { onchange: (e) => { mf.orden = e.target.value; cambiarMov(); } })),
          h('span', { class: 'muted' }, 'Sin perfumes, joyería, relojes, collares, pulseras ni juguetes'),
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => { mf = { ...MOV_DEF }; guardar('mov.filtros2', mf); mPag = 0; montarMov(); cargarMov(); } }, 'Restablecer')),
        mAnalisis, mInfo, caja);
      mRes = crearResultados(caja);
    }
    function tarjetaMov(p) {
      const d = n(p.dias_seguidos) || 0;
      return tarjeta(p, { nota: `${num(d)} ${d === 1 ? 'día seguido' : 'días seguidos'} vendiendo · ${num(p.unidades)} unidades`, extra: bloqueStock(p.id, true, p.costo) });
    }
    function cargarMov() {
      if (!mRes) return;
      return mRes({
        titulo: 'productos con movimiento de stock', pagina: mPag, tarjetaDe: tarjetaMov,
        consulta: async (signal) => {
          const q = { ...mf, dias_min: mf.dias_min === '' ? 1 : mf.dias_min };
          const r = await api('GET', '/api/movimiento', { query: { ...q, pagina: mPag, por: POR_PAGINA }, signal, timeout: 60000 });
          mInfo.textContent = [n(r.ocultos_exagerados) ? `No se muestran ${num(r.ocultos_exagerados)} con un día de bajada exagerada frente a los demás (los mueve el proveedor)` : '',
            n(r.dias_historial) != null ? `historial: ${num(r.dias_historial)} días completos` : ''].filter(Boolean).join(' · ');
          mT = Date.now();
          if (mPag === 0) pintarMovAnalisis(r.analisis);
          return r;
        },
        sinSubir: true, ir: (i) => { mPag = i; Promise.resolve(cargarMov()).then(() => irASeccion('#inicio-mov-lista')); },
        vacioEl: vacio('Ningún producto cumple esos filtros', 'Baja los días seguidos o quita algún filtro.'),
      });
    }
    function pintarMovAnalisis(a) {
      const necs = a && Array.isArray(a.necesidades) ? a.necesidades : [];
      if (!a) { vaciar(mAnalisis); return; }
      const dato = (t, v) => (v ? h('p', { class: 'nec-dato' }, h('b', null, t + ': '), String(v)) : null);
      const rech = Array.isArray(a.rechazados) ? a.rechazados : [];
      vaciar(mAnalisis, h('details', { class: 'mov-analisis' },
        h('summary', null, `Productos encontrados con este mercado · ${fmtFechaHora(a.hecho)}`),
        h('p', { class: 'muted inicio-sub' }, `Claude leyó ${num(a.leidos)} productos con movimiento.`, n(a.leidos) < n(a.total_lista) ? ` (de ${num(a.total_lista)}; usa los filtros para acotar)` : '', ' Los de abajo cumplen la misma necesidad, tienen máximo 4 proveedores y stock de 90 o más.'),
        a.pauta_error ? h('div', { class: 'aviso-suave' }, 'No se pudo revisar si alguien los pauta: revísalo con ⟳ competidores en cada producto.') : null,
        necs.length ? necs.map((nc, i) => {
          const ev = Array.isArray(nc.evidencia) ? nc.evidencia : []; const cands = Array.isArray(nc.candidatos) ? nc.candidatos : [];
          return h('div', { class: 'necesidad' },
            h('h3', null, `${i + 1}. ${nc.necesidad || 'Necesidad'}`),
            h('div', { class: 'nec-prueba' }, dato('Quién compra', nc.quien_compra), dato('Qué dolor resuelve', nc.dolor), dato('Por qué se vende', nc.por_que_se_vende),
              ev.length ? h('p', { class: 'nec-dato muted' }, 'Prueba: ', ev.map((e, j) => [j ? ' · ' : '', h('a', { href: '#', onclick: (x) => { x.preventDefault(); abrirAnalisis(e.id, e); } }, String(e.nombre || e.id)), ` (${num(e.unidades)} u. en ${num(e.dias_seguidos)} días)`])) : null),
            cands.length ? h('div', { class: 'grid grid-5' }, cands.map((it, j) => tarjetaInicio({ ...it, ya_elegido: true, nota: [it.por_que_cumple ? `Por qué cumple: ${it.por_que_cumple}` : '', it.pauta_revisada ? 'No encontramos tiendas pautándolo a landing.' : 'Falta revisar si alguien lo pauta.'].filter(Boolean).join(' · ') }, j + 1, false)))
              : h('p', { class: 'muted' }, 'Ningún producto del catálogo pasó los filtros para esta necesidad.'));
        }) : h('p', { class: 'muted' }, 'No salió ninguna necesidad clara con esos filtros.'),
        rech.length ? h('details', { class: 'lista-det' }, h('summary', null, `${num(rech.length)} descartados`), h('ul', null, rech.map((x) => h('li', null, `${x.nombre || x.producto_id}: ${x.motivo}`)))) : null));
    }
    function pintarAn(a) {
      const items = itemsDe(a).slice(0, 5);
      diaAnuncios = a.dia || null; pintarUltimo();
      const necs = Array.isArray(a.necesidades) ? a.necesidades.filter((x) => x && typeof x === 'object') : [];
      if (necs.length) { // análisis de mercado por necesidad: el anuncio es la prueba; abajo, productos que cumplen esa necesidad
        vaciar(bAn,
          h('div', { class: 'inicio-head' }, h('h2', null, 'Necesidades validadas por la biblioteca de anuncios')),
          h('p', { class: 'muted inicio-sub' }, `Análisis de mercado del ${fmtDia(a.dia)}. Cada anuncio activo con 8+ días prueba una necesidad; debajo, productos de tu catálogo que cumplen esa misma necesidad y que nadie pauta.`),
          necs.map((nc, i) => {
            const cands = Array.isArray(nc.candidatos) ? nc.candidatos : [];
            const dato = (t, v) => (v ? h('p', { class: 'nec-dato' }, h('b', null, t + ': '), String(v)) : null);
            return h('div', { class: 'necesidad' },
              h('h3', null, `${i + 1}. ${nc.necesidad || 'Necesidad'}`),
              h('div', { class: 'nec-prueba' },
                dato('Quién compra', nc.quien_compra), dato('Qué dolor resuelve', nc.dolor), dato('Por qué se vende', nc.por_que_se_vende),
                h('p', { class: 'nec-dato muted' }, 'Prueba: ', nc.producto_anuncio ? `${nc.producto_anuncio} · ` : '', nc.anunciante ? `${nc.anunciante}` : 'anuncio',
                  nc.anuncio_desde ? `, activo desde ${fmtDia(nc.anuncio_desde)}` : '', ' · ',
                  urlSegura(nc.anuncio_url) ? h('a', { href: urlSegura(nc.anuncio_url), target: '_blank', rel: 'noopener' }, 'ver anuncio') : 'sin enlace')),
              cands.length ? h('div', { class: 'grid grid-5' }, cands.map((it, j) => tarjetaInicio({ ...it, ya_elegido: true, nota: it.por_que_cumple ? `Por qué cumple: ${it.por_que_cumple}` : it.nota }, j + 1, false)))
                : h('p', { class: 'muted' }, 'Ningún producto del catálogo pasó los filtros para esta necesidad.'));
          }));
        return;
      }
      vaciar(bAn,
        h('div', { class: 'inicio-head' }, h('h2', null, 'Viables por biblioteca de anuncios')),
        h('p', { class: 'muted inicio-sub' }, a.dia ? `Análisis de anuncios del ${fmtDia(a.dia)}.` : 'Productos del catálogo parecidos a los que ya se venden (anuncios con 8+ días) y que nadie pauta. Salen del análisis de mercado que pegas arriba.'),
        items.length ? h('div', { class: 'grid grid-5' }, items.map((it, i) => tarjetaInicio({ ...it, ya_elegido: true }, i + 1, false)))
          : vacio('Aún no hay análisis de anuncios hoy', 'Toca «Análisis de mercado · biblioteca de anuncios» arriba y luego «Pegar resultado»: los 5 que guardes quedan aquí.'));
    }
    function tarjetaInicio(it, idx, preliminar, conStock) {
      const p = it && it.producto && typeof it.producto === 'object' ? { ...it.producto } : { ...(it || {}) };
      if (p.id == null && it && it.producto_id != null) p.id = it.producto_id;
      if (it && it.ya_elegido) p.ya_elegido = true;
      const A = { ...(analisisLocal(p.id) || {}), ...datosAnalisis(it && it.analisis), ...(it && it.producto ? datosAnalisis(p.analisis) : {}) };
      const lineas = [['Qué es', A.que_es], ['A quién', A.quien_compra], ['Cómo se vende', A.como_se_vende], ['Por qué', A.por_que_compra]];
      const tiene = lineas.some(([, v]) => v);
      const abrir = () => abrirAnalisis(p.id, p);
      return h('article', { class: 'card card-inicio', tabindex: '0', 'aria-label': p.nombre || 'Producto', onclick: abrir, onkeydown: (e) => { if (e.key === 'Enter') abrir(); } },
        h('div', { class: 'card-img' }, imagen(p.imagen_url, p.nombre),
          h('div', { class: 'tags' }, h('span', { class: 'tag' }, `#${idx}`), (preliminar || it.preliminar) && h('span', { class: 'tag tag-pre' }, 'Preliminar'),
            A.decision ? h('span', { class: 'tag tag-ver' }, String(A.decision)) : A.veredicto && h('span', { class: 'tag tag-ver' }, String(A.veredicto))),
          h('div', { class: 'insignia' }, insignia(p.insignia))),
        h('div', { class: 'card-body' },
          h('h3', { class: 'card-title', title: p.nombre || '' }, p.nombre || `Producto ${p.id}`),
          h('div', { class: 'precio' }, h('span', { class: 'costo' }, cop(p.costo)), n(p.sugerido) != null && h('span', { class: 'sug' }, 'Sug. ', cop(p.sugerido))),
          h('div', { class: 'muted', style: { fontSize: '12.5px' } }, `Stock ${num(p.stock)}`, n(p.mov7) != null ? ` · bajó ${num(p.mov7)} u. en 7 d` : '', n(p.dias_bajando_7) != null ? ` · ${num(p.dias_bajando_7)}/7 días` : ''),
          conStock ? bloqueStock(p.id, true, p.costo) : null,
          it && it.nota ? h('div', { class: 'nota' }, String(it.nota)) : null,
          tiene ? h('dl', { class: 'cuatro' }, lineas.flatMap(([t, v]) => [h('dt', null, t), h('dd', null, v ? String(v) : '—')]))
            : h('p', { class: 'muted sin-an' }, 'Sin análisis todavía.'),
          h('div', { class: 'card-acc' }, botonAnalisis(p), botonTesteo(p, () => A, 'btn btn-xs btn-testeo'))));
    }
    return { montar, cargar };
  })();

  // ================= Vista: Tiendas (TODOS los productos que pautan las tiendas que sigues) =================
  // v3 (15 dic 2026, diseño aprobado por el usuario): solo TESTEO (≤ 24 h) y VENDIENDO (> 1 día, días contados);
  // arriba 3 números (total · testeos · vendiendo); 2 filtros; lista agrupada por tienda; clic = ventana emergente
  // (#tienda-modal) con historial, cómo lo vende, producto exacto por imagen, hipótesis (testeo) y «Usar como análisis
  // de mercado» con sus productos del catálogo y botón «Analizar». Sin «interesantes», sin apagados, sin «nuevo hoy».
  // Motor: GET /api/tiendas · POST /api/ia/tiendas (inventario de todas las tiendas, en tandas) ·
  // POST /api/ia/tiendas/detalle {dia,i,clave} · /identificar {dia,i,clave} · /mercado {dia,i} · /api/tiendas/agregar.
  // Método: .claude/skills/cazar-productos/tests-de-tiendas.md
  const Tiendas = (() => {
    let cont = null; let ctl = null; let ctrl = null; let elegido = 0; let ultimo = null;
    let panel = null; let btnMas = null; let verLista = false; // «+» del encabezado y lista de tiendas abierta
    const DIAS_MIN = 5;
    let filtro = ''; // '' = todos (siempre se entra aquí, 21 dic) · 'venta' · 'testeo' · 'cinco' = 5+ días vendiendo
    const intentados = new Set(); // búsquedas automáticas que ya se lanzaron en esta visita
    let sel = null; // producto abierto en la ventana: {dia, i, clave}
    const RAZON_CORTA = { 'puente desde su producto validado': 'Puente desde su ganador', 'temporada o fecha': 'Temporada', 'video viral': 'Video viral', 'necesidad nueva': 'Necesidad nueva', 'nicho de la tienda': 'Su nicho', otro: 'Otro' };
    const CONF = { alta: 'seguro', media: 'probable', baja: 'dudoso' };
    const SIN_ID = 'Sin identificar (anuncios genéricos)';
    const dlg = $('#tienda-modal'); const cuerpoDlg = $('#tienda-modal-body');
    $('#tienda-modal-cerrar').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { if (!dlg.open) sel = null; });
    const recargar = () => { if (S.tab === 'tiendas') cargar(); else if (S.vistas.tiendas) S.vistas.tiendas.sucia = true; };

    function montar(root) {
      cont = h('div');
      ctl = controlTrabajo({
        clave: 'tiendas', ruta: '/api/ia/tiendas', texto: 'Análisis de tiendas',
        trabajando: 'Claude recorre la Biblioteca de anuncios de TODAS tus tiendas (en tandas) y luego analiza los testeos (puede tardar 1-2 h; la lista aparece apenas termina el inventario: recarga la pestaña)',
        alTerminar: () => { aviso('Listo el análisis de tiendas.', 'ok'); elegido = 0; recargar(); },
      });
      panel = h('div', { class: 'tiendas-panel', id: 'tiendas-panel', hidden: true }, barraAgregar());
      btnMas = h('button', { type: 'button', class: 'btn btn-mas', title: 'Agregar tienda', 'aria-label': 'Agregar tienda', 'aria-expanded': 'false', 'aria-controls': 'tiendas-panel', onclick: () => abrirPanel(panel.hidden) }, '+');
      root.append(h('div', { class: 'view-head' },
        h('div', null, h('h1', null, 'Tiendas'),
          h('p', null, 'Todas tus tiendas, una por una, con los productos que tienen activos: VENDIENDO (más de un día) o TESTEO (24 h o menos). Primero Mercadify y Sharkoon/ToucanHub, las de los mentores. Toca un producto y salen los viables de tu catálogo.')),
        h('div', { class: 'tiendas-acc' }, btnMas, ctl.btn)), panel, ctl.prog, cont);
    }
    function abrirPanel(si) {
      panel.hidden = !si; btnMas.setAttribute('aria-expanded', String(si)); btnMas.classList.toggle('on', si);
      if (si) panel.querySelector('input').focus();
    }
    // 19 dic: el mismo análisis, solo para una tienda (la recién agregada). Comparte la línea de progreso del general.
    function analizarUna(nombre) {
      if (TRAB.tiendas) { aviso('Ya hay un análisis de tiendas corriendo. Cuando termine, toca «Analizar» en esa tienda.', 'error'); return; }
      correrTrabajo('tiendas', async (av) => {
        try { return await lanzarTrabajo('tiendas', '/api/ia/tiendas/una', av, { tienda: nombre }); }
        catch (e) { if (noExiste(e)) throw new ApiError('La tienda quedó guardada. Para analizarla sola hay que reiniciar el motor; si no, entra en el próximo «Análisis de tiendas».', 409); throw e; }
      }).then(() => { aviso(`Listo el análisis de ${nombre}.`, 'ok'); elegido = 0; recargar(); }).catch(() => { /* sale en la línea de progreso */ });
      ctl.vincular(`Analizando ${nombre}`);
    }
    const enlaceTienda = (nombre) => { const u = urlTienda(nombre); return u ? h('a', { href: u, target: '_blank', rel: 'noopener', title: 'Ver su biblioteca de anuncios' }, String(nombre)) : String(nombre || '—'); };

    // ---- utilidades ----
    const esVenta = (x) => x.estado === 'venta';
    const esCinco = (x) => esVenta(x) && Number(x.dias) >= DIAS_MIN && x.producto !== SIN_ID;
    function tiempo(x) {
      let t = String(x.horas_o_dias || '').trim();
      if (!t && x.horas != null) t = `${x.horas} h`;
      if (!t && x.dias != null) t = `${x.dias} días`;
      if (t && !/[a-záéíóú]/i.test(t)) t += ' h';
      return t;
    }
    const pildoraEstado = (x) => h('span', { class: 'pill ' + (esVenta(x) ? 'pill-venta' : 'pill-testeo') }, `${esVenta(x) ? 'VENDIENDO' : 'TESTEO'}${tiempo(x) ? ' · ' + tiempo(x) : ''}`);
    const visto = (x) => Array.isArray(x.visto_en_boveda) && x.visto_en_boveda.length > 0;
    const pildoraVisto = (x) => (visto(x)
      ? h('span', { class: 'pill pill-ok', title: 'Dónde lo vimos: ' + x.visto_en_boveda.join(' · ') }, 'Ya lo vimos')
      : h('span', { class: 'pill pill-mal', title: 'No está en el registro de vistos, ni en Analizados, Testeados o fichas (por ID exacto o nombre completo)' }, 'No lo vimos'));
    function fotoDe(x) {
      const ex = x.exacto || {};
      return (ex.producto_id ? ex.imagen_url : null) || x.imagen_url || null;
    }
    const identificado = (x) => !!(x.exacto && (x.exacto.producto_id || x.exacto.nombre_real));
    // «desde» viene en hora de Colombia («AAAA-MM-DD HH:MM» o solo el día): se muestra tal cual, sin cambiar de zona
    const fechaCorta = (v) => {
      const m = String(v || '').match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/);
      if (!m) return '—';
      const d = fmtDia(m[1] + 'T12:00:00');
      if (!m[2]) return d;
      const hh = Number(m[2]);
      return `${d}, ${hh % 12 || 12}:${m[3]} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
    };
    // Element.append(null) escribe «null»: se filtran los vacíos
    const meter = (caja, ...xs) => { caja.append(...xs.filter((z) => z != null && z !== false)); return caja; };

    // ---- botón que lanza un trabajo del motor y recarga al terminar ----
    function botonTrabajo(clave, ruta, body, texto, trabajando, caja, clase = 'btn btn-primary', enFila = false) {
      const btn = h('button', { type: 'button', class: clase }, texto);
      const prog = h('div', { class: 'ia-progreso', role: 'status' });
      const k = `${clave}.${body.dia}.${body.i}`;
      const enCurso = (a) => { btn.disabled = true; vaciar(prog, h('span', { class: 'spin', 'aria-hidden': 'true' }), textoAvance(a, trabajando)); };
      const vincular = () => {
        const t = TRAB[k]; if (!t) return;
        btn.disabled = true; oirTrabajo(k, enCurso);
        t.promesa.then(() => { vaciar(prog); if (!enFila) aviso('Listo: ' + texto.toLowerCase() + '.', 'ok'); recargar(); },
          (e) => vaciar(prog, avisoIA(textoIA(e)))).finally(() => { btn.disabled = false; });
      };
      btn.addEventListener('click', () => {
        const otro = Object.keys(TRAB).find((x) => x.startsWith(clave + '.') && x !== k);
        if (otro && !enFila) { aviso('Espera: ya hay uno de estos corriendo. Cuando termine, toca este.', 'error'); return; }
        correrTrabajo(k, (av) => lanzarTrabajo(k, ruta, av, body)).catch(() => {});
        vincular();
      });
      if (TRAB[k]) vincular();
      caja.append(btn, prog);
      return caja;
    }

    // ---- ventana emergente del producto ----
    function historial(x) {
      const H = x.historial && typeof x.historial === 'object' ? Object.entries(x.historial).sort(([a], [b]) => (a < b ? -1 : 1)) : [];
      if (!H.length) return h('p', { class: 'muted' }, 'Todavía no hay historial guardado para este producto (se guarda cada vez que corre el análisis de tiendas).');
      const max = Math.max(1, ...H.map(([, v]) => Number(v) || 0));
      return h('div', null,
        h('div', { class: 'tm-hist', role: 'img', 'aria-label': 'Anuncios activos por día: ' + H.map(([d, v]) => `${fmtDia(d)} ${v}`).join(', ') },
          H.slice(-30).map(([d, v]) => h('div', { class: 'tm-hist-col', title: `${fmtDia(d)}: ${v} anuncios activos` },
            h('span', { class: 'tm-hist-n' }, String(v)),
            h('span', { class: 'tm-hist-bar', style: { height: `${Math.max(4, Math.round((Number(v) || 0) / max * 70))}px` } }),
            h('span', { class: 'tm-hist-d' }, String(d).slice(5).replace('-', '/'))))),
        x.primera_vez ? h('p', { class: 'muted' }, `Lo registramos por primera vez el ${fmtDia(x.primera_vez)}.`) : null);
    }
    function bloqueExacto(x, dia, i) {
      const ex = x.exacto;
      const caja = h('div', { class: 'tm-sec' }, h('h3', null, 'Producto exacto (por imagen)'));
      if (ex && ex.producto_id) {
        meter(caja, h('div', { class: 'tienda-exacto' }, h('div', { class: 'l-foto' }, imagen(ex.imagen_url, ex.nombre || '')),
          h('div', null, h('div', null, h('b', null, 'Es este: '), String(ex.nombre || ''), ` · ID ${ex.producto_id}`, ex.confianza ? h('span', { class: 'muted' }, ` (${CONF[ex.confianza] || ex.confianza})`) : null),
            h('div', { class: 'muted' }, `Stock ${num(ex.stock)} · costo ${cop(ex.costo)}${ex.primera_vez ? ` · en tu catálogo desde ${fmtDia(ex.primera_vez)}` : ''}`),
            ex.nombre_real ? h('div', { class: 'muted' }, 'Nombre real: ', String(ex.nombre_real)) : null,
            x.extranjera ? h('div', null, h('b', null, 'Tienda extranjera: '), 'este mismo producto se puede testear si nadie lo pauta en Colombia.')
              : h('div', { class: 'muted' }, 'Tienda nacional: este NO se pauta; sirve como análisis de mercado.'))));
      } else if (ex && ex.nombre_real) {
        meter(caja, h('div', { class: 'tienda-exacto' }, h('div', null, h('b', null, 'No está en tu catálogo'), ` · se llama: ${ex.nombre_real}`,
          Array.isArray(ex.que_buscar) && ex.que_buscar.length ? h('div', { class: 'muted' }, 'Buscar como: ', ex.que_buscar.join(' · ')) : null,
          ex.diferencias ? h('div', { class: 'muted' }, String(ex.diferencias)) : null)));
        if (!x.extranjera && dia) meter(caja, botonTrabajo('tiendas_identificar', '/api/ia/tiendas/identificar', { dia, i, clave: x.clave }, 'Buscarlo otra vez en el catálogo',
          'Más fotos del catálogo con los nombres sugeridos; Claude compara de nuevo', h('div', { class: 'tienda-otra' }), 'btn'));
      } else {
        meter(caja, h('p', { class: 'muted' }, 'Todavía no sabemos qué producto exacto es.'));
        if (dia) meter(caja, botonTrabajo('tiendas_identificar', '/api/ia/tiendas/identificar', { dia, i, clave: x.clave }, 'Identificar por imagen',
          'Claude mira el anuncio y lo compara con las fotos del catálogo', h('div', { class: 'tienda-otra' })));
      }
      return caja;
    }
    function bloqueComo(x, dia, i) {
      const caja = h('div', { class: 'tm-sec' }, h('h3', null, 'Cómo lo vende'));
      if (x.como_lo_vende || x.quien_compra || x.dolor) {
        meter(caja, 
          x.como_lo_vende ? h('p', null, h('b', null, 'Gancho → solución: '), String(x.como_lo_vende)) : null,
          h('p', null, h('b', null, 'A quién: '), String(x.quien_compra || '—')),
          h('p', null, h('b', null, 'Dolor o deseo: '), String(x.dolor || '—')),
          Array.isArray(x.ganchos) && x.ganchos.length ? h('details', null, h('summary', null, 'Ganchos del anuncio'), h('ul', null, x.ganchos.map((g) => h('li', null, String(g))))) : null,
          x.copy ? h('details', null, h('summary', null, 'Copy del anuncio'), h('p', { class: 'muted tm-copy' }, String(x.copy))) : null);
      } else {
        meter(caja, h('p', { class: 'muted' }, 'Aún no lo analizamos (los VENDIENDO se analizan a pedido).'),
          x.copy ? h('details', null, h('summary', null, 'Copy del anuncio'), h('p', { class: 'muted tm-copy' }, String(x.copy))) : null);
        if (dia) meter(caja, botonTrabajo('tiendas_detalle', '/api/ia/tiendas/detalle', { dia, i, clave: x.clave }, 'Analizar cómo lo vende',
          'Claude abre el anuncio y lee gancho, comprador y dolor', h('div', { class: 'tienda-otra' })));
      }
      return caja;
    }
    function bloqueHipotesis(x) {
      return h('div', { class: 'tm-sec' }, h('h3', null, 'Hipótesis: por qué lo testean'),
        x.por_que_lo_testean ? h('p', null, String(x.por_que_lo_testean)) : h('p', { class: 'muted' }, 'Todavía sin hipótesis (sale al terminar el análisis de los testeos, o con «Analizar cómo lo vende»).'),
        x.tipo_razon ? h('div', { class: 'pills' }, h('span', { class: 'pill' }, RAZON_CORTA[x.tipo_razon] || String(x.tipo_razon))) : null,
        x.producto_validado_tienda ? h('p', { class: 'muted' }, `Su producto validado para ese comprador: ${x.producto_validado_tienda}${x.validado_desde ? ` (desde ${x.validado_desde})` : ''}`) : null,
        x.frase_comprador ? h('p', { class: 'frase' }, '«', String(x.frase_comprador), '»') : null);
    }
    // ---- candidatos viables del catálogo (18 dic): se buscan solos al abrir la ventana ----
    // 22 dic: el motor cambió la regla a «foto+diferencial» y aquí se pedía exactamente «foto»: encontraba viables y no se pintaban.
    // Desde la versión 3 del motor sale un producto por ficha y otras soluciones; lo guardado antes traía repetidos y se busca de nuevo solo.
    const buscado = (x) => { const m = x.mercado; return !!(m && Number(m.version) >= 3); };
    const listas = (x) => { const m = x.mercado || {}; return [Array.isArray(m.mismo_producto) ? m.mismo_producto : [], Array.isArray(m.candidatos) ? m.candidatos : []]; };
    function resumenViables(x) {
      if (!buscado(x)) return '';
      const k = listas(x).reduce((a, l) => a + l.length, 0);
      return k ? ` · ${k} ${k === 1 ? 'viable' : 'viables'}` : ' · sin viables';
    }
    function tarjetaViable(c, x, dia, i) {
      const analizar = h('button', { type: 'button', class: 'btn btn-sm btn-primary', title: 'Abre la hoja de análisis del producto' }, 'Analizar');
      analizar.addEventListener('click', async () => {
        analizar.disabled = true;
        try { await api('POST', '/api/tiendas/elegir', { body: { dia, i, clave: x.clave, producto_id: c.producto_id } }); } catch (e) { aviso(errorTexto(e), 'error'); }
        analizar.disabled = false;
        abrirAnalisis(c.producto_id, { id: c.producto_id, nombre: c.nombre, imagen_url: c.imagen_url, ya_elegido: true });
      });
      const pauta = 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=CO&media_type=all&search_type=keyword_unordered&q=' + encodeURIComponent(c.nombre_generico || c.nombre || '');
      return h('div', { class: 'tienda-mcand' },
        h('div', { class: 'l-foto' }, imagen(c.imagen_url, c.nombre || '')),
        h('div', null, h('div', null, h('b', null, String(c.nombre || '')), ` · ID ${c.producto_id}`),
          h('div', { class: 'muted' }, `Costo ${cop(c.costo)} · stock ${num(c.stock)} · `,
            h('b', null, `${num(c.proveedores)} ${Number(c.proveedores) === 1 ? 'proveedor' : 'proveedores'}`), c.proveedores_exacto === false ? ' (estimado: falta su foto)' : ' con esta foto',
            c.ya_visto ? ' · ya lo vimos' : ''),
          c.por_que_cumple ? h('div', null, String(c.por_que_cumple)) : null,
          h('div', { class: 'card-acc' }, analizar,
            h('a', { class: 'btn btn-sm', href: pauta, target: '_blank', rel: 'noopener' }, 'Ver si lo pautan'))));
    }
    function bloqueViables(x, dia, i) {
      const caja = h('div', { class: 'tm-sec tm-mercado' }, h('h3', null, 'Viables de tu catálogo'));
      if (x.producto === SIN_ID) return meter(caja, h('p', { class: 'muted' }, 'Este anuncio no dice qué producto es, así que no se puede buscar.'));
      const m = x.mercado; const ya = buscado(x);
      if (ya) {
        const [mismos, cands] = listas(x);
        const anteriores = Array.isArray(m.anteriores) ? m.anteriores : [];
        const noMismo = Array.isArray(m.mismo_producto_no) ? m.mismo_producto_no : [];
        if (x.extranjera) {
          meter(caja, h('h4', null, 'El mismo producto que se pauta'),
            mismos.length ? h('div', { class: 'tienda-mercado' }, mismos.map((c) => tarjetaViable(c, x, dia, i)))
              : noMismo.length ? h('div', null, h('p', null, 'Está en tu catálogo, pero no es viable:'), h('ul', null, noMismo.map((c) => h('li', null, `${c.nombre} · ID ${c.producto_id}: ${c.motivo}`))))
                : h('p', { class: 'muted' }, m.por_foto ? 'No está en tu catálogo.' : 'No se pudo leer la foto del anuncio para compararla.'),
            h('h4', null, 'Otras soluciones para la misma necesidad'));
        }
        meter(caja,
          cands.length ? h('div', { class: 'tienda-mercado' }, cands.map((c) => tarjetaViable(c, x, dia, i)))
            : h('p', null, h('b', null, 'Productos viables no encontrados.'), ` Se revisaron ${num(m.encontrados_catalogo || 0)} productos de tu catálogo y ninguno${anteriores.length ? ' nuevo' : ''} sirve para esta necesidad.`),
          anteriores.length ? h('details', null, h('summary', null, `Ya mostrados antes (${anteriores.length})`), h('div', { class: 'tienda-mercado' }, anteriores.map((c) => tarjetaViable(c, x, dia, i)))) : null,
          m.necesidad ? h('p', { class: 'muted' }, h('b', null, 'Necesidad: '), String(m.necesidad)) : null,
          Array.isArray(m.rechazados) && m.rechazados.length ? h('details', null, h('summary', null, `Descartados (${m.rechazados.length})`),
            h('ul', null, m.rechazados.map((c) => h('li', null, `${c.nombre || c.producto_id}: ${c.motivo}`)))) : null);
      }
      if (dia) {
        const auto = !ya; // 22 dic: en TODAS las fichas, no solo las de 5+ días
        botonTrabajo('tiendas_viables', '/api/ia/tiendas/viables', { dia, i, clave: x.clave }, ya ? 'Buscar otra vez' : 'Buscar viables', 'Buscando en tu catálogo', caja, ya ? 'btn btn-sm' : 'btn btn-primary', true);
        const k = `${dia}.${i}`;
        if (auto && !intentados.has(k)) { intentados.add(k); caja.querySelector(':scope > button').click(); }
      }
      return caja;
    }
    function urlTienda(nombre) {
      const t = ((ultimo && ultimo.tiendas) || []).find((y) => y.tienda === nombre);
      return t ? urlSegura(t.url) : '';
    }
    function pintarModal(x, dia, i) {
      const uA = urlSegura(x.anuncio_url); const uT = urlTienda(x.tienda);
      const foto = fotoDe(x);
      vaciar(cuerpoDlg,
        h('div', { class: 'tm-top' },
          h('div', { class: 'tm-foto' }, foto ? imagen(foto, x.producto || '') : h('span', { class: 'muted' }, 'sin foto')),
          h('div', null,
            h('div', { class: 'pills' }, pildoraEstado(x), pildoraVisto(x), h('span', { class: 'pill' }, x.extranjera ? 'Extranjera' : 'Nacional')),
            h('h2', null, String(x.producto || 'Producto')),
            h('div', { class: 'tienda-de' }, h('b', null, 'Tienda: '), enlaceTienda(x.tienda)),
            x.que_es ? h('p', null, String(x.que_es)) : null,
            h('div', { class: 'tm-datos' },
              h('div', null, h('small', null, 'Se pauta desde'), h('b', null, x.desde ? fechaCorta(x.desde) : '—')),
              h('div', null, h('small', null, esVenta(x) ? 'Lleva' : 'Lleva (testeo)'), h('b', null, tiempo(x) || '—')),
              h('div', null, h('small', null, 'Anuncios activos'), h('b', null, num(x.anuncios_activos)))),
            h('div', { class: 'tm-links' },
              uT ? h('a', { href: uT, target: '_blank', rel: 'noopener' }, 'Ver los anuncios de la tienda') : null,
              uA ? h('a', { href: uA, target: '_blank', rel: 'noopener' }, 'Ver un anuncio de este producto') : null))),
        bloqueViables(x, dia, i),
        h('div', { class: 'tm-sec' }, h('h3', null, 'Anuncios activos por día'), historial(x)),
        bloqueComo(x, dia, i),
        esVenta(x) ? null : bloqueHipotesis(x),
        bloqueExacto(x, dia, i));
    }
    function abrirModal(x, dia, i) {
      sel = { dia, i, clave: x.clave || null };
      pintarModal(x, dia, i);
      if (!dlg.open) dlg.showModal();
      dlg.scrollTop = 0;
    }
    function refrescarModal(inf) {
      if (!sel || !dlg.open || !inf || inf.dia !== sel.dia) return;
      const prods = inf.productos || [];
      let i = sel.clave ? prods.findIndex((y) => y.clave === sel.clave) : -1;
      if (i < 0) i = sel.i;
      if (prods[i]) { const top = dlg.scrollTop; pintarModal(prods[i], inf.dia, i); dlg.scrollTop = top; }
    }

    // ---- lista ----
    // 21 dic 2026 (pedido del usuario): SIEMPRE por tienda, TODAS las tiendas (también las que no tienen productos),
    // cada una con sus productos activos clasificados VENDIENDO / TESTEO. Primero las de los mentores:
    // Mercadify (Diego) y Sharkoon/ToucanHub («Token», Tomás); luego el orden de la lista de seguimiento.
    const MENTORES = [/mercadify/i, /sharkoon|toucan/i];
    const rangoMentor = (nombre) => { const k = MENTORES.findIndex((re) => re.test(String(nombre || ''))); return k < 0 ? 99 : k; };
    const porVenta = ([a], [b]) => (Number(b.anuncios_activos) || 0) - (Number(a.anuncios_activos) || 0) || (Number(b.dias) || 0) - (Number(a.dias) || 0);
    function fila(x, dia, i, conTienda) {
      const foto = fotoDe(x);
      return h('button', { type: 'button', class: 'tf ' + (esVenta(x) ? 'es-venta' : 'es-testeo'), onclick: () => abrirModal(x, dia, i), 'aria-label': `${x.producto} de ${x.tienda}` },
        h('span', { class: 'tf-foto' }, foto ? imagen(foto, '') : h('span', { class: 'tf-sinfoto', 'aria-hidden': 'true' }, '?')),
        h('span', { class: 'tf-txt' }, h('span', { class: 'tf-nom' }, String(x.producto || 'Producto')), conTienda ? h('span', { class: 'tf-que' }, h('b', null, String(x.tienda || '')), x.extranjera ? ' · internacional' : '', resumenViables(x)) : null, x.que_es ? h('span', { class: 'tf-que' }, String(x.que_es)) : null),
        h('span', { class: 'tf-der' }, pildoraEstado(x), h('span', { class: 'tf-n' }, `${num(x.anuncios_activos)} ${Number(x.anuncios_activos) === 1 ? 'anuncio' : 'anuncios'}`), pildoraVisto(x)));
    }
    function barraAgregar() {
      const nom = h('input', { class: 'input', maxlength: '120', placeholder: 'Nombre de la tienda', 'aria-label': 'Nombre de la tienda' });
      const url = h('input', { class: 'input', inputmode: 'url', placeholder: 'Link (tienda.com o su biblioteca)', 'aria-label': 'Link de la tienda' });
      const pais = h('select', { class: 'input', 'aria-label': 'Nacional o extranjera' }, h('option', { value: 'n' }, 'Nacional'), h('option', { value: 'e' }, 'Extranjera'));
      const msg = h('div', { class: 'muted', role: 'status' });
      const btn = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Agregar');
      const mal = (campo, t) => { vaciar(msg, h('span', { class: 'malo' }, t)); campo.focus(); };
      const enviar = async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        let u = url.value.trim();
        if (!nom.value.trim()) return mal(nom, 'Escribe el nombre de la tienda.');
        if (!u) return mal(url, 'Pega el link de la tienda.');
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        btn.disabled = true; vaciar(msg, 'Guardando en tu bóveda…');
        try {
          const r = await api('POST', '/api/tiendas/agregar', { body: { url: u, nombre: nom.value.trim(), extranjera: pais.value === 'e' } });
          url.value = ''; nom.value = ''; vaciar(msg);
          verLista = true;
          if (ultimo) { ultimo.tiendas = r.tiendas || ultimo.tiendas; pintar(ultimo); }
          abrirPanel(false);
          aviso(`${r.tienda} quedó en seguimiento.`, 'ok');
          analizarUna(String(r.tienda));
        } catch (e) { vaciar(msg, h('span', { class: 'malo' }, errorTexto(e))); }
        finally { btn.disabled = false; }
      };
      [nom, url].forEach((x) => x.addEventListener('input', () => vaciar(msg)));
      return h('form', { class: 'tiendas-agregar', novalidate: true, onsubmit: enviar }, nom, url, pais, btn, msg);
    }
    function pintar(r) {
      ultimo = r;
      const infs = Array.isArray(r && r.informes) ? r.informes : [];
      const tiendas = Array.isArray(r && r.tiendas) ? r.tiendas : [];
      if (elegido >= infs.length) elegido = 0;
      const inf = infs[elegido] || null;
      const prods = inf && Array.isArray(inf.productos) ? inf.productos : [];
      const nT = prods.filter((x) => !esVenta(x)).length; const nV = prods.length - nT; const n5 = prods.filter(esCinco).length;
      const selector = infs.length > 1 ? h('select', { class: 'input input-sm', 'aria-label': 'Día del informe', onchange: (ev) => { elegido = Number(ev.target.value) || 0; pintar(r); } },
        infs.map((x, k) => h('option', { value: String(k), selected: k === elegido }, `${fmtDia(x.dia)} · ${(x.productos || []).length} productos`))) : null;
      const poner = (k) => { filtro = k; pintar(r); };
      const chip = (k, t) => h('button', { type: 'button', class: 'chip' + (filtro === k ? ' on' : ''), 'aria-pressed': String(filtro === k), onclick: () => poner(k) }, t);
      // TODAS las tiendas: las de la lista de seguimiento + cualquiera que salga en el informe; mentores primero
      const grupos = new Map();
      const grupo = (nombre, ext) => {
        if (!grupos.has(nombre)) grupos.set(nombre, { tienda: nombre, ext: !!ext, orden: grupos.size, todos: [], items: [] });
        return grupos.get(nombre);
      };
      tiendas.forEach((t) => grupo(t.tienda, t.internacional));
      prods.forEach((x, i) => {
        const g = grupo(x.tienda, x.extranjera); g.todos.push(x);
        if (filtro === 'testeo' && esVenta(x)) return;
        if (filtro === 'venta' && !esVenta(x)) return;
        if (filtro === 'cinco' && !esCinco(x)) return;
        g.items.push([x, i]);
      });
      const lista = [...grupos.values()].sort((a, b) => rangoMentor(a.tienda) - rangoMentor(b.tienda) || a.orden - b.orden);
      const revisada = new Map(((inf && inf.revisadas) || []).map((x) => [x.tienda, x]));
      const cajaTienda = (g) => {
        const mentor = rangoMentor(g.tienda) < 99;
        const v = g.todos.filter(esVenta); const tt = g.todos.length - v.length;
        const anuncios = g.todos.reduce((a, x) => a + (Number(x.anuncios_activos) || 0), 0);
        const rev = revisada.get(g.tienda);
        const ventas = g.items.filter(([x]) => esVenta(x)).sort(porVenta);
        const tests = g.items.filter(([x]) => !esVenta(x)).sort(porVenta);
        const sub = (titulo, xs, clase) => (xs.length ? [h('div', { class: 'tg-sub ' + clase }, `${titulo} (${xs.length})`), ...xs.map(([x, i]) => fila(x, inf.dia, i))] : []);
        let cuerpo;
        if (g.items.length) cuerpo = h('div', { class: 'tg-items' }, sub('Vendiendo', ventas, 'es-venta'), sub('Testeo', tests, 'es-testeo'));
        else if (g.todos.length) cuerpo = h('p', { class: 'tg-vacia muted' }, 'Nada en este filtro para esta tienda.');
        else {
          const nota = !rev ? 'Todavía no se ha analizado.'
            : rev.leidos == null ? `No se alcanzó a leer${rev.activos ? ` (${num(rev.activos)} anuncios activos)` : ''}. ${rev.nota || ''}`
              : rev.activos ? `Sin productos agrupados. ${rev.nota || ''}` : 'Sin anuncios activos.';
          cuerpo = h('div', { class: 'tg-vacia' }, h('span', { class: 'muted' }, nota), ' ',
            h('button', { type: 'button', class: 'btn btn-sm', onclick: () => analizarUna(g.tienda) }, 'Analizar esta tienda'));
        }
        return h('section', { class: 'tg' + (mentor ? ' tg-mentor' : '') },
          h('header', { class: 'tg-cab' }, h('h2', null, enlaceTienda(g.tienda)),
            mentor ? h('span', { class: 'pill pill-mentor' }, 'Mentor') : null,
            g.ext ? h('span', { class: 'pill' }, 'Extranjera') : null,
            h('span', { class: 'muted' }, g.todos.length ? `${num(g.todos.length)} ${g.todos.length === 1 ? 'producto' : 'productos'} · ${num(v.length)} vendiendo · ${num(tt)} testeo · ${num(anuncios)} anuncios` : 'sin productos')),
          cuerpo);
      };
      vaciar(cont,
        inf ? h('div', { class: 'tm-stats' },
          h('div', { class: 'st-cinco' }, h('b', null, num(n5)), h('small', null, `${DIAS_MIN}+ días vendiendo`)),
          h('div', null, h('b', null, num(prods.length)), h('small', null, 'Total productos')),
          h('div', { class: 'st-testeo' }, h('b', null, num(nT)), h('small', null, 'Testeos')),
          h('div', { class: 'st-venta' }, h('b', null, num(nV)), h('small', null, 'Vendiendo'))) : null,
        h('div', { class: 'res-head' },
          inf ? h('div', { class: 'chips' }, chip('', `Todos (${prods.length})`), chip('venta', `Vendiendo (${nV})`), chip('testeo', `Testeos (${nT})`), chip('cinco', `${DIAS_MIN}+ días vendiendo (${n5})`)) : h('div', null, 'Aún no hay análisis de tiendas. Toca «Análisis de tiendas».'),
          h('div', { class: 'muted' }, `${num(lista.length)} tiendas · `, inf ? `revisado el ${fmtFechaHora(inf.hecho || inf.dia)}${inf.fase && inf.fase !== 'listo' ? ' · todavía analizando los testeos…' : ''} ` : '', selector)),
        h('div', { class: 'tg-lista' }, lista.map(cajaTienda)));
      refrescarModal(inf);
    }
    async function cargar() {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController(); const mi = ctrl;
      if (!ultimo) vaciar(cont, h('div', { class: 'skel', style: { height: '240px', borderRadius: '12px' } }));
      let r;
      try { r = await api('GET', '/api/tiendas', { signal: mi.signal, timeout: 60000 }); }
      catch (e) {
        if (mi.signal.aborted) return;
        if (esAbort(e)) e = new ApiError('El motor está ocupado y no alcanzó a responder.', 504);
        vaciar(cont, vacio(noExiste(e) ? 'Tu motor aún no tiene la pestaña Tiendas' : 'No se pudo cargar', noExiste(e) ? 'Reinicia el motor (Iniciar.bat) para que cargue la versión nueva.' : errorTexto(e),
          h('button', { type: 'button', class: 'btn', onclick: cargar }, 'Reintentar')));
        return;
      }
      if (mi.signal.aborted) return;
      pintar(r);
    }
    return { montar, cargar };
  })();

  // ================= Rentabilidad (23 dic): control diario del mes, de la tienda y por producto =================
  const Rentabilidad = (() => {
    let cont, ctrl, ctl, selMes, datos = null, abierto = null;
    let mes = diaBogota().slice(0, 7);
    const dlg = $('#rent-modal'); const cuerpoDlg = $('#rent-modal-body');
    $('#rent-modal-cerrar').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { if (!dlg.open) abierto = null; });

    const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const nomMes = (m) => `${MESES_L[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
    const dm = (d) => `${+d.slice(8, 10)} ${MESES[+d.slice(5, 7) - 1]}`;
    const pct = (v) => (n(v) == null ? '—' : `${Math.round(v * 100)} %`);
    const dec = (v) => (n(v) == null ? '—' : Number(v).toFixed(1).replace('.', ','));
    const corto = (v) => { const a = Math.abs(v); const sg = v < 0 ? '−' : ''; return a >= 1e6 ? `${sg}$${dec(a / 1e6)}M` : a >= 1000 ? `${sg}$${Math.round(a / 1000)}k` : `${sg}$${Math.round(a)}`; };
    const signo = (v) => (n(v) == null || Math.round(v) === 0 ? '' : v < 0 ? 'mal' : 'ok');

    // clave, nombre, tipo, forma, explicación
    const VISTAS_G = [
      ['cpa_meta', 'CPA Meta', 'cop', 'linea', 'Pauta del día ÷ compras que reporta Meta.'],
      ['cpa_guia', 'CPA guías', 'cop', 'linea', 'Pauta del día ÷ guías que salieron de los pedidos de ese día.'],
      ['cpa_real', 'CPA real', 'cop', 'linea', 'Pauta del día ÷ pedidos entregados. Los últimos días salen altos porque sus guías siguen en camino.'],
      ['roas', 'ROAS', 'dec', 'linea', 'Valor de las compras que reporta Meta ÷ pauta. Tomás: por semana, siempre por encima de 3.'],
      ['pauta', 'Invertido', 'cop', 'barra', 'Lo que gastó Meta Ads cada día.'],
      ['utilidad', 'Ganancia real', 'cop', 'barra', 'Solo lo ya entregado, menos devoluciones y pauta. Los últimos días salen en rojo hasta que se entreguen.'],
      ['si_entregan', 'Si se entregan', 'cop', 'barra', 'Ganancia real más lo que dejan las guías en camino, si se entregan todas.'],
      ['despachado', 'Despachado', 'cop', 'barra', 'Valor de venta de las guías de los pedidos de ese día.'],
      ['unidades', 'Unidades', 'num', 'barra', 'Unidades pedidas, sin contar cancelados.'],
    ];
    const lineasDe = (g, k) => (k === 'cpa_meta' ? [['Breakeven', n(g.breakeven)], ['Base Tomás', n(datos.base.cpa_base)]] : k === 'cpa_real' ? [['Máximo', n(datos.base.cpa_real_max)]] : k === 'roas' ? [['Mínimo', n(datos.base.roas_min)]] : []).filter((x) => x[1] != null && x[1] > 0);
    const fmtV = (tipo) => (tipo === 'cop' ? cop : tipo === 'dec' ? dec : num);

    // ---------- Gráfica: una sola serie y un solo eje; los parámetros van en líneas punteadas ----------
    function grafica(g, vista) {
      const [clave, nombre, tipo, forma] = vista;
      const caja = h('div', { class: 'rg-caja' }); const tip = h('div', { class: 'rg-tip', hidden: true });
      const lienzo = h('div', { class: 'rg-lienzo' }); caja.append(lienzo, tip);
      const dias = g.dias; const vals = dias.map((d) => n(d[clave])); const f = fmtV(tipo);
      const eq = lineasDe(g, clave); const tope = clave.startsWith('cpa') ? (n(g.breakeven) || datos.base.cpa_real_max) * 2.5 : null;
      const dibujar = (W) => {
        const H = W < 560 ? 250 : 300, izq = 50, der = eq.length && W >= 560 ? 142 : 14, arr = 26, aba = 28;
        const cw = W - izq - der, ch = H - arr - aba; const paso = cw / Math.max(1, dias.length);
        const con = vals.filter((v) => v != null);
        // un día atípico no puede aplastar la gráfica: en los CPA el eje llega a 2,5 veces el breakeven y el punto se marca ▲
        let max = Math.max(1, ...con, ...eq.map((x) => x[1])); const min = Math.min(0, ...con);
        if (tope) max = Math.min(max, tope);
        const bruto = (max - min) / 4; const p10 = 10 ** Math.floor(Math.log10(bruto || 1));
        const salto = Math.max(tipo === 'num' ? 1 : 0, [1, 2, 2.5, 5, 10].map((k) => k * p10).find((k) => k >= bruto) || bruto);
        const alto = Math.ceil(max / salto) * salto, bajo = Math.floor(min / salto) * salto;
        const y = (v) => arr + ch - ((Math.min(v, alto) - bajo) / (alto - bajo)) * ch; const x = (i) => izq + paso * (i + 0.5);
        const kids = []; const eje = tipo === 'cop' ? corto : tipo === 'dec' ? dec : num;
        for (let v = bajo; v <= alto + salto / 2; v += salto) kids.push(s('line', { x1: izq, x2: W - der, y1: y(v), y2: y(v), class: Math.abs(v) < salto / 100 ? 'rg-base' : 'rg-rej' }), s('text', { x: izq - 7, y: y(v) + 4, class: 'rg-eje', 'text-anchor': 'end' }, eje(v)));
        const cada = Math.ceil(34 / paso);
        dias.forEach((d, i) => { if (i % cada === 0) kids.push(s('text', { x: x(i), y: H - 8, class: 'rg-eje', 'text-anchor': 'middle' }, paso * cada > 46 ? dm(d.dia) : +d.dia.slice(8, 10))); });
        const juntas = eq.length === 2 && Math.abs(y(eq[0][1]) - y(eq[1][1])) < 28;
        eq.forEach(([t, v], i) => {
          kids.push(s('line', { x1: izq, x2: W - der, y1: y(v), y2: y(v), class: 'rg-eq rg-eq' + i }));
          if (der > 50) kids.push(s('text', { x: W - der + 8, y: y(v) + (juntas ? (i ? 12 : -8) : 4), class: 'rg-eqt' }, `${t} · ${eje(v)}`));
        });
        const rotulos = paso >= 36; const ult = vals.reduce((a, v, i) => (v != null ? i : a), -1); const mayor = vals.indexOf(Math.max(...con));
        const rotula = (i) => rotulos || i === ult || i === mayor;
        if (forma === 'linea') {
          let tramo = []; const cerrar = () => { if (tramo.length > 1) kids.push(s('polyline', { points: tramo.join(' '), class: 'rg-linea' })); tramo = []; };
          vals.forEach((v, i) => { if (v == null) { if (dias[i].pauta > 0) cerrar(); return; } tramo.push(`${x(i)},${y(v)}`); }); cerrar();
          vals.forEach((v, i) => {
            if (v == null) { if (dias[i].pauta > 0) kids.push(s('text', { x: x(i), y: arr + ch - 6, class: 'rg-sin', 'text-anchor': 'middle' }, paso >= 52 ? (clave === 'cpa_real' ? 'sin entr.' : clave === 'cpa_guia' ? 'sin guía' : 'sin venta') : '×')); return; }
            kids.push(s('circle', { cx: x(i), cy: y(v), r: 4.5, class: 'rg-pto' }));
            if (rotula(i) || v > alto) kids.push(s('text', { x: x(i), y: Math.max(12, y(v) - 10), class: 'rg-num', 'text-anchor': 'middle' }, (v > alto ? '▲ ' : '') + eje(v)));
          });
        } else {
          const bw = Math.min(24, paso * 0.66);
          vals.forEach((v, i) => {
            if (!v) return; const hh = Math.max(1.5, Math.abs(y(v) - y(0))); const r = Math.min(4, bw / 2, hh); const x0 = x(i) - bw / 2; const b = y(0);
            const dd = v > 0 ? `M${x0},${b}v${-(hh - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${hh - r}z` : `M${x0},${b}v${hh - r}q0,${r} ${r},${r}h${bw - 2 * r}q${r},0 ${r},${-r}v${-(hh - r)}z`;
            kids.push(s('path', { d: dd, class: v < 0 ? 'rg-bar neg' : 'rg-bar' }));
            if (rotula(i)) kids.push(s('text', { x: x(i), y: v > 0 ? b - hh - 6 : b + hh + 13, class: 'rg-num', 'text-anchor': 'middle' }, eje(v)));
          });
        }
        const guia = s('line', { y1: arr, y2: arr + ch, class: 'rg-guia', visibility: 'hidden' }); kids.push(guia);
        const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: '0', 'aria-label': `${nombre} por día. La tabla de abajo tiene todos los valores.` }, kids);
        let actual = -1;
        const mostrar = (i) => {
          if (i < 0 || i >= dias.length) return; actual = i; const d = dias[i];
          guia.setAttribute('x1', x(i)); guia.setAttribute('x2', x(i)); guia.setAttribute('visibility', 'visible');
          const lin = (t, v) => h('div', null, h('span', null, t), h('b', null, v));
          vaciar(tip, h('strong', null, fmtDia(d.dia, true)), clave.startsWith('cpa') || clave === 'roas' ? null : lin(nombre, vals[i] == null ? '—' : f(vals[i])),
            lin('CPA Meta', cop(d.cpa_meta)), lin('CPA guías', cop(d.cpa_guia)), lin('CPA real', cop(d.cpa_real)), lin('ROAS', dec(d.roas)), lin('Invertido', cop(d.pauta)),
            lin('Pedidos · guías', `${num(d.pedidos)} · ${num(d.guias)}`), lin('Entregados', num(d.entregados)), d.veredicto ? h('p', { class: 'rv-' + d.veredicto.estado }, `${ICO[d.veredicto.estado]} ${d.veredicto.texto}`) : null);
          tip.hidden = false; const tw = tip.offsetWidth; const izqTip = x(i) + 14 + tw > W ? x(i) - tw - 14 : x(i) + 14;
          tip.style.left = Math.max(0, izqTip) + 'px'; tip.style.top = '12px';
        };
        const ocultar = () => { tip.hidden = true; actual = -1; guia.setAttribute('visibility', 'hidden'); };
        svg.addEventListener('pointermove', (e) => { const r = svg.getBoundingClientRect(); const i = Math.max(0, Math.min(dias.length - 1, Math.floor((e.clientX - r.left - izq) / paso))); if (i !== actual) mostrar(i); });
        svg.addEventListener('pointerleave', ocultar); svg.addEventListener('blur', ocultar);
        svg.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); mostrar(actual < 0 ? dias.length - 1 : Math.max(0, Math.min(dias.length - 1, actual + (e.key === 'ArrowRight' ? 1 : -1)))); } });
        vaciar(lienzo, con.length ? svg : h('p', { class: 'muted rg-vacia' }, 'Todavía no hay datos para esta gráfica en el mes.'));
      };
      let ancho = 0;
      new ResizeObserver(() => { const w = Math.floor(caja.clientWidth); if (w > 200 && w !== ancho) { ancho = w; tip.hidden = true; dibujar(w); } }).observe(caja);
      return caja;
    }
    function tendencia(g, clave) { // promedio de los últimos 3 días cerrados con pauta contra los 3 anteriores
      const den = { cpa_guia: 'guias', cpa_meta: 'compras_meta', cpa_real: 'entregados' }[clave]; if (!den || clave === 'cpa_real') return null;
      const c = g.dias.filter((d) => d.pauta > 0 && d.dia < datos.hoy); if (c.length < 6) return null;
      const cpa = (l) => { const q = l.reduce((a, d) => a + d[den], 0); return q ? l.reduce((a, d) => a + d.pauta, 0) / q : null; };
      const a = cpa(c.slice(-6, -3)), b = cpa(c.slice(-3)); if (b == null) return h('span', { class: 'pill pill-mal' }, 'últimos 3 días sin resultados');
      if (a == null) return null; const v = b / a - 1; if (Math.abs(v) < 0.08) return h('span', { class: 'pill' }, '● estable');
      return h('span', { class: 'pill ' + (v > 0 ? 'pill-mal' : 'pill-ok'), title: `Últimos 3 días ${cop(b)}, los 3 anteriores ${cop(a)}` }, v > 0 ? '▲ subiendo' : '▼ bajando');
    }
    function bloqueGrafica(g) {
      const zona = h('div'); const nota = h('p', { class: 'muted rg-nota' }); const tend = h('span'); const tit = h('h3');
      const chips = h('div', { class: 'rg-chips', role: 'group', 'aria-label': 'Qué ver en la gráfica' });
      const pinta = (k) => {
        const v = VISTAS_G.find((x) => x[0] === k) || VISTAS_G[0]; guardar('rentGrafica', v[0]);
        chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === v[0])));
        vaciar(tit, `${v[1]} por día`); vaciar(tend, tendencia(g, v[0])); vaciar(zona, grafica(g, v));
        const sin = g.dias.filter((d) => d.pauta > 0 && !d.pedidos);
        const eq = lineasDe(g, v[0]);
        vaciar(nota, v[4], eq.length ? ` Líneas punteadas: ${eq.map(([a, b]) => `${a.toLowerCase().replace('tomás', 'de Tomás')} ${v[2] === 'cop' ? cop(b) : dec(b)}`).join(' y ')}.` : '',
          v[0].startsWith('cpa') && sin.length ? [h('br'), h('b', null, 'Con pauta y sin pedidos: '), sin.map((d) => `${dm(d.dia)} (${cop(d.pauta)})`).join(' · ')] : null);
      };
      VISTAS_G.forEach(([k, t]) => chips.append(h('button', { type: 'button', class: 'chip', dataset: { k }, onclick: () => pinta(k) }, t)));
      pinta(leer('rentGrafica', 'cpa_meta'));
      return h('section', { class: 'panel rent-panel' }, h('div', { class: 'rg-cab' }, tit, tend), chips, zona, nota);
    }

    // ---------- Cifras: cada una dice ahí mismo si está dentro o fuera del parámetro de los mentores ----------
    const ICO = { dentro: '✓', limite: '!', fuera: '✕', curso: '…' }; const NOM = { dentro: 'Dentro', limite: 'Al límite', fuera: 'Fuera', curso: 'En curso' };
    const sello = (p) => (p ? h('em', { class: 'rv rv-' + p.estado, title: `Parámetro: ${p.fuente}` }, `${ICO[p.estado]} ${NOM[p.estado]}`) : null);
    const dato = (t, v, sub, cls, ayuda, p) => h('div', { class: 'rk' + (cls ? ' ' + cls : ''), title: ayuda || null }, h('span', null, t), h('b', null, v), p ? h('small', null, sello(p), ' ', p.texto) : null, sub ? h('small', null, sub) : null);
    const grupo = (t, ...ds) => h('div', { class: 'rent-grupo' }, h('h3', null, t), h('div', { class: 'rent-kpis' }, ds));
    function cifras(g, tienda) {
      const k = g.kpis, P = g.parametros;
      const guiasTxt = (x, uno, varios) => `${num(x)} ${x === 1 ? uno : varios}`;
      return h('section', { class: 'panel rent-panel' },
        h('div', { class: 'rent-hero' },
          h('div', { class: 'rent-real ' + signo(k.utilidad) }, h('span', null, tienda ? `Rentabilidad real de ${nomMes(datos.mes)}` : 'Ganancia real del mes'), h('b', null, cop(k.utilidad)),
            h('small', null, 'Solo lo que ya se entregó')),
          h('div', { class: 'rent-cuenta' }, [['Ventas entregadas', k.ventas, ''], ['Producto', k.proveedor, '−'], ['Fletes', k.flete, '−'], ['Devoluciones', k.cobro_devolucion, '−'], ['Pauta', k.pauta, '−']].map(([a, b, c]) => h('div', null, h('span', null, a), h('b', null, `${c} ${cop(b)}`.trim())))),
          h('div', { class: 'rent-real rent-si ' + signo(k.si_entregan) }, h('span', null, k.camino ? `Si se ${k.camino === 1 ? 'entrega la guía' : `entregan las ${num(k.camino)} guías`} en camino` : 'Sin guías en camino'), h('b', null, cop(k.si_entregan)),
            h('small', null, k.camino ? `Suma ${cop(k.ganancia_camino)} que aún no han entrado` : 'Es la cifra final del mes'))),
        k.pauta ? grupo('Costo por venta',
          dato('CPA Meta', cop(k.cpa_meta), `${num(k.compras_meta)} compras en Meta`, '', 'Pauta ÷ compras que reporta Meta', P.cpa_meta),
          dato('CPA guías', cop(k.cpa_guia), guiasTxt(k.guias, 'guía', 'guías'), '', 'Pauta ÷ guías despachadas. Los mentores no dan un tope para este.'),
          dato('CPA real', cop(k.cpa_real), guiasTxt(k.entregados, 'entregada', 'entregadas'), '', 'Pauta ÷ guías entregadas', P.cpa_real),
          dato('ROAS de la semana', dec(k.roas_semana), k.pauta_semana ? 'últimos 7 días cerrados' : 'sin pauta en los últimos 7 días', '', 'Valor de las compras que reporta Meta ÷ pauta', P.roas_semana),
          dato('ROAS del mes', dec(k.roas), k.valor_meta != null ? `Meta reporta ${cop(k.valor_meta)}` : null, '', null, P.roas),
          dato('Invertido en pauta', cop(k.pauta), k.ventas ? `${dec((k.pauta / k.ventas) * 100)} % de lo entregado` : null)) : null,
        k.pedidos ? [grupo('Guías',
          dato('Entregadas', num(k.entregados), `${num(k.unidades_entregadas)} unidades`, 'ok'), dato('En camino', num(k.camino), 'despachadas, sin cerrar'), dato('Devueltas', num(k.devueltos), k.cobro_devolucion ? `costaron ${cop(k.cobro_devolucion)}` : null, k.devueltos ? 'mal' : ''),
          dato('Canceladas', num(k.cancelados), 'no salieron'), dato('Por despachar', num(k.pendientes), 'aún sin guía'), dato('Pedidos', num(k.pedidos), k.repetidas ? `sin contar ${num(k.repetidas)} ${k.repetidas === 1 ? 'orden repetida' : 'órdenes repetidas'}` : `${num(k.unidades)} unidades`, '', 'Un cliente con varias órdenes del mismo producto en estados distintos cuenta una sola vez.')),
        tienda || k.pauta ? grupo('Tasas',
          dato('Efectividad', pct(k.efectividad), 'entregadas ÷ guías', '', null, P.efectividad), dato('Devolución', pct(k.devolucion), 'devueltas ÷ guías', '', null, P.devolucion),
          dato('Cancelación', pct(k.cancelacion), 'canceladas ÷ pedidos', '', null, P.cancelacion), dato('Confirmación', pct(k.confirmacion), 'guías ÷ pedidos'),
          dato('Deja por unidad', cop(k.utilidad_unidad), 'ganancia real ÷ entregadas', '', null, k.pauta ? P.utilidad_unidad : null),
          k.pauta ? dato('Flujo de caja', k.caja_conocida ? (k.dias_caja_baja ? `${num(k.dias_caja_baja)} ${k.dias_caja_baja === 1 ? 'día' : 'días'} corto` : 'Cubre') : 'Por saber', 'entregas contra pauta diaria', '', null, P.caja) : null) : null] : null);
    }
    // Hilo de acción: qué hacer y de qué mentor o regla sale
    function hilo(lista) {
      if (!lista.length) return null;
      return h('section', { class: 'panel rent-panel' }, h('h3', null, 'Qué hacer ahora'), h('ul', { class: 'rent-sen' }, lista.map(([p, a]) => h('li', { class: a.nivel }, h('i', { 'aria-hidden': 'true' }, { ok: '✓', ojo: '!', mal: '✕' }[a.nivel]),
        h('div', null, h('b', null, p ? `${p}: ${a.que.charAt(0).toLowerCase()}${a.que.slice(1)}` : a.que), h('span', null, a.porque), h('small', null, `Fuente: ${a.fuente}`))))));
    }
    // Mismo orden del «Estado de resultados» de los Excel de Rentabilidad del dueño
    function estadoResultados(g) {
      const k = g.kpis; if (!k.pedidos && !k.pauta) return null; const bruta = k.ventas - k.proveedor;
      const fila = (t, v, cls) => h('tr', { class: cls || null }, h('th', { scope: 'row' }, t), h('td', null, cop(v)), h('td', null, k.ventas ? `${dec((v / k.ventas) * 100)} %` : '—'));
      return h('section', { class: 'panel rent-panel' }, h('h3', null, 'Estado de resultados'), h('table', { class: 'rent-pyg' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Concepto'), h('th', { scope: 'col' }, 'Valor'), h('th', { scope: 'col' }, '% de ventas'))),
        h('tbody', null, fila('Ventas entregadas', k.ventas, 'tot'), fila('Costo de mercancía', k.proveedor), fila('Utilidad bruta', bruta, 'tot'), fila('Fletes entregados', k.flete), fila('Fletes devolución', k.cobro_devolucion), fila('Facebook Ads', k.pauta),
          fila('Utilidad', k.utilidad, 'tot ' + signo(k.utilidad)))),
        h('p', { class: 'muted rg-nota' }, 'Mismo método de tus archivos de Rentabilidad: solo cuenta lo entregado, y las devoluciones se cobran con el flete de la guía. No incluye apps.'));
    }
    const caj = (f) => (d) => (d.caja && d.caja.conocida ? f(d.caja) : null);
    const CPA_DIA = (d) => (d.cpa_meta != null ? cop(d.cpa_meta) : d.pauta ? 'sin compras' : '—');
    const COLS = [
      ['Control del CPA', [['Invertido', 'pauta', cop], ['Compras', 'compras_meta', num], ['CPA del día', 'cpa', null], ['CPA del mes', 'acum', null]]],
      ['Según Tomás', [['Qué hacer', 'hacer', null]]],
      ['Flujo de caja', [['Entró', caj((c) => c.entra), cop], ['Salió', caj((c) => c.pauta + c.devoluciones), cop], ['Quedó', caj((c) => c.neto), cop, 1]]],
      ['Pedidos', [['Entraron', 'pedidos', num], ['Unid.', 'unidades', num], ['Con guía', 'guias', num], ['Entreg.', 'entregados', num]]],
      ['Más costos', [['ROAS', 'roas', dec], ['CPA guías', 'cpa_guia', cop], ['CPA real', 'cpa_real', cop]]],
      ['Ganancia', [['Real', 'utilidad', cop, 1], ['Si se entregan', 'si_entregan', cop, 1]]],
    ];
    function tablaDias(g) {
      const val = (d, k) => (typeof k === 'function' ? k(d) : d[k]);
      const celdas = (d) => COLS.flatMap(([, cs]) => cs.map(([, k, f, gan], i) => {
        if (k === 'cpa') { const v = d.veredicto; return h('td', null, v ? h('em', { class: 'rv rv-' + v.estado, title: v.texto }, `${ICO[v.estado]} ${CPA_DIA(d)}`) : '—'); }
        if (k === 'acum') return h('td', null, d.acum ? h('em', { class: 'rv rv-' + d.acum, title: 'Toda la pauta del mes hasta ese día ÷ todas las compras' }, `${ICO[d.acum]} ${d.cpa_acum == null ? 'sin compras' : cop(d.cpa_acum)}`) : '—');
        if (k === 'hacer') { const l = [].concat(d.hacer || []); return h('td', { class: 'sep rent-ver' }, l.length ? l.map((v) => h('em', { class: 'rv rv-' + v.estado, title: v.porque }, `${ICO[v.estado]} ${v.producto && v.estado !== 'curso' ? v.producto + ': ' + v.texto.charAt(0).toLowerCase() + v.texto.slice(1) : v.texto}`)) : '—'); }
        const x = val(d, k); return h('td', { class: (i ? '' : 'sep ') + (gan && x ? signo(x) : '') }, f(x));
      }));
      const con = g.dias.filter((d) => d.caja && d.caja.conocida); const todos = con.length === g.dias.length; const suma = (k) => g.dias.reduce((a, d) => a + d.caja[k], 0); const p = g.parametros.cpa_meta;
      const total = { ...g.kpis, veredicto: p ? { estado: p.estado, texto: `Mes: ${p.texto}` } : null, cpa_acum: g.kpis.cpa_meta, acum: p ? p.estado : null, caja: todos && g.dias.length ? { conocida: true, entra: suma('entra'), pauta: suma('pauta'), devoluciones: suma('devoluciones'), neto: suma('neto') } : null };
      const base = datos.base.cpa_base, be = n(g.breakeven); const zona = (e, t, x) => h('li', null, h('em', { class: 'rv rv-' + e }, `${ICO[e]} ${t}`), h('span', null, x));
      return h('section', { class: 'panel rent-panel' }, h('h3', null, 'Cuadro diario'),
        g.kpis.pauta ? h('ul', { class: 'rent-zonas' }, zona('dentro', `Hasta ${cop(base)}`, 'La meta del mes. Aquí se puede subir presupuesto.'),
          be != null && be > base ? zona('limite', `De ${cop(base)} a ${cop(be)}`, 'Todavía gana, pero poco. Dejar correr sin subir.') : null,
          zona('fuera', `Más de ${cop(be != null && be > base ? be : base)}`, 'Pasó el breakeven: cada venta deja pérdida.')) : null,
        h('div', { class: 'rent-tabla', tabindex: '0', role: 'region', 'aria-label': 'Cuadro diario' }, h('table', null,
          h('thead', null, h('tr', null, h('th', { rowspan: 2, scope: 'col' }, 'Día'), COLS.map(([t, cs]) => h('th', { colspan: cs.length, class: 'grupo sep' }, t))), h('tr', null, COLS.flatMap(([, cs]) => cs.map(([t], i) => h('th', { scope: 'col', class: i ? null : 'sep' }, t))))),
          h('tbody', null, [...g.dias].reverse().map((d) => h('tr', null, h('th', { scope: 'row' }, dm(d.dia), d.dia === datos.hoy ? h('small', null, ' hoy') : null), celdas(d)))),
          h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Total'), celdas(total))))),
        h('p', { class: 'muted rg-nota' }, 'Pedidos, pauta y ganancia van por el día en que entró el pedido. El flujo de caja va por el día en que se movió la plata: entra lo que Dropi te deja por cada entrega; salen la pauta y los fletes de devolución.'),
        g.kpis.pauta ? h('p', { class: 'muted rg-nota' }, h('b', null, 'Cuándo se actúa (Tomás): '), `por el CPA del mes, no por un día caro. Se apaga con 2 días seguidos sin vender, con el CPA del mes por encima de ${cop(25000)} o del breakeven, o si nunca vendió y llegó al tope. Se pausa con 3 días seguidos entrando menos por entregas que la pauta; eso se mira desde el quinto día.`) : null,
        todos ? null : h('p', { class: 'muted rg-nota' }, h('b', null, 'Flujo de caja sin completar: '), `Dropi no entrega por su conexión la fecha en que se entregó cada guía. Sube el reporte de órdenes y se llenan los días anteriores; desde el ${fmtDia(datos.base.caja_desde)} se llena solo.`));
    }
    // Pedido por pedido, para poder revisar cualquier cuenta
    function tablaOrdenes(p) {
      if (!p.ordenes.length) return null; const una = p.ordenes.length <= 3;
      const est = { entregado: 'ok', devuelto: 'mal' };
      return h('details', { class: 'panel rent-panel rent-ord', open: una || null }, h('summary', null, `Cuenta de cada pedido (${p.ordenes.length})`),
        h('div', { class: 'rent-tabla', tabindex: '0', role: 'region', 'aria-label': 'Cuenta de cada pedido' }, h('table', null,
          h('thead', null, h('tr', null, ['Día', 'Orden', 'Estado', 'Unid.', 'Venta', 'Producto', 'Flete', 'Deja'].map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', null, p.ordenes.map((o) => h('tr', { class: o.repetida ? 'rep' : null }, h('th', { scope: 'row' }, dm(o.dia)), h('td', null, o.id), h('td', null, o.estado.toLowerCase(), o.sin_recaudo ? ' · sin recaudo' : '', o.repetida ? ' · repetida' : ''), h('td', null, num(o.unidades)), h('td', null, cop(o.total)),
            h('td', null, cop(o.proveedor)), h('td', null, cop(o.flete), o.estimado ? '*' : ''), h('td', { class: est[o.clase] || '' }, o.clase === 'devuelto' ? cop(-o.flete) : o.clase === 'cancelado' ? cop(0) : cop(o.ganancia))))))),
        h('p', { class: 'muted rg-nota' }, 'Deja = venta − producto − flete, antes de la pauta. Lo que sigue en camino solo entra a la ganancia cuando se entrega.', p.ordenes.some((o) => o.estimado) ? ' * Flete promedio de tus guías iguales y costo del catálogo; el reporte de Dropi los deja exactos.' : ''));
    }
    function mejorDia(g) {
      const c = DIAS.map((t, i) => { const l = g.dias.filter((d) => d.dia < datos.hoy && new Date(d.dia + 'T12:00:00Z').getUTCDay() === i); const p = l.reduce((a, d) => a + d.pedidos, 0), m = l.reduce((a, d) => a + d.pauta, 0); return { t, prom: l.length ? p / l.length : 0, cpa: p && m ? m / p : null }; });
      const orden = [...c.slice(1), c[0]]; const mx = Math.max(...c.map((x) => x.prom)); if (!mx) return null;
      return h('section', { class: 'panel rent-panel' }, h('h3', null, 'Mejor día de la semana'), h('p', { class: 'muted rg-nota' }, 'Pedidos promedio por día y CPA de pedidos.'),
        h('div', { class: 'rent-sem' }, orden.map((x) => h('div', null, h('span', null, x.t), h('i', null, h('u', { style: { width: `${(x.prom / mx) * 100}%` } })), h('b', null, dec(x.prom)), h('small', null, x.cpa ? cop(x.cpa) : '—')))));
    }

    // ---------- Productos ----------
    const titulo = (p) => p.marca || p.nombre;
    function tarjetaProd(p) {
      const k = p.kpis; const P = p.parametros; const aparte = p.tipo === 'aparte'; const fuera = Object.values(P).filter((x) => x.estado === 'fuera').length;
      const espera = aparte && !k.entregados && k.camino; const gan = espera ? k.si_entregan : k.utilidad;
      const f = (t, v, par) => h('div', { class: par ? 'rpv-' + par.estado : null, title: par ? `${NOM[par.estado]}: ${par.texto} (${par.fuente})` : null }, h('span', null, t), h('b', null, v, par && par.estado !== 'curso' ? h('i', { 'aria-label': NOM[par.estado] }, ' ' + ICO[par.estado]) : null));
      const vivas = p.ordenes.filter((o) => o.clase !== 'cancelado' && o.clase !== 'devuelto' && !o.repetida); const tot = (x) => vivas.reduce((a, o) => a + (o[x] || 0), 0);
      return h('button', { type: 'button', class: 'rent-prod', onclick: () => abrirProducto(p.clave) },
        h('div', { class: 'rp-cab' }, imagen(p.imagen_url, ''), h('div', null, h('strong', null, titulo(p)), p.marca && p.producto_id ? h('small', null, p.nombre) : null,
          h('div', { class: 'rp-pills' }, h('span', { class: 'pill ' + (p.pauta_activa ? 'pill-ok' : '') }, p.pauta_activa ? 'Con pauta' : aparte ? 'Pedido aparte' : 'Pauta apagada'), !aparte && fuera ? h('span', { class: 'pill pill-mal' }, `✕ ${fuera} fuera del parámetro`) : null)),
          h('div', { class: 'rp-gan ' + signo(gan) }, h('small', null, espera ? 'Si se entrega' : 'Ganancia real'), h('b', null, cop(gan)))),
        aparte ? h('div', { class: 'rp-datos' }, f('Venta', cop(tot('total'))), f('Producto', cop(tot('proveedor'))), f('Flete', cop(tot('flete'))), f('Estado', k.camino ? `${num(k.camino)} en camino` : `${num(k.entregados)} ${k.entregados === 1 ? 'entregado' : 'entregados'}`))
          : h('div', { class: 'rp-datos' }, f('CPA Meta', cop(k.cpa_meta), P.cpa_meta), f('CPA guías', cop(k.cpa_guia)), f('CPA real', cop(k.cpa_real), P.cpa_real), f('ROAS mes', dec(k.roas), P.roas), f('Entregadas', num(k.entregados)), f('En camino', num(k.camino)), f('Devueltas', num(k.devueltos)), f('Efectividad', pct(k.efectividad), P.efectividad),
            f('Invertido', cop(k.pauta)), f('Unidades', num(k.unidades)), f('Cancelación', pct(k.cancelacion), P.cancelacion), f('Si se entregan', cop(k.si_entregan))),
        h('span', { class: 'rp-ver' }, aparte ? 'Ver la cuenta' : 'Ver control diario'));
    }
    function pintarProducto() {
      const p = datos.productos.find((x) => x.clave === abierto); if (!p) { dlg.close(); return; } const aparte = p.tipo === 'aparte';
      vaciar(cuerpoDlg, h('div', { class: 'rp-top' }, imagen(p.imagen_url, ''), h('div', null, h('h2', null, titulo(p)), h('p', { class: 'muted' }, [p.marca && p.producto_id ? p.nombre : null, p.producto_id ? `ID ${p.producto_id}` : 'Campaña sin enlazar a un producto de Dropi', p.breakeven != null && !aparte ? `breakeven ${cop(p.breakeven)} (${p.breakeven_fuente})` : null, nomMes(datos.mes)].filter(Boolean).join(' · ')))),
        h('div', { class: 'rent-pila' }, cifras(p, false), hilo(p.acciones.map((a) => [null, a])), aparte ? tablaOrdenes(p) : [tablaDias(p), bloqueGrafica(p), tablaOrdenes(p)], h('div', { class: 'rent-dos' }, estadoResultados(p), aparte ? null : mejorDia(p)),
          p.campanas.length ? h('details', { class: 'lista-det' }, h('summary', null, `Campañas de Meta (${p.campanas.length})`), h('ul', null, p.campanas.map((c) => h('li', null, c)))) : null));
    }
    function abrirProducto(clave) { abierto = clave; pintarProducto(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }

    // Reporte de órdenes de Dropi: el motor solo guarda costo, flete y fecha de cierre de cada guía, nada del comprador
    async function subirReporte(archivos) {
      for (const a of archivos) {
        try {
          const r = await fetch(BASE + '/api/rentabilidad/importar', { method: 'POST', body: a }); const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.mensaje || j.error || 'No se pudo leer el archivo.');
          aviso(`Listo: costo, flete y fecha de entrega reales en ${num(j.actualizados)} pedidos.${j.sin_pedido ? ` ${num(j.sin_pedido)} del archivo son de un mes que aún no has traído.` : ''}`, 'ok');
        } catch (e) { aviso(e.message || 'No se pudo subir el archivo.', 'error'); }
      }
      cargar();
    }
    function pintar() {
      const r = datos, q = r.calidad, act = r.actualizado; const de = (x) => r.productos.filter((p) => p.tipo === x); const pauta = de('pauta'), aparte = de('aparte'), test = de('testeo');
      const exc = Object.entries(q.excluidos || {}).map(([k, v]) => `${v} ${k}`).join(', ');
      if (!r.tienda.kpis.pedidos && !r.tienda.kpis.pauta) { vaciar(cont, vacio(`Sin datos de ${nomMes(r.mes)}`, 'Toca «Actualizar ahora» para traer los pedidos de Dropi y la pauta de Meta de ese mes.')); return; }
      const seccion = (t, sub, l) => (l.length ? h('section', { class: 'rent-seccion' }, h('div', { class: 'res-head' }, h('h2', null, t), sub ? h('p', { class: 'muted' }, sub) : null), h('div', { class: 'rent-prods' }, l.map(tarjetaProd))) : null);
      const suma = (l, k) => l.reduce((a, p) => a + p.kpis[k], 0);
      vaciar(cont, h('div', { class: 'rent-pila' },
        h('p', { class: 'muted rent-act' }, `Pedidos de Dropi: ${act.dropi ? fmtFechaHora(act.dropi) : 'sin leer'} · Pauta de Meta: ${act.meta ? fmtFechaHora(act.meta) : 'sin leer'}`, q.sin_recaudo ? ` · Incluye ${q.sin_recaudo} ventas sin recaudo` : '', exc ? ` · No se cuentan: ${exc}` : ''),
        q.estimadas ? h('div', { class: 'aviso-suave' }, h('b', null, 'Costo y flete aún no exactos'), ` en ${num(q.estimadas)} de ${num(q.guias)} guías: uso el costo del catálogo y el flete real promedio de tus guías iguales. Ventas, estados y pauta sí son exactos. Sube el reporte de órdenes de Dropi (Excel) y queda exacto.`, q.sin_costo ? ` Hay ${num(q.sin_costo)} guías sin costo en el catálogo: su ganancia sale inflada.` : '') : h('p', { class: 'muted rent-act' }, '✓ Costo y flete reales en todas las guías, tomados del reporte de Dropi.'),
        cifras(r.tienda, true), hilo(pauta.flatMap((p) => p.acciones.map((a) => [titulo(p), a]))), tablaDias(r.tienda), bloqueGrafica(r.tienda),
        seccion('Productos con pauta', null, pauta),
        seccion('Pedidos aparte, sin pauta', aparte.length ? `Dejan ${cop(suma(aparte, 'utilidad'))} entregados${suma(aparte, 'camino') ? ` y ${cop(suma(aparte, 'ganancia_camino'))} más si se entrega lo que va en camino` : ''}.` : null, aparte),
        test.length ? h('section', { class: 'panel rent-panel' }, h('h3', null, `Testeos sin venta: ${cop(-suma(test, 'pauta'))}`), h('p', { class: 'muted rg-nota' }, 'Esta pauta ya está restada en la rentabilidad del mes.'),
          h('ul', { class: 'rent-test' }, test.map((p) => h('li', null, h('b', null, titulo(p)), h('span', { class: 'mal' }, cop(-p.kpis.pauta)), p.acciones.map((a) => h('small', null, `${a.que}. ${a.porque} (${a.fuente})`)))))) : null,
        h('div', { class: 'rent-dos' }, estadoResultados(r.tienda), mejorDia(r.tienda))));
      if (dlg.open && abierto) pintarProducto();
    }
    function montar(root) {
      ctl = controlTrabajo({ clave: 'rentabilidad', ruta: '/api/rentabilidad/actualizar', texto: 'Actualizar ahora', trabajando: 'Leyendo pedidos de Dropi y pauta de Meta Ads (solo lectura)', cuerpo: () => ({ mes }),
        alTerminar: () => { aviso('Rentabilidad actualizada.', 'ok'); if (S.tab === 'rentabilidad') cargar(); else if (S.vistas.rentabilidad) S.vistas.rentabilidad.sucia = true; } });
      const ops = []; let [a, m] = mes.split('-').map(Number); while (ops.length < 12) { ops.push(`${a}-${String(m).padStart(2, '0')}`); if (!--m) { m = 12; a--; } }
      selMes = h('select', { 'aria-label': 'Mes', class: 'rent-mes', onchange: () => { mes = selMes.value; if (dlg.open) dlg.close(); cargar(); } }, ops.map((o) => h('option', { value: o }, nomMes(o))));
      cont = h('div');
      const arch = h('input', { type: 'file', accept: '.xlsx', multiple: true, hidden: true, 'aria-label': 'Reporte de órdenes de Dropi', onchange: () => { const l = [...arch.files]; arch.value = ''; if (l.length) subirReporte(l); } });
      const btnXls = h('button', { type: 'button', class: 'btn', title: 'Reporte de órdenes de Dropi en Excel: pone el costo, el flete y la fecha de entrega reales de cada guía', onclick: () => arch.click() }, 'Subir reporte de Dropi');
      root.append(h('div', { class: 'view-head' }, h('div', null, h('h1', null, 'Rentabilidad'), h('p', null, 'Lo que de verdad deja la tienda y cada producto, día por día. Se llena sola: Dropi cada hora y Meta Ads en la mañana y en la noche.')),
        h('div', { class: 'rent-acc' }, selMes, btnXls, arch, ctl.btn)), ctl.prog, cont);
    }
    async function cargar() {
      if (ctrl) ctrl.abort(); ctrl = new AbortController(); const mi = ctrl;
      if (!datos || datos.mes !== mes) vaciar(cont, h('div', { class: 'skel', style: { height: '260px' } }));
      let r;
      try { r = await api('GET', '/api/rentabilidad', { query: { mes }, signal: mi.signal, timeout: 60000 }); } catch (e) {
        if (mi.signal.aborted) return;
        vaciar(cont, vacio('No se pudo cargar la rentabilidad', noExiste(e) ? 'Reinicia el motor (Iniciar.bat) para que cargue la versión nueva.' : (errorTexto(e) || 'El motor está ocupado.'), h('button', { type: 'button', class: 'btn', onclick: cargar }, 'Reintentar'))); return;
      }
      if (mi.signal.aborted) return; datos = r; pintar();
    }
    return { montar, cargar };
  })();

  // ================= Registro de vistas =================
  const VISTAS = { inicio: Inicio, buscar: Buscador, analizados: Analizados, testeados: Testeados, tiendas: Tiendas, rentabilidad: Rentabilidad };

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
      if (u) abrirFuera(u); else aviso('El motor abrió la página de Dropi en tu navegador.');
    } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
  });
  $('#btn-novedades').addEventListener('click', buscarNovedades);
  $('#btn-actualizar').addEventListener('click', actualizarCatalogo);
  $('#btn-pausar').addEventListener('click', async () => {
    try { await api('POST', '/api/sync/pausar'); aviso('Actualización en pausa. Seguirá desde donde quedó.'); setTimeout(sondear, 600); } catch (e) { const m = errorTexto(e); if (m) aviso(m, 'error'); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sondear(); });

  // ================= Arranque =================
  S.tab = tabDeHash() || 'inicio'; // al abrir sin pestaña, siempre Inicio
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
