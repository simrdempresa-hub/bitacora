/* Datos de ejemplo para probar la bitácora sin el motor. Solo se carga con ?demo=1.
   Imita el contrato de E:\SPEC.md (rutas /api/...). Nada de esto sale a internet. */
'use strict';
(() => {
  // Generador pseudoaleatorio con semilla (resultados estables entre recargas)
  let semilla = 20261212;
  const rnd = () => { semilla = (semilla * 1664525 + 1013904223) % 4294967296; return semilla / 4294967296; };
  const ent = (a, b) => Math.floor(a + rnd() * (b - a + 1));
  const elegir = (arr) => arr[Math.floor(rnd() * arr.length)];

  const BASES = [
    ['Masajeador de cuello eléctrico', '💆', 'Salud y belleza'], ['Pistola de masaje muscular', '🔫', 'Salud y belleza'],
    ['Lámpara de luna 3D', '🌕', 'Hogar'], ['Cepillo alisador 3 en 1', '💇', 'Salud y belleza'],
    ['Organizador de maquillaje giratorio', '💄', 'Hogar'], ['Mini proyector portátil', '📽️', 'Tecnología'],
    ['Humidificador volcán', '🌋', 'Hogar'], ['Faja reductora colombiana', '🩱', 'Moda'],
    ['Audífonos inalámbricos bluetooth', '🎧', 'Tecnología'], ['Corrector de postura', '🧍', 'Salud y belleza'],
    ['Botella motivacional 2 litros', '🧴', 'Deportes'], ['Rodillo facial de jade', '🟢', 'Salud y belleza'],
    ['Cámara de seguridad wifi 360', '📷', 'Tecnología'], ['Freidora de aire 5 L', '🍟', 'Cocina'],
    ['Reloj inteligente deportivo', '⌚', 'Tecnología'], ['Aspiradora portátil para carro', '🚗', 'Herramientas'],
    ['Kit de uñas acrílicas', '💅', 'Salud y belleza'], ['Soporte de celular para carro', '📱', 'Tecnología'],
    ['Cojín ortopédico lumbar', '🛋️', 'Hogar'], ['Termo inteligente con temperatura', '🌡️', 'Cocina'],
    ['Juguete mordedor para perro', '🐶', 'Mascotas'], ['Set de cuchillos de cocina', '🔪', 'Cocina'],
    ['Lonchera eléctrica', '🍱', 'Cocina'], ['Tapete de yoga antideslizante', '🧘', 'Deportes'],
    ['Peluche de aguacate', '🥑', 'Juguetería'], ['Bloques magnéticos para niños', '🧲', 'Juguetería'],
    ['Taladro inalámbrico 21 V', '🛠️', 'Herramientas'], ['Gel lubricante íntimo', '💗', 'Sex Shop'],
    ['Mopa giratoria 360', '🧹', 'Hogar'], ['Bomba de leche eléctrica', '🍼', 'Bebé'],
  ];
  const ERRATAS = { 'Masajeador de cuello eléctrico': 'Masajeadro cuello electrico', 'Audífonos inalámbricos bluetooth': 'Audifonos inalanbricos', 'Mopa giratoria 360': 'Trapero giratorio 360' };
  const COLORES = ['#fde68a', '#bfdbfe', '#fecaca', '#bbf7d0', '#ddd6fe', '#fbcfe8', '#c7d2fe', '#fed7aa'];
  const foto = (emoji, color, variante = 0) => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${color}"/>` +
    `<circle cx="${100 + variante * 18}" cy="${100 - variante * 10}" r="${70 - variante * 6}" fill="#ffffff" opacity=".55"/>` +
    `<text x="100" y="128" font-size="84" text-anchor="middle">${emoji}</text></svg>`);

  const HOY = new Date();
  const diaStr = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d);
  const haceDias = (n) => new Date(HOY.getTime() - n * 86400000);

  // Proveedores
  const PROVS = Array.from({ length: 42 }, (_, i) => ({ id: 325600 + i * 17, insignia: null, nombre: null }));
  PROVS[0].insignia = 'premium'; PROVS[0].nombre = 'Importadora La 14';
  PROVS[1].insignia = 'verificado'; PROVS[2].insignia = 'exclusivo'; PROVS[2].nombre = 'Exclusivos Medellín';
  PROVS[5].insignia = 'premium'; PROVS[8].insignia = 'verificado';
  const insigniaDe = (pid) => (PROVS.find((p) => p.id === pid) || {}).insignia || null;

  // Productos
  const PRODS = [];
  let id = 2260000;
  BASES.forEach(([nombre, emoji, cat], bi) => {
    const copias = ent(1, 7); // cuántos proveedores venden la misma foto
    const costoBase = ent(99, 899) * 100;
    for (let c = 0; c < copias; c++) {
      id += ent(37, 400);
      const prov = elegir(PROVS).id;
      const costo = Math.round((costoBase * (0.9 + rnd() * 0.25)) / 100) * 100;
      const variantes = Array.from({ length: ent(1, 4) }, (_, vi) => ({
        id: id * 10 + vi, sku: String(ent(1000, 99999)).padStart(5, '0'), stock: ent(0, 400),
        costo, sugerido: Math.round((costo * (1.8 + rnd() * 0.7)) / 1000) * 1000 - 100,
        atributos: [{ nombre: 'COLOR', valor: elegir(['NEGRO', 'BLANCO', 'ROSADO', 'AZUL', 'VERDE']) }],
      }));
      const stock = variantes.reduce((a, v) => a + v.stock, 0) + (rnd() < 0.5 ? ent(0, 900) : 0);
      const dias = ent(0, 7);
      const historial = [];
      let st = stock + ent(50, 600), co = costo + ent(-3, 6) * 500;
      for (let d = 29; d >= 0; d--) {
        historial.push({ dia: diaStr(haceDias(d)), stock: d === 0 ? stock : st, costo: d === 0 ? costo : co });
        st = Math.max(stock, st - (rnd() < dias / 7 ? ent(0, 40) : ent(-10, 5)));
        if (rnd() < 0.08) co = Math.max(costo, co - 500);
      }
      const primera = haceDias(rnd() < 0.12 ? rnd() * 2.5 : ent(5, 400));
      const nombreFinal = c === 1 && ERRATAS[nombre] ? ERRATAS[nombre].toUpperCase() : (c % 2 ? nombre.toUpperCase() : nombre);
      PRODS.push({
        id, nombre: nombreFinal, sku: String(ent(1000, 99999)).padStart(5, '0'), costo,
        sugerido: Math.max(...variantes.map((v) => v.sugerido)), stock, proveedor_id: prov,
        categorias: [cat], imagen_url: foto(emoji, COLORES[bi % COLORES.length]),
        galeria: [0, 1, 2].map((v) => foto(emoji, COLORES[(bi + v) % COLORES.length], v)),
        n_variantes: variantes.length, variantes, historial, grupo: bi,
        primera_vez: primera.toISOString(), es_nuevo: (HOY - primera) < 72 * 3600000,
        mov7: dias * ent(3, 30), dias_bajando_7: dias,
        cambio30: costo - historial[0].costo, cambio30_pct: Math.round(((costo - historial[0].costo) / historial[0].costo) * 1000) / 10,
        anuncios_activos: rnd() < 0.3 ? ent(0, 25) : null,
      });
    }
  });
  // Proveedores por foto
  for (const p of PRODS) {
    const grupo = PRODS.filter((x) => x.grupo === p.grupo);
    p.proveedores_foto = new Set(grupo.map((x) => x.proveedor_id)).size;
    p.proveedores_estimado = p.grupo % 3 === 0;
    p.score = Math.round((p.dias_bajando_7 >= 5 ? 50 : 0) + p.mov7 / 4 + (p.es_nuevo ? 15 : 0) + (p.sugerido / p.costo) * 5 - (p.cambio30 < 0 ? p.cambio30 / 500 : 0));
  }

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
  const SIN = { masajeadora: 'masajeador', relajante: 'masajeador', trapeador: 'trapero', mopa: 'trapero', audifonos: 'audifonos', reloj: 'reloj', smartwatch: 'reloj' };
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const m = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) m[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return m[a.length][b.length];
  }
  function coincide(p, q) {
    if (!q) return true;
    if (/^\d+$/.test(q.trim())) return String(p.id) === q.trim() || p.sku === q.trim();
    const palabras = norm(p.nombre).split(' ').map((w) => SIN[w] || w);
    if (norm(p.nombre).includes('mopa') || norm(p.nombre).includes('trapero')) palabras.push('trapero', 'mopa');
    return norm(q).split(' ').map((w) => SIN[w] || w).every((t) => palabras.some((w) => w.startsWith(t) || (t.length > 3 && lev(w.slice(0, t.length + 1), t) <= (t.length > 6 ? 2 : 1))));
  }
  const resumen = (p) => {
    const { variantes, historial, galeria, grupo, ...r } = p; // eslint-disable-line no-unused-vars
    return { ...r, insignia: insigniaDe(p.proveedor_id), margen: Math.round((p.sugerido / p.costo) * 100) / 100 };
  };
  function filtrar(q, viables) {
    const excl = (q.excluir ?? 'Sex Shop').split(',').map(norm).filter(Boolean);
    const stockMin = q.stock_min != null ? Number(q.stock_min) : 90;
    const ins = q.insignia ? q.insignia.split(',') : null;
    let r = PRODS.filter((p) => coincide(p, q.q || '')
      && !p.categorias.some((c) => excl.includes(norm(c)))
      && (!q.cat || q.cat.split(',').some((c) => p.categorias.includes(c)))
      && (q.sug_min == null || p.sugerido >= Number(q.sug_min))
      && (q.sug_max == null || p.sugerido <= Number(q.sug_max))
      && (q.margen_min == null || (p.sugerido > 0 && ((p.sugerido - p.costo) / p.sugerido) * 100 >= Number(q.margen_min)))
      && (q.nuevos_dias == null || p.es_nuevo)
      && (q.dias_bajando_min == null || p.dias_bajando_7 >= Number(q.dias_bajando_min))
      && (q.mov_min == null || p.mov7 >= Number(q.mov_min))
      && (q.analizado == null || (q.analizado === 'si') === !!(typeof ANAL === 'object' && ANAL && ANAL[p.id]))
      && p.stock >= stockMin
      && (q.costo_min == null || p.costo >= Number(q.costo_min))
      && (q.costo_max == null || p.costo <= Number(q.costo_max))
      && (q.prov_max == null || p.proveedores_foto <= Number(q.prov_max))
      && (!ins || ins.includes(insigniaDe(p.proveedor_id)))
      && (!q.sin_anuncios || !(p.anuncios_activos > 0))
      && (!q.proveedor || String(p.proveedor_id) === q.proveedor)
      && (!q.solo || (q.solo === 'nuevos' ? p.es_nuevo : q.solo === 'movimiento' ? p.mov7 > 0 : q.solo === 'sostenido' ? p.dias_bajando_7 >= 5 : p.cambio30 < 0)));
    const ord = {
      score: (a, b) => b.score - a.score, mov: (a, b) => b.mov7 - a.mov7, nuevo: (a, b) => b.primera_vez.localeCompare(a.primera_vez),
      costo_asc: (a, b) => a.costo - b.costo, costo_desc: (a, b) => b.costo - a.costo, stock: (a, b) => b.stock - a.stock,
      margen: (a, b) => b.sugerido / b.costo - a.sugerido / a.costo, bajada: (a, b) => a.cambio30_pct - b.cambio30_pct,
    }[q.orden || 'score'] || ((a, b) => b.score - a.score);
    r = r.sort(ord);
    void viables;
    return r;
  }
  function pagina(arr, q) {
    const por = Number(q.por || 50), pg = Number(q.pagina || 0);
    return { total: arr.length, items: arr.slice(pg * por, pg * por + por).map(resumen) };
  }

  // Estado del motor simulado
  const ayer = haceDias(1); ayer.setUTCHours(20, 45, 0, 0); // 3:45 p. m. hora Colombia
  const E = {
    ok: true, version: 'demo', ultima_completa: ayer.toISOString(), ultima_novedades: haceDias(0.3).toISOString(),
    total_productos: 261340, activos: 258412, necesita_login: new URLSearchParams(location.search).get('login') === '1',
    sync: { corriendo: false, tipo: null, pagina: 0, productos: 0, eta_min: null, mensaje: null },
    fotos: { procesadas: 81200, total: 258412, corriendo: true },
  };
  function avanzar() {
    if (E.sync.corriendo) {
      E.sync.pagina += 130; E.sync.productos = E.sync.pagina * 100;
      E.sync.eta_min = Math.max(0, Math.round(((2613 - E.sync.pagina) / 80) * 10) / 10);
      if (E.sync.pagina >= 2613) {
        E.sync = { corriendo: false, tipo: null, pagina: 0, productos: 0, eta_min: null, mensaje: null };
        E.ultima_completa = new Date().toISOString();
      }
    }
    if (E.fotos.corriendo) { E.fotos.procesadas = Math.min(E.fotos.total, E.fotos.procesadas + 3100); E.fotos.corriendo = E.fotos.procesadas < E.fotos.total; }
  }

  const SENALES = [
    { id: 1, fecha: diaStr(HOY), fuente: 'stock', titulo: 'Masajeadores de cuello: stock bajando 6 de 7 días', datos: { q: 'masajeador', dias: 6, unidades_7d: 412 } },
    { id: 2, fecha: diaStr(haceDias(1)), fuente: 'anuncios', titulo: 'Lámpara de luna 3D con 7 días de anuncios activos', datos: { producto_ids: PRODS.filter((p) => p.grupo === 2).map((p) => p.id), anunciantes: 4, dias_activo: 7, con_landing: 'sí' } },
    { id: 3, fecha: diaStr(haceDias(2)), fuente: 'anuncios', titulo: 'Corrector de postura: 3 anunciantes nuevos (5 días)', datos: { q: 'corrector postura', dias_activo: 5 } },
  ];
  const LSK = 'bitacora.demo.elegidos';
  let ELEG = (() => { try { return JSON.parse(localStorage.getItem(LSK)) || null; } catch { return null; } })();
  if (!ELEG) {
    const top = PRODS.slice().sort((a, b) => b.score - a.score);
    ELEG = [
      { dia: diaStr(HOY), producto_id: top[0].id, estado: 'por_validar', notas: '', analisis: null },
      { dia: diaStr(HOY), producto_id: top[3].id, estado: 'testear', notas: 'Ángulo: alivio del dolor después del trabajo.', analisis: null },
      { dia: diaStr(haceDias(1)), producto_id: top[5].id, estado: 'vende', notas: 'ROAS 2,8 en la primera semana.', analisis: null },
      { dia: diaStr(haceDias(1)), producto_id: top[7].id, estado: 'descartado', notas: 'Demasiada competencia con landing.', analisis: null },
      { dia: diaStr(haceDias(3)), producto_id: top[9].id, estado: 'en_pauta', notas: '', analisis: null },
    ];
  }
  const guardarEleg = () => { try { localStorage.setItem(LSK, JSON.stringify(ELEG)); } catch { /* */ } };
  // Análisis de ejemplo (v8)
  const LSA = 'bitacora.demo.analisis';
  let ANAL = (() => { try { return JSON.parse(localStorage.getItem(LSA)) || null; } catch { return null; } })();
  if (!ANAL) {
    const top = PRODS.slice().sort((a, b) => b.score - a.score);
    ANAL = {
      [top[0].id]: { autor: 'claude', actualizado: haceDias(0.1).toISOString(), datos: { proveedores_cat: '2', competidores: 'Menos de 2', importar: 'Sí', ticket: 'Bajo', suple_necesidad: 'Sí', necesidad: 'Alivia el dolor de cuello después del trabajo', efecto_wow: 'Sí', anuncio_cautivador: 'Sí', percepcion_valor: 'Sí', catalogo_publico: 'Sí', es_black: 'No', puntuacion: 9, decision: 'Testeo fijo', que_es: 'Masajeador eléctrico de cuello', quien_compra: 'Oficinistas de 25 a 45 años', como_se_vende: 'Video mostrando el alivio inmediato', por_que_compra: 'Dolor de cuello diario', angulos: [{ tipo: 'Dolor', frase: '¿Llegas a casa con el cuello hecho nudos?' }] } },
      [top[3].id]: { autor: 'usuario', actualizado: haceDias(1).toISOString(), datos: { proveedores_cat: '4', competidores: '2 a 5', importar: 'No', ticket: 'Medio', suple_necesidad: 'Sí', efecto_wow: 'No', anuncio_cautivador: 'Sí', percepcion_valor: 'No', catalogo_publico: 'Sí', es_black: 'No', puntuacion: 4, decision: 'No testear' } },
      [top[6].id]: { autor: 'usuario', actualizado: haceDias(2).toISOString(), datos: { efecto_wow: 'mucho, se ve brutal en video', proveedores_cat: '3', competidores: 'Menos de 2', importar: 'Sí', suple_necesidad: 'Sí', anuncio_cautivador: 'Sí', percepcion_valor: 'Sí', es_black: 'No' } },
    };
    if (!ELEG.some((e) => e.estado === 'testeo')) ELEG.push({ dia: diaStr(haceDias(2)), producto_id: top[0].id, estado: 'testeo', notas: '', analisis: null });
  }
  let DEST = null;
  const MARCAS = {}; // v14: marcas "Sí/No es nuevo" (se pierden al recargar)
  const LST = 'bitacora.demo.trabajos';
  const TRABAJOS = (() => { try { return JSON.parse(sessionStorage.getItem(LST)) || {}; } catch { return {}; } })();
  let NTRAB = Object.keys(TRABAJOS).length; let METRICAS = null;
  const guardarTrab = () => { try { sessionStorage.setItem(LST, JSON.stringify(TRABAJOS)); } catch { /* */ } };
  let PED = [{ id: 1, tipo: 'mercado', estado: 'listo', creado: haceDias(0.2).toISOString(), actualizado: haceDias(0.15).toISOString(), nota: '5 productos en Viables por biblioteca de anuncios' }];
  const guardarAnal = () => { try { localStorage.setItem(LSA, JSON.stringify(ANAL)); } catch { /* */ } };

  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const err = (status, msg) => { const e = new Error(msg); e.status = status; return e; };

  window.BitacoraDemo = {
    conectado: new URLSearchParams(location.search).get('offline') !== '1',
    async manejar(metodo, ruta, q, body, form) {
      await espera(ruta === '/api/estado' ? 60 : 180 + Math.random() * 200);
      if (!this.conectado) throw new TypeError('Failed to fetch');
      let m;
      if (ruta === '/api/estado') {
        const qs = new URLSearchParams(location.search);
        if (qs.get('lento') === '1') await espera(3600); // ?lento=1: motor ocupado (USB ámbar)
        avanzar(); return JSON.parse(JSON.stringify(E));
      }
      if (ruta === '/api/sync/completa') {
        if (E.sync.corriendo && E.sync.tipo === 'completa') return { ya_corriendo: true };
        E.sync = { corriendo: true, tipo: 'completa', pagina: 0, productos: 0, eta_min: 33, mensaje: null }; return { iniciado: 'completa' };
      }
      if (ruta === '/api/sync/auto') {
        const hoy = diaStr(new Date(E.ultima_completa)) === diaStr(new Date());
        if (!hoy) { E.sync = { corriendo: true, tipo: 'completa', pagina: 0, productos: 0, eta_min: 33, mensaje: null }; return { iniciado: 'completa' }; }
        return { iniciado: null };
      }
      if (ruta === '/api/sync/novedades') { E.sync = { corriendo: true, tipo: 'novedades', pagina: 2400, productos: 0, eta_min: 1, mensaje: null }; return { iniciado: 'novedades' }; }
      if (ruta === '/api/sync/pausar') { E.sync.corriendo = false; return { ok: true }; }
      if (ruta === '/api/login') return { url: 'https://mcp.dropi.co/login/authorize' };
      if (ruta === '/api/categorias') {
        const c = {}; for (const p of PRODS) for (const x of p.categorias) c[x] = (c[x] || 0) + 1;
        return Object.entries(c).map(([nombre, total]) => ({ nombre, total: total * 1371 }));
      }
      if (ruta === '/api/buscar') return pagina(filtrar(q), q);
      if (ruta === '/api/viables') return pagina(filtrar(q, true), q);
      if (ruta === '/api/buscar_foto') {
        let grupo;
        if (body && body.producto_id) grupo = (PRODS.find((p) => p.id === Number(body.producto_id)) || {}).grupo;
        else grupo = Math.floor(Math.random() * BASES.length);
        void form;
        const base = filtrar({ ...q, q: '' });
        const items = base.map((p) => ({ ...resumen(p), similitud: p.grupo === grupo ? 0.93 + Math.random() * 0.06 : 0.4 + Math.random() * 0.4 }))
          .sort((a, b) => b.similitud - a.similitud).slice(0, 40);
        return { total: items.length, items };
      }
      if ((m = ruta.match(/^\/api\/producto\/(\d+)$/))) {
        const p = PRODS.find((x) => x.id === Number(m[1]));
        if (!p) throw err(404, 'Producto no encontrado');
        return {
          ...resumen(p), galeria: p.galeria, variantes: p.variantes, historial: p.historial,
          misma_foto: PRODS.filter((x) => x.grupo === p.grupo && x.id !== p.id).map(resumen),
          anuncios: p.anuncios_activos != null ? { activos: p.anuncios_activos, con_landing: Math.min(p.anuncios_activos, 2), revisado: haceDias(1).toISOString(), detalle: { anunciantes: 3 } } : null,
          proveedor_nombre: (PROVS.find((x) => x.id === p.proveedor_id) || {}).nombre || null,
        };
      }
      if ((m = ruta.match(/^\/api\/proveedor\/(\d+)$/)) && metodo === 'POST') {
        const p = PROVS.find((x) => x.id === Number(m[1]));
        if (!p) throw err(404, 'Proveedor no encontrado');
        p.insignia = body.insignia || null; p.nombre = body.nombre || null;
        return { ok: true };
      }
      if (ruta === '/api/proveedores') return PROVS.map((p) => ({ ...p, productos: PRODS.filter((x) => x.proveedor_id === p.id).length * 23 }));
      if (ruta === '/api/senales') return SENALES;
      if (ruta === '/api/elegidos' && metodo === 'GET') return ELEG;
      if (ruta === '/api/elegidos' && metodo === 'POST') {
        const i = ELEG.findIndex((e) => e.dia === body.dia && e.producto_id === Number(body.producto_id));
        const reg = { dia: body.dia, producto_id: Number(body.producto_id), estado: body.estado || 'por_validar', notas: body.notas || '', analisis: body.analisis || null };
        if (i >= 0) ELEG[i] = { ...ELEG[i], ...reg }; else ELEG.push(reg);
        guardarEleg(); return { ok: true };
      }
      if ((m = ruta.match(/^\/api\/elegidos\/([\d-]+)\/(\d+)$/)) && metodo === 'DELETE') {
        ELEG = ELEG.filter((e) => !(e.dia === m[1] && e.producto_id === Number(m[2]))); guardarEleg(); return { ok: true };
      }
      // ---- v8: análisis, analizados, testeados (?viejo=1 simula un motor que aún no tiene estas rutas) ----
      const viejo = new URLSearchParams(location.search).get('viejo') === '1';
      if (!viejo && (m = ruta.match(/^\/api\/producto\/(\d+)\/analisis$/))) {
        const id = Number(m[1]);
        if (metodo === 'PUT') { ANAL[id] = { datos: { ...((ANAL[id] || {}).datos || {}), ...(body || {}) }, autor: 'usuario', actualizado: new Date().toISOString() }; guardarAnal(); return { producto_id: id, ...ANAL[id] }; }
        if (!ANAL[id]) throw err(404, 'Sin análisis');
        return { producto_id: id, ...ANAL[id] };
      }
      if (!viejo && (m = ruta.match(/^\/api\/producto\/(\d+)\/testeo$/)) && metodo === 'POST') {
        const id = Number(m[1]); const dia = diaStr(new Date());
        const i = ELEG.findIndex((e) => e.dia === dia && e.producto_id === id);
        if (i >= 0) ELEG[i].estado = 'testeo'; else ELEG.push({ dia, producto_id: id, estado: 'testeo', notas: '', analisis: null });
        guardarEleg(); return ELEG.find((e) => e.dia === dia && e.producto_id === id);
      }
      const prodDe = (id) => { const p = PRODS.find((x) => x.id === Number(id)); return p ? resumen(p) : { id: Number(id), nombre: `Producto ${id}` }; };
      if (!viejo && ruta === '/api/analizados') {
        const ids = Object.keys(ANAL).filter((k) => ANAL[k].autor !== 'claude').sort((a, b) => String(ANAL[b].actualizado).localeCompare(String(ANAL[a].actualizado)));
        const por = Number(q.por || 48), pg = Number(q.pagina || 0);
        return { total: ids.length, items: ids.slice(pg * por, pg * por + por).map((id) => ({ ...prodDe(id), analisis: { producto_id: Number(id), ...ANAL[id] } })) };
      }
      if (!viejo && ruta === '/api/testeados') {
        const top = PRODS.slice().sort((a, b) => b.score - a.score);
        const fila = (p, k) => ({ producto_id: p.id, producto: prodDe(p.id), nombre: p.nombre, imagen_url: resumen(p).imagen_url, precio_proveedor: p.costo,
          precio_venta: Math.ceil((p.costo * 2.6) / 100) * 100, vendio: [14, 3, 0][k] ?? 1, pagos_iniciados: [41, 12, 4][k] ?? 2, gasto: [312000, 145000, 61000][k] ?? 20000,
          primera_fecha: diaStr(haceDias(20 - k * 5)), ultima_fecha: diaStr(haceDias(2 + k)), campanas: [`${p.nombre} ABO 0${k + 1}/12`, `${p.nombre} CBO ESCALA`] });
        const items = METRICAS ? [fila(top[0], 0), fila(top[2], 1), fila(top[5], 2),
          { producto_id: null, clave_producto: 'collar luminoso perro', nombre: 'collar luminoso perro', vendio: 2, pagos_iniciados: 9, gasto: 88000, primera_fecha: diaStr(haceDias(40)), ultima_fecha: diaStr(haceDias(33)), campanas: ['COLLAR LUMINOSO PERRO - Mintaka ABO 01/11', 'Collar luminoso Copia'] }]
          : [fila(top[0], 0)];
        return { total: items.length, items, actualizado: METRICAS };
      }
      // ---- v12: trabajos largos (mercado, métricas) ----
      if (!viejo && (ruta === '/api/ia/mercado' || ruta === '/api/ia/metricas') && metodo === 'POST') {
        if (new URLSearchParams(location.search).get('sinlogin') === '1') { const e = err(503, 'Inicia sesión en la app de Claude de este PC.'); e.codigo = 'falta_login'; throw e; }
        const tipo = ruta.endsWith('mercado') ? 'mercado' : 'metricas';
        const id = 'T' + (++NTRAB);
        TRABAJOS[id] = { tipo, ini: Date.now(), dur: tipo === 'mercado' ? 14000 : 6000 }; guardarTrab();
        return { trabajo_id: id, estado: 'en_cola' };
      }
      if (!viejo && (m = ruta.match(/^\/api\/producto\/(\d+)\/proveedores\/recontar$/)) && metodo === 'POST') {
        const p = PRODS.find((x) => x.id === Number(m[1])); if (!p) throw err(404, 'Producto no encontrado');
        const grupo = PRODS.filter((x) => x.grupo === p.grupo);
        const porProv = new Map(); grupo.forEach((x) => { if (!porProv.has(x.proveedor_id)) porProv.set(x.proveedor_id, x); });
        const fila = (x, i) => { const pv = PROVS.find((y) => y.id === x.proveedor_id) || {}; return { proveedor_id: x.proveedor_id, nombre: pv.nombre, insignia: pv.insignia, producto_id: x.id, nombre_producto: x.nombre, costo: x.costo, stock: x.stock, similitud: x.id === p.id ? 1 : 0.97 - i * 0.04 }; };
        const lista = [...porProv.values()].map(fila);
        const dudosos = lista.length > 2 ? [{ ...lista[lista.length - 1], motivo: 'Mismo precio exacto y misma foto que otro proveedor' }] : [];
        return { total: lista.length - dudosos.length, proveedores: lista.slice(0, lista.length - dudosos.length), dudosos };
      }
      if (!viejo && ruta === '/api/ia/competidores' && metodo === 'POST') {
        const id = 'T' + (++NTRAB);
        TRABAJOS[id] = { tipo: 'competidores', ini: Date.now(), dur: 7000, pid: body && body.producto_id }; guardarTrab();
        return { trabajo_id: id, estado: 'en_cola' };
      }
      if (!viejo && (m = ruta.match(/^\/api\/ia\/trabajo\/(\w+)$/)) && TRABAJOS[m[1]] && TRABAJOS[m[1]].tipo === 'competidores') {
        const t = TRABAJOS[m[1]];
        const pct = Math.min(100, Math.round(((Date.now() - t.ini) / t.dur) * 100));
        if (pct < 100) return { id: m[1], estado: 'corriendo', progreso: pct, mensaje: pct < 50 ? 'Buscando con palabras clave' : 'Clasificando anunciantes' };
        const anunciantes = [
          { nombre: 'Tienda Bienestar CO', destino: 'landing', url: 'https://example.com/producto', desde: diaStr(haceDias(12)) },
          { nombre: 'Ofertas Hogar 24', destino: 'landing', url: 'https://example.com/oferta', desde: diaStr(haceDias(5)) },
          { nombre: 'Variedades Sofi', destino: 'whatsapp', url: 'https://wa.me/570000000', desde: diaStr(haceDias(20)) },
        ];
        if (t.pid && ANAL[t.pid]) { Object.assign(ANAL[t.pid].datos || (ANAL[t.pid].datos = {}), { competidores: 2, competidores_whatsapp: 1, competidores_detalle: anunciantes }); guardarAnal(); }
        return { id: m[1], estado: 'listo', progreso: 100, resultado: { landing: 2, whatsapp: 1, anunciantes } };
      }
      if (!viejo && (m = ruta.match(/^\/api\/ia\/trabajo\/(\w+)$/))) {
        const t = TRABAJOS[m[1]]; if (!t) throw err(404, 'No existe ese trabajo');
        const pct = Math.min(100, Math.round(((Date.now() - t.ini) / t.dur) * 100));
        if (pct < 100) return { id: m[1], estado: 'corriendo', progreso: pct, mensaje: t.tipo === 'mercado' ? (pct < 50 ? 'Revisando la biblioteca de anuncios' : 'Buscando similares en tu catálogo') : 'Leyendo campañas' };
        if (!t.hecho) {
          t.hecho = true; guardarTrab();
          if (t.tipo === 'metricas') METRICAS = new Date().toISOString();
          else {
            const cand = PRODS.filter((p) => p.stock >= 90 && p.proveedores_foto <= 4).slice(0, 3);
            DEST = { dia: diaStr(new Date()), fuente: 'anuncios', items: cand.map((p, i) => ({ producto_id: p.id, orden: i + 1, nota: 'Necesidad validada: anuncios con 9 días' })) };
            cand.forEach((p) => { ANAL[p.id] = { datos: { ...((ANAL[p.id] || {}).datos || {}), que_es: `${p.nombre} para el día a día`, necesidad: 'Resolver una molestia diaria', efecto_wow: 'Sí', anunciante: 'Tienda demo', anuncio_desde: diaStr(haceDias(9)) }, autor: 'claude', actualizado: new Date().toISOString() }; });
            guardarAnal();
          }
        }
        return { id: m[1], estado: 'listo', progreso: 100, resultado: { guardados: t.tipo === 'mercado' ? 3 : 4 } };
      }
      // ---- v9: IA (?sinlogin=1 simula el 503 falta_login), pedidos al agente, novedades ----
      if (!viejo && ruta.startsWith('/api/ia/')) {
        if (new URLSearchParams(location.search).get('sinlogin') === '1' && ruta !== '/api/ia/pedidos' && ruta !== '/api/ia/pedido') { const e = err(503, 'Inicia sesión en la app de Claude de este PC (demo).'); e.codigo = 'falta_login'; throw e; }
        const id = Number(body && body.producto_id);
        const p = PRODS.find((x) => x.id === id) || { nombre: 'Producto' };
        const nombre = String(p.nombre || 'Producto').split(' ').slice(0, 3).join(' ');
        const espera = (ms) => new Promise((r) => setTimeout(r, ms));
        const guardarDatos = (d) => { ANAL[id] = { datos: { ...((ANAL[id] || {}).datos || {}), ...d }, autor: 'claude', actualizado: new Date().toISOString() }; guardarAnal(); return { producto_id: id, ...ANAL[id] }; };
        const DOL = { Beneficio: 'Dolor: perder tiempo', Testimonio: 'Deseo: sentirse acompañado', Comparación: 'Dolor: gastar de más', Validación: 'Deseo: comprar a la segura', Emocional: 'Deseo: cuidar a los suyos' };
        const ang = (tipo, v) => ({ tipo, titulo: `${nombre}™ ${v ? '(versión ' + v + ')' : ''}`.trim(), dolor_deseo: DOL[tipo],
          guion: `¿Te pasa que ${tipo === 'Comparación' ? 'pagas el doble en tienda' : 'no te alcanza el día'}? Con ${nombre}™ lo resuelves en minutos, sin complicarte. Míralo funcionar en el video: así de fácil. Miles en Colombia ya lo usan [VERIFICAR: 7.000].`,
          cta: 'Pídelo hoy con 30 % de descuento, envío gratis y pagas al recibir.' });
        if (ruta === '/api/ia/angulos') { await espera(2500); return guardarDatos({ diferencial: `${nombre}™ resuelve el problema sin instalación y se ve funcionando en segundos: eso lo hace fácil de mostrar en video.`, angulos: ['Beneficio', 'Testimonio', 'Comparación', 'Validación', 'Emocional'].map((t) => ang(t)) }); }
        if (ruta === '/api/ia/angulo') {
          await espera(1500);
          const prev = ((ANAL[id] || {}).datos || {}).angulos || [];
          const v = (prev.filter((a) => a.tipo === body.tipo).length ? 2 + Math.floor(Math.random() * 8) : 0);
          const lista = prev.some((a) => a.tipo === body.tipo) ? prev.map((a) => (a.tipo === body.tipo ? ang(body.tipo, v) : a)) : [...prev, ang(body.tipo)];
          return guardarDatos({ angulos: lista });
        }
        if (ruta === '/api/ia/analizar') { await espera(2500); return guardarDatos({ que_es: `${nombre} para uso diario en casa`, quien_compra: 'Mujeres de 25 a 45 años que cuidan su casa y su familia', como_se_vende: 'Video corto mostrando el antes y el después', por_que_compra: 'Ahorra tiempo y se ve el resultado al instante', necesidad: 'Resolver una molestia diaria sin gastar mucho', efecto_wow: 'Sí', percepcion_valor: 'Sí', suple_necesidad: 'Sí', importar: 'Sí', nombres_comerciales: `${nombre}™ Pro`, palabras_clave: nombre.toLowerCase(), diferencial: 'Se ve funcionando en segundos.' }); }
        if (ruta === '/api/ia/pedido' && metodo === 'POST') {
          PED = PED.filter(Boolean);
          if (!PED.some((x) => x.tipo === body.tipo && (x.estado === 'pendiente' || x.estado === 'en_proceso'))) PED.unshift({ id: PED.length + 1, tipo: body.tipo, estado: 'pendiente', creado: new Date().toISOString(), actualizado: new Date().toISOString(), nota: '' });
          return PED[0];
        }
        if (ruta === '/api/ia/pedidos') return { items: PED.slice(0, 10) };
      }
      if (!viejo && ruta === '/api/destacados') {
        if (metodo === 'PUT') { DEST = { dia: body.dia, fuente: body.fuente, items: (body.items || []).map((x) => ({ producto_id: Number(x.producto_id), orden: x.orden, nota: x.nota || '' })) }; return DEST; }
        if (!DEST || (q.fuente && q.fuente !== DEST.fuente)) return { dia: null, items: [] };
        return { dia: DEST.dia, items: DEST.items.map((x) => ({ ...x, producto: prodDe(x.producto_id), analisis: ANAL[x.producto_id] ? { producto_id: x.producto_id, ...ANAL[x.producto_id] } : null })) };
      }
      if (!viejo && ruta === '/api/novedades') {
        const ok = (p) => p.stock >= 90 && p.proveedores_foto <= 4 && !p.categorias.some((c) => norm(c) === norm('Sex Shop'));
        const tipo = q.tipo || 'nuevo';
        // v14: dudosos (por revisar) = productos viejos con id terminado en 3/7; las marcas del usuario mandan
        const dud = (p) => !p.es_nuevo && (p.id % 10 === 3 || p.id % 10 === 7) && ok(p);
        let r = PRODS.filter((p) => ok(p) && (tipo === 'restock' ? p.id % 5 === 0 && !p.es_nuevo : p.es_nuevo));
        if (tipo === 'nuevo') r = [...PRODS.filter((p) => dud(p) && MARCAS[p.id] === true), ...r.filter((p) => MARCAS[p.id] !== false)];
        const por = Number(q.por || 50), pg = Number(q.pagina || 0);
        const res = { total: r.length, items: r.slice(pg * por, pg * por + por).map((p, i) => ({ producto: resumen(p), tipo, fecha_detectado: haceDias(0.1 + i * 0.3).toISOString(),
          marca_usuario: MARCAS[p.id] ?? null,
          motivo: tipo === 'restock' ? 'Tenía stock 0 hace 3 días' : (i === 1 ? 'pendiente de confirmar por foto' : 'Foto y nombre nunca vistos') })) };
        if (tipo === 'nuevo') {
          res.por_revisar = PRODS.filter((p) => dud(p) && MARCAS[p.id] == null).slice(0, 4).map((p, i) => {
            const par = PRODS.find((x) => x.grupo === p.grupo && x.id !== p.id) || PRODS[(PRODS.indexOf(p) + 3) % PRODS.length];
            return { producto: resumen(p), tipo: 'nuevo', fecha_detectado: haceDias(0.2 + i * 0.4).toISOString(), motivo: 'dudoso',
              parecido: { id: par.id, nombre: par.nombre, imagen_url: par.imagen_url, primera_vez: par.primera_vez, similitud_foto: 0.84 - i * 0.02, similitud_nombre: 82 + i } };
          });
        }
        return res;
      }
      if (!viejo && (m = ruta.match(/^\/api\/novedades\/(\d+)\/marca$/)) && metodo === 'POST') {
        MARCAS[Number(m[1])] = !!(body && body.es_nuevo); return { ok: true };
      }
      throw err(404, 'Ruta no encontrada en el demo: ' + ruta);
    },
  };
})();
