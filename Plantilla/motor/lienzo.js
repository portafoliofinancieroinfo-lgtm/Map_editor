/* Motor del mapa visual (Catálogo + App interactiva/en vivo + Grupos de colores). Sin dependencias. */
(function () {
  'use strict';

  const CLAVE = 'map-editor-v1:' + document.documentElement.dataset.proyecto;
  const PROPS = [ // [propiedad CSS, etiqueta, es color]
    ['color', 'Color', true], ['background-color', 'Fondo', true], ['border', 'Borde'],
    ['border-radius', 'Radio'], ['font-size', 'Tamaño']
  ];
  const COLORES_GRUPO = ['#C81E8C', '#2563EB', '#0F9D58', '#D97706', '#7C3AED', '#DC2626'];
  const $ = (id) => document.getElementById(id);
  const raiz = document.documentElement;
  const lienzo = $('lienzo'), mundo = $('mundo'), inspector = $('inspector');
  const vistaApp = $('vistaApp'), appContenedor = $('appContenedor');
  const appMarco = $('appMarco'), appFrame = $('appFrame'), appDialogo = $('appDialogo');

  /* Crea nodos; todo texto entra como nodo de texto, así lo escrito por el usuario queda escapado. */
  function h(etiqueta, attrs, ...hijos) {
    const n = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...hijos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  }
  const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const avisar = (t) => { $('aviso').textContent = t; };

  const vistaGrupos = h('section', { id: 'vistaGrupos', hidden: true, 'aria-label': 'Cosas compartidas entre apps' });
  lienzo.after(vistaGrupos);

  /* ---------- datos ---------- */
  const modulos = ((window.MAPA && window.MAPA.modulos) || []).filter(Boolean)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const objetos = new Map();
  modulos.forEach((m) => (m.objetos || []).forEach((o) => objetos.set(String(o.id), o)));

  const appConfig = (window.MAPA && window.MAPA.appConfig) || null;
  const pantallas = ((window.MAPA && window.MAPA.pantallas) || []).filter(Boolean)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const mapaPantallas = new Map();
  const mapaDialogos = new Map();
  pantallas.forEach((p) => {
    const pid = String(p.id);
    mapaPantallas.set(pid, p);
    (p.dialogos || []).forEach((d) => mapaDialogos.set(String(d.id), { ...d, pantallaId: pid }));
  });

  const datos = { comentarios: [], ediciones: [], grupos: [], nombresRutas: {} };
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (crudo) {
      try {
        const parsed = JSON.parse(crudo);
        Object.assign(datos, parsed);
        if (!Array.isArray(datos.grupos)) datos.grupos = [];
        if (!datos.nombresRutas || typeof datos.nombresRutas !== 'object') datos.nombresRutas = {};
      } catch {
        localStorage.setItem(CLAVE + '-danado', crudo);
        avisar('Datos guardados ilegibles; se conservó una copia.');
      }
    }
  } catch { avisar('Sin almacenamiento: los cambios se perderán al cerrar.'); }

  function guardar() {
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); }
    catch { avisar('No se pudo guardar. Use "Copiar cambios" antes de cerrar.'); }
    contar();
  }

  const nombresAutoRutas = {};
  const SLOTS_UI = {
    button: 'Botón', input: 'Campo', textarea: 'Área de texto', 'select-trigger': 'Selector',
    'dialog-content': 'Diálogo', badge: 'Insignia', card: 'Tarjeta', 'kpi-card': 'Tarjeta KPI',
    'empty-state': 'Estado vacío', 'page-header': 'Cabecera', 'alert-banner': 'Aviso',
    switch: 'Interruptor', 'filter-chip': 'Filtro', label: 'Etiqueta'
  };
  const TAGS_UI = {
    button: 'Botón', a: 'Enlace', input: 'Campo', select: 'Selector', textarea: 'Área de texto',
    table: 'Tabla', th: 'Columna', td: 'Celda', h1: 'Título', h2: 'Subtítulo', h3: 'Encabezado',
    header: 'Cabecera', nav: 'Navegación', aside: 'Panel lateral', section: 'Sección',
    article: 'Tarjeta', form: 'Formulario', label: 'Etiqueta'
  };
  const acortar = (s, max = 30) => {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    return !t ? '' : (t.length > max ? t.slice(0, max - 3) + '...' : t);
  };
  function etiquetaElemento(el) {
    if (!el || !el.tagName) return '';
    const slot = el.getAttribute('data-slot');
    const tipo = (slot && SLOTS_UI[slot]) || TAGS_UI[el.tagName.toLowerCase()] || el.tagName.toLowerCase();
    const bruto = el.getAttribute('aria-label') || el.getAttribute('placeholder') || (el.children.length <= 2 ? el.textContent : '');
    const txt = acortar(bruto, 30);
    return txt ? `${tipo} "${txt}"` : tipo;
  }
  function detectarNombreRutaUI(doc) {
    if (!doc) return '';
    for (const selCss of ['main h1, header h1, h1', '[aria-current="page"], nav [aria-current]']) {
      for (const n of doc.querySelectorAll(selCss)) {
        if (n.closest('[hidden]')) continue;
        const txt = acortar(n.textContent, 48);
        if (txt) return txt;
      }
    }
    return acortar(doc.title, 48);
  }

  // la app real conserva sus colores: los estilos propuestos son solo del catálogo y las recreaciones
  const enAppReal = () => appEnVivo && vistaActual === 'app';
  const estilo = () => (enAppReal() ? 'actual' : raiz.dataset.estilo);
  const tema = () => raiz.dataset.theme;
  const nombreContexto = (x) => `${x.estilo === 'actual' ? 'Actual' : x.estilo}, ${x.tema === 'dark' ? 'oscuro' : 'claro'}`;
  const nombreVariante = (id, vi) => objetos.get(id)?.variantes?.[vi]?.nombre || `Variante ${vi + 1}`;
  const esPantalla = (x) => x && x.tipo === 'pantalla';
  const esVivo = (x) => x && x.tipo === 'vivo';
  const esGrupo = (x) => x && x.tipo === 'grupo';
  const nombreManualRuta = (r) => (datos.nombresRutas && datos.nombresRutas[r]) || '';
  const nombreRuta = (r) => nombreManualRuta(r) || nombresAutoRutas[r] || '';
  const etiquetaRuta = (r) => {
    const n = nombreRuta(r);
    return n ? `${n} (${r})` : r;
  };

  /* ---------- estado de vistas, multi-selección y modo en vivo ---------- */
  let appEnVivo = false;
  let ultimaRutaViva = '/';
  const rutasVisitadas = new Set(['/']);
  datos.ediciones.forEach((e) => { if (esVivo(e) && e.rutaApp) rutasVisitadas.add(e.rutaApp); });
  datos.comentarios.forEach((c) => { if (esVivo(c) && c.rutaApp) rutasVisitadas.add(c.rutaApp); });
  datos.grupos.forEach((g) => (g.items || []).forEach((it) => { if (esVivo(it) && it.rutaApp) rutasVisitadas.add(it.rutaApp); }));
  Object.keys(datos.nombresRutas || {}).forEach((r) => rutasVisitadas.add(r));

  const VISTAS = ['app', 'grupos', 'catalogo'];
  let vistaActual = VISTAS.includes(datos.vista)
    ? datos.vista
    : (pantallas.length ? 'app' : 'catalogo');
  let grupoActivoId = datos.grupos[0]?.id || null;
  let seqGrupo = 0;

  let pantallaActiva = (datos.pantallaActiva && mapaPantallas.has(datos.pantallaActiva))
    ? datos.pantallaActiva
    : ((appConfig?.inicio && mapaPantallas.has(appConfig.inicio)) ? appConfig.inicio : (pantallas[0] ? String(pantallas[0].id) : null));
  let dialogoActivo = null;

  /* ---------- elementos dentro de una variante, pantalla o app en vivo ---------- */
  const firma = (el) => el.tagName.toLowerCase() + [...el.classList].filter((c) => c !== 'me-sel').map((c) => '.' + c).join('');
  function ruta(el, cuerpo) {
    const r = [];
    for (; el && el !== cuerpo; el = el.parentElement) r.unshift([...el.parentElement.children].indexOf(el));
    return r.join('.');
  }
  const porRuta = (cuerpo, r) => (r === '' ? cuerpo : r.split('.').reduce((n, i) => n && n.children[i], cuerpo));
  const cuerpoDe = (id, vi) => [...mundo.querySelectorAll('.vcuerpo')].find((c) => c.dataset.obj === id && +c.dataset.vi === vi);
  const slotPantalla = () => appMarco.querySelector('[data-slot="pantalla"]') || appMarco;
  const cuerpoDialogo = () => appDialogo.querySelector('.app-dialogo-cuerpo');

  function docVivo() {
    try { return appEnVivo ? appFrame.contentDocument : null; }
    catch { return null; }
  }
  function rutaActualVivo() {
    try {
      const l = appFrame.contentWindow?.location;
      return l ? (l.pathname + l.search + l.hash) || '/' : '/';
    } catch { return ultimaRutaViva; }
  }

  const cuerpoDeSel = (s) => {
    if (!s) return null;
    if (esVivo(s)) {
      const d = docVivo();
      return d && s.rutaApp === rutaActualVivo() ? d.body : null;
    }
    if (esPantalla(s)) {
      if (s.dialogo) return dialogoActivo === s.dialogo ? cuerpoDialogo() : null;
      return pantallaActiva === s.pantalla ? slotPantalla() : null;
    }
    return cuerpoDe(s.obj, s.vi);
  };
  const resolverElemento = (s) => {
    if (!s || s.ruta === undefined) return null;
    const c = cuerpoDeSel(s), el = c && porRuta(c, s.ruta);
    return el && firma(el) === s.firma ? el : null;
  };
  const mismoElemento = (a, b) => Boolean(
    a && b && (a.tipo || 'obj') === (b.tipo || 'obj')
    && a.obj === b.obj && a.vi === b.vi
    && a.pantalla === b.pantalla && a.dialogo === b.dialogo
    && a.rutaApp === b.rutaApp
    && a.ruta === b.ruta && a.firma === b.firma
  );
  const delContexto = (x) => x.estilo === estilo() && x.tema === tema();

  function descripcionItem(x) {
    const elem = x.etiqueta || x.firma || 'pantalla';
    if (esVivo(x)) return `${etiquetaRuta(x.rutaApp)} · ${elem}`;
    if (esPantalla(x)) return `${x.dialogo || x.pantalla} · ${elem}`;
    return `${x.obj} (${nombreVariante(x.obj, x.vi)}) · ${x.etiqueta || x.firma || 'objeto'}`;
  }

  /* ---------- grupos de colores ---------- */
  const obtenerGrupo = (id) => datos.grupos.find((g) => g.id === id) || null;
  function crearGrupo(nombre, color) {
    const idx = datos.grupos.length;
    const g = {
      id: 'g-' + Date.now().toString(36) + '-' + (++seqGrupo),
      nombre: (nombre || '').trim() || `Grupo ${idx + 1}`,
      color: color || COLORES_GRUPO[idx % COLORES_GRUPO.length],
      items: []
    };
    datos.grupos.push(g);
    grupoActivoId = g.id;
    guardar();
    aplicarMarcasGrupos();
    construirCapas();
    return g;
  }
  function grupoDeElemento(item) {
    return datos.grupos.find((g) => (g.items || []).some((x) => mismoElemento(x, item))) || null;
  }
  function quitarDeTodosLosGrupos(item) {
    datos.grupos.forEach((g) => {
      g.items = (g.items || []).filter((x) => !mismoElemento(x, item));
    });
  }
  function asignarAGrupo(item, grupoId) {
    quitarDeTodosLosGrupos(item);
    const g = grupoId ? obtenerGrupo(grupoId) : null;
    if (g) {
      g.items.push({ ...item });
      grupoActivoId = g.id;
    }
    guardar();
    aplicarMarcasGrupos();
    construirCapas();
  }
  function alternarEnGrupoActivo(item) {
    let g = obtenerGrupo(grupoActivoId) || datos.grupos[0];
    if (!g) g = crearGrupo();
    grupoActivoId = g.id;
    const existe = (g.items || []).some((x) => mismoElemento(x, item));
    if (existe) {
      g.items = g.items.filter((x) => !mismoElemento(x, item));
    } else {
      quitarDeTodosLosGrupos(item);
      g.items.push({ ...item });
    }
    guardar();
    aplicarMarcasGrupos();
    construirCapas();
    seleccionar({ tipo: 'grupo', grupoId: g.id });
  }

  function cssMarcasGrupos() {
    return datos.grupos.map((g) =>
      `[data-me-grupo="${g.id}"]{outline:2px solid ${g.color} !important;outline-offset:1px !important;}`
    ).join('\n');
  }
  function inyectarEstilosGrupos(doc) {
    if (!doc || !doc.head) return;
    let st = doc.getElementById('me-grupos-css');
    if (!st) {
      st = doc.createElement('style');
      st.id = 'me-grupos-css';
      doc.head.appendChild(st);
    }
    const css = cssMarcasGrupos();
    if (st.textContent !== css) st.textContent = css;
  }
  function aplicarMarcasGrupos() {
    document.querySelectorAll('[data-me-grupo]').forEach((n) => n.removeAttribute('data-me-grupo'));
    inyectarEstilosGrupos(document);
    const d = docVivo();
    if (d) {
      d.querySelectorAll('[data-me-grupo]').forEach((n) => n.removeAttribute('data-me-grupo'));
      inyectarEstilosGrupos(d);
    }
    datos.grupos.forEach((g) => {
      (g.items || []).forEach((it) => {
        const el = resolverElemento(it);
        if (el) el.setAttribute('data-me-grupo', g.id);
      });
    });
  }

  function aplicarEdiciones(cuerpo, filtro) {
    if (!cuerpo) return;
    datos.ediciones.filter((e) => delContexto(e) && filtro(e)).forEach((e) => {
      const el = porRuta(cuerpo, e.ruta);
      if (el && firma(el) === e.firma) el.style.setProperty(e.prop, e.despues, 'important');
    });
  }

  function pintarVariante(cuerpo) {
    const id = cuerpo.dataset.obj, vi = +cuerpo.dataset.vi;
    cuerpo.innerHTML = objetos.get(id).variantes[vi].html || ''; // html de objetos/*.js: código propio
    aplicarEdiciones(cuerpo, (e) => !esPantalla(e) && !esVivo(e) && e.obj === id && e.vi === vi);
  }

  /* ---------- vista Grupos: lo que comparten las apps (motor/compartidos.js, lo genera mapa.py) ---------- */
  const compartidos = () => window.MAPA_COMPARTIDOS || { apps: [], elementos: [] };
  const dibujos = (origen) => [...objetos.values()].filter((o) => o.origen === origen);
  const nombreComp = (el) => dibujos(el.origen).map((o) => o.nombre).join(' / ') || el.nombre;
  const archivo = (r) => r.split('/').pop();
  const idComp = (origen) => 'me-comp-' + origen.replace(/[^\w-]+/g, '-');

  function usoDe(el, app) {
    const u = el.usos[app.id];
    if (u?.directo?.length) return { corto: `● ${u.directo.length}`, largo: `directo en ${u.directo.length} archivo(s)`, archivos: u.directo };
    if (u?.via?.length) return { corto: '○ indirecto', largo: `indirecto, a través de ${u.via.map(archivo).join(', ')}`, archivos: [] };
    return null;
  }

  function tablaReparto(apps, elementos) {
    return h('table', { class: 'me-reparto' },
      h('caption', {}, '● lo importa directamente (número de archivos) · ○ le llega por otra pieza compartida · — no lo usa'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Compartido'), apps.map((a) => h('th', { scope: 'col' }, a.nombre)))),
      h('tbody', {}, elementos.map((el) => h('tr', {},
        h('th', { scope: 'row' }, h('a', { href: '#' + idComp(el.origen) }, nombreComp(el)), h('small', {}, archivo(el.origen))),
        apps.map((a) => { const u = usoDe(el, a); return h('td', { title: u?.largo || 'no lo usa', 'aria-label': u?.largo || 'no lo usa' }, u?.corto || '—'); })))));
  }

  function fichaCompartida(el, apps) {
    const objs = dibujos(el.origen);
    const marcos = objs.map((o) => h('div', { class: 'marco' }, (o.variantes || []).map((v, vi) => {
      const cuerpo = h('div', { class: 'vcuerpo', 'data-obj': o.id, 'data-vi': vi });
      cuerpo.dataset.obj = String(o.id);
      pintarVariante(cuerpo);
      return h('div', { class: 'variante' }, h('small', {}, nombreVariante(String(o.id), vi)), cuerpo);
    })));
    return h('article', { class: 'me-comp', id: idComp(el.origen) },
      h('header', {}, h('h3', {}, nombreComp(el)), h('code', {}, el.origen),
        objs.map((o) => h('button', {
          type: 'button',
          onclick: () => { cambiarVista('catalogo'); seleccionar({ obj: String(o.id) }); centrar(String(o.id)); }
        }, `Abrir ${o.id} en el catálogo`))),
      h('ul', {}, apps.map((a) => {
        const u = usoDe(el, a);
        return h('li', {}, h('strong', {}, a.nombre), ': ', u ? u.largo : 'no lo usa',
          u?.archivos.length ? h('details', {}, h('summary', {}, 'Ver archivos'), u.archivos.map((r) => h('code', {}, r))) : null);
      })),
      marcos.length ? marcos : h('p', {}, 'Sin dibujo en el catálogo (lógica sin parte visual o pendiente de dibujar).'));
  }

  function pintarGrupos() {
    const { apps, elementos } = compartidos();
    if (!elementos.length) {
      vistaGrupos.replaceChildren(h('p', {}, window.MAPA_COMPARTIDOS
        ? 'No se detectó nada compartido entre las apps de este proyecto.'
        : 'Falta motor/compartidos.js: ejecute "python motor/mapa.py actualizar" y recargue.'));
      return;
    }
    const app = apps.find((a) => a.id === datos.appGrupos);
    const visibles = app ? elementos.filter((el) => usoDe(el, app)) : elementos;
    const filtro = (id, texto) => h('button', {
      type: 'button', class: (app?.id || '') === id && 'principal', 'aria-pressed': String((app?.id || '') === id),
      onclick: () => { datos.appGrupos = id; guardar(); pintarGrupos(); construirCapas(); }
    }, texto);
    vistaGrupos.replaceChildren(
      h('h2', {}, 'Lo que comparten las apps y cómo se reparte'),
      h('div', { class: 'me-filtro', role: 'group', 'aria-label': 'Filtrar por app' },
        filtro('', `Todo (${elementos.length})`),
        apps.map((a) => filtro(a.id, `${a.nombre} (${elementos.filter((el) => usoDe(el, a)).length})`))),
      visibles.length
        ? h('div', { class: 'me-tabla' }, tablaReparto(app ? [app] : apps, visibles))
        : h('p', {}, `${app.nombre} no usa nada compartido.`),
      ...visibles.map((el) => fichaCompartida(el, app ? [app] : apps)));
  }

  function capasGrupos() {
    const app = compartidos().apps.find((a) => a.id === datos.appGrupos);
    return h('details', { open: true }, h('summary', {}, 'Compartidos'),
      compartidos().elementos.filter((el) => !app || usoDe(el, app)).map((el) => h('button', {
        type: 'button', class: 'capas-obj', 'data-busca': plano(`${nombreComp(el)} ${el.origen}`), title: el.origen,
        onclick: () => document.getElementById(idComp(el.origen))?.scrollIntoView({ block: 'start' })
      }, h('span', {}, nombreComp(el)))));
  }

  /* ---------- lienzo (Catálogo) ---------- */
  function construir() {
    if (!modulos.length) mundo.append(h('p', { class: 'vacio' }, 'No se cargó ningún módulo. Revise la carpeta objetos/.'));
    modulos.forEach((m) => {
      const rejilla = h('div', { class: 'rejilla' });
      (m.objetos || []).forEach((o) => {
        const id = String(o.id);
        const marco = h('div', { class: 'marco' }, o.nota && h('p', {}, o.nota));
        (o.variantes || []).forEach((v, vi) => marco.append(h('div', { class: 'variante' },
          h('small', {}, nombreVariante(id, vi)), h('div', { class: 'vcuerpo', 'data-obj': id, 'data-vi': vi }))));
        rejilla.append(h('article', { class: 'tarjeta', 'data-obj': id },
          h('div', { class: 'titulo' }, h('button', { type: 'button', onclick: () => seleccionar({ obj: id }) }, `${id} · ${o.nombre}`),
            h('span', { class: 'cuenta', 'data-cuenta': id })), marco));
      });
      mundo.append(h('section', { class: 'frame' }, h('h2', {}, `${m.id} · ${m.nombre}`), rejilla));
    });
    mundo.querySelectorAll('.vcuerpo').forEach(pintarVariante);
    [...mundo.querySelectorAll('.tarjeta')]
      .filter((t) => [...t.querySelectorAll('.vcuerpo')].some((c) => c.scrollWidth > c.clientWidth + 1))
      .forEach((t) => t.classList.add('ancha'));
  }

  /* ---------- app real en vivo (proxy mismo origen) ---------- */
  function sincronizarEstilosVivo() {
    const d = docVivo();
    if (!d || !d.head || !d.documentElement) return;
    d.documentElement.dataset.theme = tema();
    d.documentElement.classList.toggle('dark', tema() === 'dark');

    if (!d.getElementById('me-live-ui')) {
      const ui = d.createElement('style');
      ui.id = 'me-live-ui';
      ui.textContent =
        '.me-sel{outline:2px solid #C81E8C !important;outline-offset:1px !important;}';
      d.head.appendChild(ui);
    }
    inyectarEstilosGrupos(d);
  }

  function aplicarEdicionesVivas() {
    const d = docVivo();
    if (!d || !d.body) return;
    d.querySelectorAll('[data-me-props]').forEach((el) => {
      for (const prop of el.dataset.meProps.split(',')) {
        if (prop) el.style.removeProperty(prop);
      }
      delete el.dataset.meProps;
    });
    const actual = rutaActualVivo();
    datos.ediciones.filter((e) => esVivo(e) && e.rutaApp === actual && delContexto(e)).forEach((e) => {
      const el = porRuta(d.body, e.ruta);
      if (el && firma(el) === e.firma) {
        el.style.setProperty(e.prop, e.despues, 'important');
        const prev = el.dataset.meProps ? el.dataset.meProps.split(',') : [];
        if (!prev.includes(e.prop)) prev.push(e.prop);
        el.dataset.meProps = prev.join(',');
      }
    });
    aplicarMarcasGrupos();
  }

  function capturarNombreVivo(r) {
    const d = docVivo();
    const auto = detectarNombreRutaUI(d);
    if (auto && nombresAutoRutas[r] !== auto) {
      nombresAutoRutas[r] = auto;
      if (vistaActual === 'app') {
        construirCapas();
        if (esVivo(sel) && sel.rutaApp === r) inspeccionar();
      }
    }
  }

  function actualizarRutaViva(forzar) {
    if (!appEnVivo) return;
    const r = rutaActualVivo();
    const auto = detectarNombreRutaUI(docVivo());
    if (auto) nombresAutoRutas[r] = auto;
    if (r !== ultimaRutaViva || forzar) {
      ultimaRutaViva = r;
      rutasVisitadas.add(r);
      aplicarEdicionesVivas();
      if (vistaActual === 'app') {
        construirCapas();
        if (!sel || (esVivo(sel) && sel.rutaApp !== r)) seleccionar({ tipo: 'vivo', rutaApp: r });
        else marcar();
      }
      setTimeout(() => { if (appEnVivo && rutaActualVivo() === r) capturarNombreVivo(r); }, 250);
    }
  }

  /* Clic izquierdo: usar la app (y soltar la selección). Clic derecho: elegir y comentar; arrastrando, recuadro. */
  function soltarSeleccion() {
    // los grupos con nombre automático y sin comentarios son selecciones de paso
    const quedan = datos.grupos.filter((g) => !/^Grupo \d+$/.test(g.nombre) || datos.comentarios.some((c) => c.grupoId === g.id));
    const cambia = quedan.length !== datos.grupos.length;
    if (!cambia && !(sel && (esGrupo(sel) || sel.ruta !== undefined || vistaActual === 'catalogo'))) return;
    if (cambia) {
      datos.grupos = quedan;
      grupoActivoId = quedan[0]?.id || null;
      guardar();
      construirCapas();
    }
    if (vistaActual === 'catalogo') seleccionar(null);
    else if (appEnVivo) seleccionar({ tipo: 'vivo', rutaApp: rutaActualVivo() });
    else seleccionar(pantallaActiva ? { tipo: 'pantalla', pantalla: pantallaActiva, ...(dialogoActivo && { dialogo: dialogoActivo }) } : null);
  }

  const elemento = (cuerpo, el) => ({ ruta: el === cuerpo ? '' : ruta(el, cuerpo), firma: firma(el), etiqueta: etiquetaElemento(el) });
  /* zonas: dónde se puede elegir, y cómo se describe un elemento de cada una */
  function zonasApp() {
    if (appEnVivo) {
      const d = docVivo();
      return d?.body ? [{ cuerpo: d.body, itemDe: (el) => ({ tipo: 'vivo', rutaApp: rutaActualVivo(), ...elemento(d.body, el) }) }] : [];
    }
    const dlg = dialogoActivo && mapaDialogos.get(dialogoActivo);
    const cuerpo = dlg ? cuerpoDialogo() : slotPantalla();
    if (!cuerpo || (!dlg && !pantallaActiva)) return [];
    const donde = dlg ? { pantalla: dlg.pantallaId, dialogo: dialogoActivo } : { pantalla: pantallaActiva };
    return [{ cuerpo, itemDe: (el) => ({ tipo: 'pantalla', ...donde, ...elemento(cuerpo, el) }) }];
  }
  const zonasCatalogo = () => [...mundo.querySelectorAll('.vcuerpo')].map((c) => {
    const obj = c.dataset.obj, vi = +c.dataset.vi;
    return { cuerpo: c, itemDe: (el) => (el === c ? { obj, vi } : { obj, vi, ...elemento(c, el) }) };
  });

  function enfocarComentario() {
    const caja = inspector.querySelector('textarea');
    if (caja) { window.focus(); caja.focus(); }
    return Boolean(caja);
  }

  function elegir(e, zonas) {
    const destino = e.target, sumar = e.shiftKey || e.ctrlKey || e.metaKey;
    pulsar(e, zonas, sumar, () => {
      const item = zonas.find((z) => z.cuerpo.contains(destino))?.itemDe(destino);
      if (!sumar) soltarSeleccion();
      if (!item) return;
      if (sumar && item.ruta !== undefined) {
        if (sel?.ruta !== undefined && !mismoElemento(sel, item)) asignarAGrupo(sel, crearGrupo().id); // el ya elegido entra
        alternarEnGrupoActivo(item);
      } else seleccionar(item);
      enfocarComentario();
    });
  }

  /* Como en el escritorio: arrastrar dibuja un recuadro y agrupa lo que quede entero dentro; sin arrastre es alClic.
     Puede empezar fuera de la app: todo se compara en coordenadas de la ventana del mapa. */
  function pulsar(e, zonas, sumar, alClic) {
    const origen = e.target.ownerDocument;
    const desfase = (doc) => {
      if (doc === document) return [0, 0];
      const f = appFrame.getBoundingClientRect();
      return [f.left + appFrame.clientLeft, f.top + appFrame.clientTop];
    };
    const punto = (ev) => { const [dx, dy] = desfase(origen); return [ev.clientX + dx, ev.clientY + dy]; };
    const [x0, y0] = punto(e);
    let caja = null;
    const area = (ev) => { const [x, y] = punto(ev); return { left: Math.min(x0, x), top: Math.min(y0, y), right: Math.max(x0, x), bottom: Math.max(y0, y) }; };
    const mover = (ev) => {
      const a = area(ev);
      if (!caja && Math.hypot(a.right - a.left, a.bottom - a.top) < 5) return;
      if (!caja) document.body.append(caja = h('div', { class: 'me-recuadro' }));
      Object.assign(caja.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.right - a.left}px`, height: `${a.bottom - a.top}px` });
    };
    const terminar = (ev) => {
      origen.removeEventListener('pointermove', mover, true);
      origen.removeEventListener('pointerup', terminar, true);
      origen.removeEventListener('pointercancel', terminar, true);
      const arrastrado = Boolean(caja);
      caja?.remove();
      if (ev.type === 'pointercancel') return;
      if (!arrastrado) { alClic(); return; }
      const a = area(ev), dentro = new Set();
      let elegidos = [];
      for (const { cuerpo, itemDe } of zonas) {
        const [dx, dy] = desfase(cuerpo.ownerDocument);
        for (const el of cuerpo.querySelectorAll('*')) { // en orden de documento: el padre se ve antes que el hijo
          if (dentro.has(el.parentElement)) { dentro.add(el); continue; }
          const r = el.getBoundingClientRect();
          if (r.width && r.height && r.left + dx >= a.left && r.top + dy >= a.top && r.right + dx <= a.right && r.bottom + dy <= a.bottom
            && estiloDe(el).visibility !== 'hidden') { dentro.add(el); elegidos.push({ el, itemDe }); }
        }
      }
      // si el recuadro solo atrapó un contenedor (lista, fila), lo que se quería eran sus piezas
      while (elegidos.length === 1) {
        const { el, itemDe } = elegidos[0];
        const hijos = [...el.children].filter((x) => dentro.has(x));
        if (!hijos.length || (hijos.length === 1 && !hijos[0].children.length)) break;
        elegidos = hijos.map((x) => ({ el: x, itemDe }));
      }
      agrupar(elegidos.map((x) => x.itemDe(x.el)), sumar);
    };
    e.target.setPointerCapture?.(e.pointerId);
    origen.addEventListener('pointermove', mover, true);
    origen.addEventListener('pointerup', terminar, true);
    origen.addEventListener('pointercancel', terminar, true);
  }

  function agrupar(items, sumar) {
    if (!sumar) soltarSeleccion();
    if (!items.length) { avisar('El recuadro no encerró ningún elemento completo.'); return; }
    const g = (sumar && obtenerGrupo(grupoActivoId)) || crearGrupo();
    items.forEach((it) => { quitarDeTodosLosGrupos(it); g.items.push(it); });
    guardar();
    aplicarMarcasGrupos();
    construirCapas();
    seleccionar({ tipo: 'grupo', grupoId: g.id });
    avisar(`${items.length} elemento(s) en "${g.nombre}".`);
    enfocarComentario();
  }

  function conectarDocVivo() {
    const d = docVivo();
    if (!d || !d.body) return;
    sincronizarEstilosVivo();
    actualizarRutaViva(true);
    if (d.__meConectado) return;
    d.__meConectado = true;

    d.addEventListener('pointerdown', (e) => {
      if (e.button === 0) soltarSeleccion(); // sin frenar el clic: la app lo recibe
      if (e.button !== 2) return;
      e.preventDefault();
      e.stopPropagation();
      elegir(e, zonasApp());
    }, true);
    d.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); }, true);

    d.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') seleccionar({ tipo: 'vivo', rutaApp: rutaActualVivo() });
    });
    d.addEventListener('keydown', atajo);

    const w = appFrame.contentWindow;
    if (w) {
      w.addEventListener('hashchange', () => setTimeout(() => actualizarRutaViva(false), 50));
      w.addEventListener('popstate', () => setTimeout(() => actualizarRutaViva(false), 50));
    }
  }

  appFrame.addEventListener('load', conectarDocVivo);
  setInterval(() => {
    if (!appEnVivo || vistaActual !== 'app') return;
    const d = docVivo();
    if (!d || !d.body) return;
    if (!d.getElementById('me-live-ui')) sincronizarEstilosVivo();
    if (rutaActualVivo() !== ultimaRutaViva) actualizarRutaViva(false);
  }, 400);

  /* ---------- vista App estática (fallback cuando no hay proxy en vivo) ---------- */
  function pintarApp() {
    if (appEnVivo) {
      sincronizarEstilosVivo();
      aplicarEdicionesVivas();
      return;
    }
    if (!pantallas.length) {
      appMarco.replaceChildren(h('div', { class: 'vacio' },
        h('h2', {}, 'Sin pantallas definidas'),
        h('p', {}, 'Cree archivos en pantallas/*.js con MAPA.pantalla(...) o configure "url_app" en motor/mapa.json.')));
      return;
    }
    if (!pantallaActiva || !mapaPantallas.has(pantallaActiva)) pantallaActiva = String(pantallas[0].id);
    const pan = mapaPantallas.get(pantallaActiva);

    if (appConfig?.marco) {
      appMarco.innerHTML = appConfig.marco; // html de pantallas/*.js: código propio
    } else {
      appMarco.replaceChildren(
        h('div', { class: 'app-shell-auto' },
          h('nav', { 'aria-label': 'Módulos' },
            pantallas.map((p) => h('button', { type: 'button', 'data-ir': String(p.id) }, p.nombre))),
          h('div', { 'data-slot': 'pantalla' }))
      );
    }

    const slot = slotPantalla();
    slot.innerHTML = pan.html || ''; // html de pantallas/*.js: código propio
    appMarco.querySelectorAll('[data-ir]').forEach((btn) => {
      const activo = btn.dataset.ir === pantallaActiva;
      btn.classList.toggle('activo', activo);
      if (activo) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    aplicarEdiciones(slot, (e) => esPantalla(e) && e.pantalla === pantallaActiva && !e.dialogo);
    pintarDialogo();
    aplicarMarcasGrupos();
  }

  function pintarDialogo() {
    if (!dialogoActivo || !mapaDialogos.has(dialogoActivo)) {
      appDialogo.hidden = true;
      appDialogo.replaceChildren();
      return;
    }
    const dlg = mapaDialogos.get(dialogoActivo);
    const cuerpo = h('div', { class: 'app-dialogo-cuerpo' });
    cuerpo.innerHTML = dlg.html || '';
    const caja = h('div', { class: 'marco app-dialogo-caja', role: 'dialog', 'aria-label': dlg.nombre },
      h('div', { class: 'app-dialogo-cabecera' },
        h('strong', {}, dlg.nombre),
        h('button', { type: 'button', class: 'app-dialogo-cerrar', 'data-cerrar': 'true', 'aria-label': 'Cerrar' }, '×')),
      cuerpo);
    appDialogo.replaceChildren(caja);
    appDialogo.hidden = false;
    aplicarEdiciones(cuerpo, (e) => esPantalla(e) && e.dialogo === dialogoActivo);
    aplicarMarcasGrupos();
  }

  function irPantalla(id) {
    if (!mapaPantallas.has(id)) return;
    pantallaActiva = id;
    datos.pantallaActiva = id;
    dialogoActivo = null;
    guardar();
    pintarApp();
    if (vistaActual === 'app' && !esGrupo(sel)) seleccionar({ tipo: 'pantalla', pantalla: id });
  }

  function abrirDialogo(id) {
    if (!mapaDialogos.has(id)) return;
    dialogoActivo = id;
    pintarDialogo();
    if (vistaActual === 'app' && !esGrupo(sel)) seleccionar({ tipo: 'pantalla', pantalla: mapaDialogos.get(id).pantallaId, dialogo: id });
  }

  function cerrarDialogo() {
    if (!dialogoActivo) return;
    dialogoActivo = null;
    pintarDialogo();
    if (vistaActual === 'app' && !esGrupo(sel)) seleccionar({ tipo: 'pantalla', pantalla: pantallaActiva });
  }

  function activarPestana(btn) {
    const valor = btn.dataset.tab;
    const grupo = btn.closest('[data-tab-grupo]') || btn.parentElement?.parentElement || appMarco;
    grupo.querySelectorAll('[data-tab]').forEach((t) => {
      if ((t.closest('[data-tab-grupo]') || t.parentElement?.parentElement || appMarco) !== grupo) return;
      const activo = t.dataset.tab === valor;
      t.classList.toggle('activo', activo);
      t.classList.toggle('secundario', !activo);
      t.setAttribute('aria-selected', activo ? 'true' : 'false');
    });
    grupo.querySelectorAll('[data-panel]').forEach((p) => {
      if ((p.closest('[data-tab-grupo]') || p.parentElement?.parentElement || appMarco) !== grupo) return;
      p.hidden = p.dataset.panel !== valor;
    });
  }

  function activarEstado(btn) {
    const valor = btn.dataset.estado;
    const grupo = btn.closest('[data-estado-grupo]') || appMarco;
    grupo.querySelectorAll('[data-estado]').forEach((b) => {
      if ((b.closest('[data-estado-grupo]') || appMarco) !== grupo) return;
      const activo = b.dataset.estado === valor;
      b.classList.toggle('activo', activo);
      b.classList.toggle('secundario', !activo);
      b.setAttribute('aria-pressed', activo ? 'true' : 'false');
    });
    grupo.querySelectorAll('[data-si-estado]').forEach((b) => {
      if ((b.closest('[data-estado-grupo]') || appMarco) !== grupo) return;
      b.hidden = b.dataset.siEstado !== valor;
    });
  }

  function aplicarToggle(btn) {
    const clase = btn.dataset.toggle;
    if (!clase) return;
    const objetivo = btn.dataset.objetivo ? vistaApp.querySelector(btn.dataset.objetivo) : btn;
    if (!objetivo) return;
    const activo = objetivo.classList.toggle(clase);
    btn.setAttribute('aria-pressed', activo ? 'true' : 'false');
  }

  vistaApp.addEventListener('pointerdown', (e) => {
    if (e.button === 2) { e.preventDefault(); elegir(e, zonasApp()); return; }
    if (e.button !== 0) return;
    if (e.target === vistaApp || e.target === appContenedor) { // margen exterior: recuadro con el izquierdo
      e.preventDefault();
      pulsar(e, zonasApp(), false, soltarSeleccion);
    } else soltarSeleccion();
  });
  for (const zona of [vistaApp, lienzo]) zona.addEventListener('contextmenu', (e) => e.preventDefault());

  vistaApp.addEventListener('click', (e) => {
    if (appEnVivo) return;
    const enlace = e.target.closest('a[href], button[type="submit"]');
    if (enlace) e.preventDefault();

    if (e.target === appDialogo || e.target.closest('[data-cerrar]')) { cerrarDialogo(); return; }
    const ir = e.target.closest('[data-ir]');
    if (ir) { irPantalla(ir.dataset.ir); return; }
    const dlg = e.target.closest('[data-dialogo]');
    if (dlg) { abrirDialogo(dlg.dataset.dialogo); return; }
    const tab = e.target.closest('[data-tab]');
    if (tab) { activarPestana(tab); return; }
    const est = e.target.closest('[data-estado]');
    if (est) { activarEstado(est); return; }
    const tog = e.target.closest('[data-toggle]');
    if (tog) { aplicarToggle(tog); }
  });

  vistaApp.addEventListener('submit', (e) => { if (!appEnVivo) e.preventDefault(); });

  /* ---------- paneo y zoom (Catálogo) ---------- */
  const vista = { x: 40, y: 40, z: 1 };
  function aplicarVista() {
    mundo.style.transform = `translate(${vista.x}px, ${vista.y}px) scale(${vista.z})`;
    $('zoom').textContent = Math.round(vista.z * 100) + '%';
  }
  const limitar = (z) => Math.min(4, Math.max(0.05, z));
  function zoomEn(factor, mx = lienzo.clientWidth / 2, my = lienzo.clientHeight / 2) {
    const z = limitar(vista.z * factor);
    vista.x = mx - (mx - vista.x) * z / vista.z;
    vista.y = my - (my - vista.y) * z / vista.z;
    vista.z = z;
    aplicarVista();
  }
  function ajustar() {
    const w = mundo.offsetWidth || 1, alto = mundo.offsetHeight || 1;
    vista.z = limitar(Math.min(1, (lienzo.clientWidth - 60) / w, (lienzo.clientHeight - 60) / alto));
    vista.x = (lienzo.clientWidth - w * vista.z) / 2;
    vista.y = 30;
    aplicarVista();
  }
  function centrar(id) {
    const t = [...mundo.querySelectorAll('.tarjeta')].find((n) => n.dataset.obj === id);
    if (!t) return;
    const r = t.getBoundingClientRect(), m = mundo.getBoundingClientRect();
    const x = (r.left - m.left) / vista.z, y = (r.top - m.top) / vista.z, w = r.width / vista.z, alto = r.height / vista.z;
    vista.z = limitar(Math.max(0.5, Math.min(1, (lienzo.clientWidth - 60) / w, (lienzo.clientHeight - 60) / alto)));
    vista.x = lienzo.clientWidth / 2 - (x + w / 2) * vista.z;
    vista.y = Math.max(30, (lienzo.clientHeight - alto * vista.z) / 2) - y * vista.z;
    aplicarVista();
  }

  let arrastre = null, espacio = false;
  const marcarEspacio = (v) => { espacio = v; lienzo.classList.toggle('espacio', v); };
  lienzo.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = lienzo.getBoundingClientRect();
    zoomEn(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  lienzo.addEventListener('pointerdown', (e) => {
    if (e.button === 2) { e.preventDefault(); elegir(e, zonasCatalogo()); return; }
    if (espacio || e.button === 1 || (e.button === 0 && !e.target.closest('.titulo'))) {
      e.preventDefault();
      arrastre = { x: e.clientX - vista.x, y: e.clientY - vista.y, x0: e.clientX, y0: e.clientY, fondo: !espacio && e.button === 0 };
      lienzo.setPointerCapture(e.pointerId);
      lienzo.classList.add('arrastrando');
    }
  });
  lienzo.addEventListener('pointermove', (e) => {
    if (!arrastre) return;
    vista.x = e.clientX - arrastre.x;
    vista.y = e.clientY - arrastre.y;
    aplicarVista();
  });
  const soltar = (e) => {
    if (arrastre?.fondo && e.type === 'pointerup' && Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0) < 3) soltarSeleccion();
    arrastre = null;
    lienzo.classList.remove('arrastrando');
  };
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);
  lienzo.addEventListener('scroll', () => { lienzo.scrollTop = lienzo.scrollLeft = 0; });

  for (const tipo of ['click', 'auxclick', 'dblclick', 'submit', 'mousedown', 'dragstart', 'keydown']) {
    for (const zona of [mundo, vistaGrupos]) zona.addEventListener(tipo, (e) => {
      if (!e.target.closest('.vcuerpo') || (tipo === 'keydown' && e.key !== 'Enter')) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (vistaActual === 'app' && appEnVivo) { seleccionar({ tipo: 'vivo', rutaApp: rutaActualVivo() }); return; }
      if (vistaActual === 'app' && dialogoActivo) { cerrarDialogo(); return; }
      seleccionar(vistaActual === 'app' && pantallaActiva ? { tipo: 'pantalla', pantalla: pantallaActiva } : null);
    }
    if (vistaActual !== 'catalogo' || e.code !== 'Space' || e.target.closest('.barra, .panel, .titulo')) return;
    e.preventDefault();
    marcarEspacio(true);
  });
  document.addEventListener('keyup', (e) => { if (e.code === 'Space' && espacio) { e.preventDefault(); marcarEspacio(false); } });
  window.addEventListener('blur', () => marcarEspacio(false));

  /* ---------- selección e inspector ---------- */
  let sel = null;
  function elementoSel() {
    return resolverElemento(sel);
  }
  function marcar() {
    document.querySelectorAll('.me-sel').forEach((n) => n.classList.remove('me-sel'));
    const d = docVivo();
    if (d) d.querySelectorAll('.me-sel').forEach((n) => n.classList.remove('me-sel'));
    elementoSel()?.classList.add('me-sel');
    document.querySelectorAll('.tarjeta, .capas-obj:not(.me-com)').forEach((n) => {
      const activo = esGrupo(sel)
        ? n.dataset.grupo === sel.grupoId
        : esVivo(sel)
          ? n.dataset.ruta === sel.rutaApp
          : esPantalla(sel)
            ? (sel.dialogo ? n.dataset.dlg === sel.dialogo : n.dataset.pan === sel.pantalla)
            : Boolean(sel?.obj) && n.dataset.obj === sel.obj;
      n.classList.toggle(n.classList.contains('tarjeta') ? 'activa' : 'activo', Boolean(activo));
    });
    aplicarMarcasGrupos();
  }
  function seleccionar(s) {
    sel = s;
    if (esGrupo(s)) grupoActivoId = s.grupoId;
    marcar();
    inspeccionar();
  }

  const pincel = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  /* [r, g, b, alfa 0..1] de cualquier color CSS (incluye oklch/color()); null si el canvas no lo entiende. */
  function aRgba(valor) {
    pincel.fillStyle = '#000';
    pincel.fillStyle = valor;
    const previo = pincel.fillStyle;
    pincel.fillStyle = '#fff';
    pincel.fillStyle = valor;
    if (pincel.fillStyle !== previo) return null;
    pincel.clearRect(0, 0, 1, 1);
    pincel.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pincel.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  }
  function aHex(valor) {
    return '#' + (aRgba(valor) || [0, 0, 0]).slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('');
  }
  function calculado(el, prop) {
    const v = el.ownerDocument.defaultView || window;
    const cs = v.getComputedStyle(el);
    return cs.getPropertyValue(prop) || (prop === 'border' ? cs.getPropertyValue('border-top') : '');
  }

  /* ---------- contraste WCAG (funciones puras; Pruebas/test_contraste.py las extrae) ---------- */
  const mezclar = (a, b) => {
    const alfa = a[3] + b[3] * (1 - a[3]);
    return alfa ? [...[0, 1, 2].map((i) => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / alfa), alfa] : [0, 0, 0, 0];
  };
  /* capas de fondo desde el elemento hacia arriba; debajo de todo, blanco */
  const fondoCompuesto = (capas) => capas.reduceRight((debajo, c) => mezclar(c, debajo), [255, 255, 255, 1]);
  const luminancia = (c) => [0.2126, 0.7152, 0.0722].reduce((suma, peso, i) => {
    const v = c[i] / 255;
    return suma + peso * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
  const contraste = (texto, fondo) => {
    const [claro, oscuro] = [luminancia(mezclar(texto, fondo)), luminancia(fondo)].sort((a, b) => b - a);
    return (claro + 0.05) / (oscuro + 0.05);
  };
  const minimoAA = (px, peso) => (px >= 24 || (px >= 18.66 && peso >= 700) ? 3 : 4.5);
  /* ---------- fin contraste ---------- */

  /* ---------- inspección y accesibilidad del elemento ---------- */
  const estiloDe = (el) => el.ownerDocument.defaultView.getComputedStyle(el);

  /* shortcut: solo mira ancestros; un fondo puesto por un hermano superpuesto no se detecta. */
  function fondoDe(el) {
    const capas = [];
    for (let n = el; n; n = n.parentElement) {
      const cs = estiloDe(n);
      if (cs.backgroundImage !== 'none') return null;
      const c = aRgba(cs.backgroundColor);
      if (!c) return null;
      capas.push(c);
      if (c[3] === 1) break;
    }
    return fondoCompuesto(capas);
  }

  function textoNombre(n) {
    if (n.nodeType === 3) return n.data;
    if (n.nodeType !== 1 || n.hidden || n.getAttribute('aria-hidden') === 'true' || n.matches('select, textarea')) return '';
    return n.getAttribute('aria-label') || (n.matches('img') ? n.getAttribute('alt') || '' : [...n.childNodes].map(textoNombre).join(' '));
  }
  function sinNombre(el) {
    if (!el.matches('button, a, input:not([type="hidden"]), select, textarea')) return false;
    if (el.matches('input[type="submit"], input[type="reset"]')) return false; // el navegador les pone nombre
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/);
    return ![
      el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('alt'),
      ...ids.map((id) => id && el.ownerDocument.getElementById(id)?.textContent),
      ...[...(el.labels || [])].map(textoNombre),
      el.matches('button, a') && [...el.childNodes].map(textoNombre).join(''),
      el.matches('input[type="button"]') && el.value
    ].some((t) => t && t.trim());
  }

  /* variables CSS de color declaradas en reglas que alcanzan al elemento o a sus ancestros (:root, tema activo, .marco…) */
  function tokensDe(el) {
    const nombres = new Set();
    const anotar = (st) => { for (const p of st) if (p.startsWith('--') && !/^--(me|tw)-/.test(p)) nombres.add(p); };
    const recorrer = (reglas) => {
      for (const r of reglas) {
        try {
          if (r.styleSheet) recorrer(r.styleSheet.cssRules);
          if (r.cssRules) recorrer(r.cssRules);
          if (r.selectorText && el.closest(r.selectorText)) anotar(r.style);
        } catch { /* selector u hoja que no se puede leer */ }
      }
    };
    for (const hoja of el.ownerDocument.styleSheets) {
      try { recorrer(hoja.cssRules); } catch { /* hoja de otro origen */ }
    }
    for (let n = el; n; n = n.parentElement) if (n.style) anotar(n.style);
    const cs = estiloDe(el);
    return [...nombres].map((nombre) => {
      const v = cs.getPropertyValue(nombre).trim();
      return [nombre, CSS.supports('color', v) ? aRgba(v) : null];
    }).filter(([, c]) => c);
  }
  const mismoColor = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= (i < 3 ? 1 : 0.01));

  function bloqueInspeccion(el) {
    const cs = estiloDe(el);
    const tokens = tokensDe(el);
    const conBorde = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none';
    const variables = {};
    [['color', 'color'], ['background-color', 'fondo'], conBorde && ['border-top-color', 'borde']].filter(Boolean).forEach(([prop, etiqueta]) => {
      const c = aRgba(cs.getPropertyValue(prop));
      if (!c || !c[3]) return;
      variables[prop === 'border-top-color' ? 'border-top' : prop] = { etiqueta, texto: tokens.filter(([, t]) => mismoColor(c, t)).map(([n]) => `var(${n})`).join(', ') };
    });
    const flexible = /flex|grid/.test(cs.display) && cs.gap !== 'normal';
    // shortcut: "border" se toma del lado superior; separar por lados si hace falta
    const css = ['display', 'width', 'height', 'padding', 'margin', flexible && 'gap', 'color', 'background-color',
      conBorde && 'border-top', 'border-radius', 'font-family', 'font-size', 'font-weight', 'line-height', 'box-shadow']
      .filter(Boolean)
      .map((p) => [p, cs.getPropertyValue(p)])
      .filter(([p, v]) => v && v !== 'auto' && !(p === 'box-shadow' && v === 'none'))
      .map(([p, v]) => `${p === 'border-top' ? 'border' : p}: ${v};${variables[p]?.texto ? ` /* ${variables[p].texto} */` : ''}`)
      .join('\n');

    const partes = [
      h('h3', {}, 'Inspección'),
      lista([
        ['Relleno (padding)', cs.padding], ['Margen (margin)', cs.margin], ['Espacio (gap)', flexible ? cs.gap : '—'],
        ...Object.values(variables).map((v) => [`Variable de ${v.etiqueta}`, v.texto || 'ninguna coincide'])
      ]),
      h('button', { type: 'button', onclick: () => copiarCss(css) }, 'Copiar CSS'),
      h('h3', {}, 'Accesibilidad')
    ];
    if (el.matches('input, select, textarea') || el.textContent.trim()) {
      const fondo = fondoDe(el), texto = aRgba(cs.color);
      if (!fondo || !texto) partes.push(h('p', {}, 'Contraste: no se puede calcular (hay una imagen o un degradado de fondo, o un color no reconocido).'));
      else {
        const valor = contraste(texto, fondo), minimo = minimoAA(parseFloat(cs.fontSize), +cs.fontWeight);
        let translucido = false;
        for (let n = el; n; n = n.parentElement) if (+estiloDe(n).opacity < 1) translucido = true;
        partes.push(h('p', { class: valor < minimo && 'me-falla' },
          `Contraste ${(Math.floor(valor * 100) / 100).toFixed(2)}:1 · ${valor >= minimo ? 'Aprobado' : 'No aprobado'} AA (mínimo ${minimo}:1)`,
          translucido && ' · aproximado: no cuenta la opacidad'));
      }
    } else partes.push(h('p', {}, 'Contraste: el elemento no tiene texto.'));
    if (sinNombre(el)) partes.push(h('p', { class: 'me-falla' }, 'Aviso: este control no tiene nombre accesible (texto, aria-label, etiqueta, title o alt).'));
    return partes;
  }

  async function copiarCss(css) {
    try {
      await navigator.clipboard.writeText(css);
      avisar('CSS copiado.');
    } catch {
      $('txtCambios').value = css;
      $('dlgCambios').showModal();
      copiar();
    }
  }

  function repintarPorItem(item) {
    if (esVivo(item)) aplicarEdicionesVivas();
    else if (esPantalla(item)) {
      if (item.dialogo) pintarDialogo();
      else pintarApp();
    } else {
      const c = cuerpoDe(item.obj, item.vi);
      if (c) pintarVariante(c);
    }
  }

  function editarItem(item, prop, valor) {
    const el = resolverElemento(item);
    valor = valor.trim();
    if (!el || (valor && !CSS.supports(prop, valor))) return false;
    const i = datos.ediciones.findIndex((e) => mismoElemento(e, item) && delContexto(e) && e.prop === prop);
    const previa = datos.ediciones[i];
    const antes = previa ? previa.antes : calculado(el, prop);
    if (i >= 0) datos.ediciones.splice(i, 1);
    if (valor) datos.ediciones.push({ ...item, estilo: estilo(), tema: tema(), prop, antes, despues: valor });
    return true;
  }

  function editar(prop, valor) {
    if (!editarItem(sel, prop, valor)) return false;
    guardar();
    repintarPorItem(sel);
    marcar();
    return true;
  }

  function editarGrupo(grupo, prop, valor) {
    valor = valor.trim();
    if (valor && !CSS.supports(prop, valor)) return false;
    let tocados = 0;
    const items = grupo.items || [];
    items.forEach((it) => { if (editarItem(it, prop, valor)) tocados++; });
    if (!tocados) return false;
    guardar();
    if (items.some(esVivo)) aplicarEdicionesVivas();
    if (items.some(esPantalla)) pintarApp();
    items.filter((x) => !esVivo(x) && !esPantalla(x)).forEach((x) => {
      const c = cuerpoDe(x.obj, x.vi);
      if (c) pintarVariante(c);
    });
    marcar();
    return true;
  }

  function quitarEdicion(ed) {
    datos.ediciones.splice(datos.ediciones.indexOf(ed), 1);
    guardar();
    repintarPorItem(ed);
    seleccionar(sel);
  }

  function campo(el, [prop, etiqueta, esColor], alCambiar) {
    const actual = calculado(el, prop);
    const texto = h('input', { type: 'text', value: actual, 'aria-label': etiqueta });
    const cambiar = (v) => {
      const ok = alCambiar ? alCambiar(prop, v) : editar(prop, v);
      if (ok) inspeccionar();
      else texto.setAttribute('aria-invalid', 'true');
    };
    texto.addEventListener('change', () => cambiar(texto.value));
    const muestra = esColor && h('input', { type: 'color', value: aHex(actual), 'aria-label': `Elegir ${etiqueta.toLowerCase()}` });
    if (muestra) muestra.addEventListener('change', () => cambiar(muestra.value));
    return h('div', { class: 'campo' }, h('span', {}, etiqueta), texto, muestra);
  }

  const lista = (pares) => h('dl', {}, pares.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  const donde = (x) => {
    const elem = x.etiqueta ? `${x.etiqueta} (${x.firma})` : x.firma;
    if (esGrupo(x)) return [x.grupoNombre || 'Grupo', nombreContexto(x)].filter(Boolean).join(' · ');
    if (esVivo(x)) return [etiquetaRuta(x.rutaApp), elem, nombreContexto(x)].filter(Boolean).join(' · ');
    if (esPantalla(x)) {
      const dlg = x.dialogo && mapaDialogos.get(x.dialogo)?.nombre;
      return [dlg ? `Diálogo ${dlg}` : null, elem, nombreContexto(x)].filter(Boolean).join(' · ');
    }
    return [x.vi !== undefined && nombreVariante(x.obj, x.vi), elem, nombreContexto(x)].filter(Boolean).join(' · ');
  };
  const nota = (x, texto, etiqueta, alQuitar) => h('div', { class: 'nota' },
    h('button', { type: 'button', 'aria-label': etiqueta, title: etiqueta, onclick: alQuitar }, '×'), h('small', {}, donde(x)), texto);

  function bloqueRenombrarRuta(rutaStr) {
    const inp = h('input', {
      type: 'text', value: nombreManualRuta(rutaStr),
      placeholder: nombresAutoRutas[rutaStr] ? `Auto: ${nombresAutoRutas[rutaStr]}` : 'Ej. Inicio, Facturas de compra…',
      'aria-label': 'Nombre legible de la ruta'
    });
    const aplicarNombre = () => {
      const val = inp.value.trim();
      if (val) datos.nombresRutas[rutaStr] = val;
      else delete datos.nombresRutas[rutaStr];
      guardar();
      construirCapas();
      inspeccionar();
    };
    inp.addEventListener('change', aplicarNombre);
    return [
      h('h3', {}, 'Nombre de la ruta'),
      h('div', { class: 'me-fila-ctrl' }, inp, h('button', { type: 'button', onclick: aplicarNombre }, 'Guardar'))
    ];
  }

  const pasos = () => [
    h('h3', {}, 'Cómo pedir un cambio'),
    h('ol', { class: 'me-pasos' },
      h('li', {}, 'Clic derecho sobre lo que quiere cambiar, o arrastre un recuadro.'),
      h('li', {}, 'En este panel cambie color o tamaño, o escriba un comentario.'),
      h('li', {}, 'Pulse "Copiar cambios" y pegue el texto a quien edite el código.')),
    h('p', {}, vistaActual === 'app'
      ? 'Con el izquierdo usa la app y suelta la selección; el recuadro también puede empezar en el margen. Nada de esto modifica archivos.'
      : 'Arrastre el fondo para moverse y use la rueda para acercar. Nada de esto modifica archivos.')
  ];

  function inspeccionar() {
    if (!sel) {
      inspector.replaceChildren(...(vistaActual === 'grupos'
        ? [h('h2', {}, 'Grupos'), h('p', {}, 'Cada ficha muestra una pieza compartida completa y qué apps la usan. Filtre por app para ver solo lo que le llega.'),
          h('p', {}, 'Para cambiarla o comentarla, ábrala en el catálogo.')]
        : pasos()));
      return;
    }

    if (esGrupo(sel)) {
      const g = obtenerGrupo(sel.grupoId);
      if (!g) { seleccionar(null); return; }
      const inpNombre = h('input', { type: 'text', value: g.nombre, 'aria-label': 'Nombre del grupo' });
      inpNombre.addEventListener('change', () => {
        const v = inpNombre.value.trim();
        if (v) { g.nombre = v; guardar(); construirCapas(); inspeccionar(); }
      });
      const muestra = (g.items || []).map(resolverElemento).find(Boolean);
      const caja = h('textarea', { rows: 3, 'aria-label': 'Comentario del grupo', placeholder: 'Escriba un comentario para todo el grupo' });
      const agregar = () => {
        const texto = caja.value.trim();
        if (!texto) return;
        datos.comentarios.push({ tipo: 'grupo', grupoId: g.id, grupoNombre: g.nombre, estilo: estilo(), tema: tema(), texto });
        guardar();
        inspeccionar();
      };
      caja.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) agregar(); });
      const partes = [
        h('h2', {}, h('span', { class: 'me-dot', style: `background:${g.color};margin-right:6px` }), g.nombre),
        h('div', { class: 'me-fila-ctrl' }, inpNombre,
          h('button', {
            type: 'button',
            onclick: () => {
              const n = datos.comentarios.filter((c) => c.grupoId === g.id).length;
              if (!confirm(`¿Borrar el grupo "${g.nombre}"${n ? ` y sus ${n} comentario(s)` : ''}?`)) return;
              datos.grupos = datos.grupos.filter((x) => x.id !== g.id);
              datos.comentarios = datos.comentarios.filter((c) => c.grupoId !== g.id);
              if (grupoActivoId === g.id) grupoActivoId = datos.grupos[0]?.id || null;
              guardar();
              aplicarMarcasGrupos();
              construirCapas();
              seleccionar(null);
            }
          }, 'Borrar')),
        h('h3', {}, 'Color del borde'),
        h('div', { class: 'me-colores' }, COLORES_GRUPO.map((c) => h('button', {
          type: 'button', class: 'me-color-btn' + (g.color === c ? ' activo' : ''), style: `background:${c}`,
          'aria-label': `Color ${c}`, onclick: () => { g.color = c; guardar(); aplicarMarcasGrupos(); construirCapas(); inspeccionar(); }
        }))),
        h('h3', {}, `Elementos en el grupo (${(g.items || []).length})`),
        (g.items || []).length
          ? h('div', { class: 'me-sel-lista' }, g.items.map((it) => h('div', { class: 'me-sel-item' },
            h('span', { title: descripcionItem(it) }, descripcionItem(it)),
            h('button', {
              type: 'button', title: 'Quitar del grupo', 'aria-label': 'Quitar del grupo',
              onclick: () => { g.items = g.items.filter((x) => !mismoElemento(x, it)); guardar(); aplicarMarcasGrupos(); construirCapas(); inspeccionar(); }
            }, '×'))))
          : h('p', {}, 'Con Ctrl+clic derecho añada elementos a este grupo.'),
        muestra
          ? [h('h3', {}, 'Editar estilos de todo el grupo'), ...PROPS.map((prop) => campo(muestra, prop, (p, v) => editarGrupo(g, p, v)))]
          : (g.items || []).length ? h('p', {}, 'Abra la ruta o pantalla donde están estos elementos para editar sus estilos en bloque.') : null,
        h('h3', {}, 'Comentarios del grupo'),
        ...datos.comentarios.filter((c) => esGrupo(c) && c.grupoId === g.id).map((c) => nota(c, c.texto, 'Borrar comentario', () => {
          if (!confirm('¿Borrar este comentario?')) return;
          datos.comentarios.splice(datos.comentarios.indexOf(c), 1);
          guardar();
          inspeccionar();
        })),
        caja, h('button', { type: 'button', class: 'principal', onclick: agregar }, 'Comentar grupo')
      ];
      inspector.replaceChildren(...partes.flat().filter(Boolean));
      return;
    }

    let titulo, fichaDatos, coincideItem;
    if (esVivo(sel)) {
      titulo = nombreRuta(sel.rutaApp) ? `${nombreRuta(sel.rutaApp)} (${sel.rutaApp})` : `App en vivo · ${sel.rutaApp}`;
      fichaDatos = [['Ruta', sel.rutaApp], ['Nombre', nombreRuta(sel.rutaApp) || '—'], ['Modo', 'Aplicación real']];
      coincideItem = (x) => esVivo(x) && x.rutaApp === sel.rutaApp;
    } else if (esPantalla(sel)) {
      const p = mapaPantallas.get(sel.pantalla);
      const d = sel.dialogo && mapaDialogos.get(sel.dialogo);
      if (!p) { inspector.replaceChildren(h('p', {}, 'Pantalla no disponible.')); return; }
      titulo = d ? `Diálogo · ${d.nombre}` : `${p.id} · ${p.nombre}`;
      fichaDatos = [
        ['Pantalla', `${p.id} · ${p.nombre}`],
        ...(d ? [['Diálogo', `${d.id} · ${d.nombre}`]] : []),
        ['Grupo', p.grupo || '—'],
        ['Origen', p.origen || '—']
      ];
      coincideItem = (x) => esPantalla(x) && x.pantalla === sel.pantalla && (sel.dialogo ? x.dialogo === sel.dialogo : !x.dialogo);
    } else {
      const o = objetos.get(sel.obj);
      if (!o) { inspector.replaceChildren(h('p', {}, 'Objeto no disponible.')); return; }
      titulo = `${sel.obj} · ${o.nombre}`;
      fichaDatos = [
        ['ID', sel.obj], ['Nombre', o.nombre], ['Origen', o.origen || '—'],
        ['Apps', (o.apps || []).join(', ') || '—'],
        ...(sel.vi !== undefined ? [['Variante', nombreVariante(sel.obj, sel.vi)]] : [])
      ];
      coincideItem = (x) => !esPantalla(x) && !esVivo(x) && !esGrupo(x) && x.obj === sel.obj;
    }

    const el = elementoSel();
    const escala = vistaActual === 'catalogo' ? vista.z : 1;
    const partes = [h('h2', {}, titulo), lista(fichaDatos)];
    if (esVivo(sel)) partes.push(...bloqueRenombrarRuta(sel.rutaApp));
    if (el) {
      const r = el.getBoundingClientRect();
      const grupoActual = grupoDeElemento(sel);
      const selGrupo = h('select', { 'aria-label': 'Grupo de color' },
        h('option', { value: '' }, 'Sin grupo'),
        ...datos.grupos.map((g) => h('option', { value: g.id, selected: grupoActual?.id === g.id }, g.nombre)));
      selGrupo.addEventListener('change', () => { asignarAGrupo(sel, selGrupo.value || null); inspeccionar(); });
      partes.push(
        h('h3', {}, sel.etiqueta ? `${sel.etiqueta} (${sel.firma})` : `Elemento ${sel.firma}`),
        lista([['Fuente', calculado(el, 'font-family')], ['Medida', `${Math.round(r.width / escala)} × ${Math.round(r.height / escala)} px`]]),
        h('div', { class: 'me-fila-ctrl' }, selGrupo,
          h('button', {
            type: 'button',
            onclick: () => { const g = crearGrupo(); asignarAGrupo(sel, g.id); seleccionar({ tipo: 'grupo', grupoId: g.id }); }
          }, '+ Nuevo grupo')),
        h('h3', {}, 'Estilos calculados (vaciar un campo quita la edición)'), ...PROPS.map((prop) => campo(el, prop)),
        ...bloqueInspeccion(el)
      );
    } else if (esPantalla(sel) || esVivo(sel)) {
      partes.push(...pasos());
    }

    const ediciones = datos.ediciones.filter(coincideItem);
    if (ediciones.length) {
      partes.push(h('h3', {}, 'Ediciones'),
        ...ediciones.map((e) => nota(e, `${e.prop}: ${e.antes} -> ${e.despues}`, 'Quitar edición', () => quitarEdicion(e))));
    }
    const caja = h('textarea', { rows: 3, 'aria-label': 'Nuevo comentario', placeholder: 'Escriba un comentario sobre este diseño' });
    const agregar = () => {
      const texto = caja.value.trim();
      if (!texto) return;
      datos.comentarios.push({ ...sel, estilo: estilo(), tema: tema(), texto });
      guardar();
      inspeccionar();
    };
    caja.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) agregar(); });
    partes.push(h('h3', {}, 'Comentarios'),
      ...datos.comentarios.filter(coincideItem).map((c) => nota(c, c.texto, 'Borrar comentario', () => {
        if (!confirm('¿Borrar este comentario?')) return;
        datos.comentarios.splice(datos.comentarios.indexOf(c), 1);
        guardar();
        inspeccionar();
      })),
      caja, h('button', { type: 'button', class: 'principal', onclick: agregar }, 'Comentar'));
    inspector.replaceChildren(...partes);
  }

  /* ---------- comentarios: lista y marcadores ---------- */
  const destino = ({ texto, estilo, tema, ...s }) => s;
  const claveComentario = (c) => JSON.stringify([c.estilo, c.tema, c.tipo, c.grupoId, c.obj, c.vi, c.pantalla, c.dialogo, c.rutaApp, c.ruta, c.firma]);
  const capaMarcas = h('div', { class: 'me-marcas' }); // fuera de los cuerpos: no altera ruta()/porRuta()
  document.body.append(capaMarcas);
  let marcas = [];

  /* La lista muestra todos; los marcadores, solo los del estilo y tema activos (como las ediciones). */
  function pintarComentarios() {
    const numeros = new Map(), enVista = new Map();
    const filas = datos.comentarios.map((c) => {
      const clave = claveComentario(c);
      if (!numeros.has(clave)) numeros.set(clave, numeros.size + 1);
      const n = numeros.get(clave);
      const deEstaVista = vistaActual === 'catalogo' ? !esPantalla(c) && !esVivo(c) && !esGrupo(c) : appEnVivo ? esVivo(c) : esPantalla(c);
      if (c.ruta !== undefined && deEstaVista && delContexto(c)) {
        if (!enVista.has(clave)) enVista.set(clave, { n, item: destino(c), textos: [] });
        enVista.get(clave).textos.push(c.texto);
      }
      const lugar = [!esVivo(c) && !esGrupo(c) && (c.obj || c.pantalla), donde(c)].filter(Boolean).join(' · ');
      return h('button', {
        type: 'button', class: 'capas-obj me-com', title: `${lugar}\n${c.texto}`, 'data-busca': plano(`${c.texto} ${lugar}`),
        onclick: () => irAComentario(c)
      }, h('b', {}, String(n)), h('span', {}, c.texto, h('small', {}, lugar)));
    });
    marcas = [...enVista.values()].map(({ n, item, textos }) => ({
      item,
      boton: h('button', {
        type: 'button', class: 'me-marca', hidden: true, title: textos.join('\n'), 'aria-label': `Comentario ${n}: ${textos.join('. ')}`,
        onclick: () => seleccionar({ ...item })
      }, String(n))
    }));
    capaMarcas.replaceChildren(...marcas.map((m) => m.boton));
    const seccion = $('me-comentarios');
    if (seccion) {
      seccion.replaceChildren(h('summary', {}, `Comentarios (${datos.comentarios.length})`), ...filas);
      filtrarCapas($('buscar').value);
    }
  }

  /* Esquina superior derecha de la parte visible del elemento, en coordenadas de la ventana; null si no se ve.
     shortcut: no detecta que un modal de la app lo tape. */
  function puntoVisible(el) {
    const caja = el.getBoundingClientRect();
    if ((!caja.width && !caja.height) || estiloDe(el).visibility === 'hidden') return null;
    let { left: x0, top: y0, right: x1, bottom: y1 } = caja;
    const recortar = (r) => { x0 = Math.max(x0, r.left); y0 = Math.max(y0, r.top); x1 = Math.min(x1, r.right); y1 = Math.min(y1, r.bottom); };
    const doc = el.ownerDocument;
    for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
      if (estiloDe(p).overflow !== 'visible') recortar(p.getBoundingClientRect());
    }
    if (doc !== document) {
      recortar({ left: 0, top: 0, right: doc.documentElement.clientWidth, bottom: doc.documentElement.clientHeight });
      const f = appFrame.getBoundingClientRect(), dx = f.left + appFrame.clientLeft, dy = f.top + appFrame.clientTop;
      x0 += dx; x1 += dx; y0 += dy; y1 += dy;
      recortar(vistaApp.getBoundingClientRect());
    }
    return x1 < x0 || y1 < y0 ? null : [x1, y0];
  }
  /* cada fotograma: sigue scroll, zoom y repintados sin tener que escuchar cada uno */
  /* shortcut: relocaliza cada marcador en cada fotograma; con cientos de comentarios, cachear el elemento. */
  function seguirMarcas() {
    for (const { item, boton } of marcas) {
      const tapado = esPantalla(item) && !item.dialogo && dialogoActivo;
      const el = !tapado && resolverElemento(item);
      const p = el && puntoVisible(el);
      boton.hidden = !p;
      if (p) boton.style.transform = `translate(${p[0] - 4}px, ${p[1] - 14}px)`;
    }
    requestAnimationFrame(seguirMarcas);
  }

  function irAComentario(c) {
    if (c.estilo !== estilo() || c.tema !== tema()) cambiarApariencia(c.estilo, c.tema);
    const s = destino(c);
    if (esGrupo(c)) {
      const perdido = !obtenerGrupo(c.grupoId);
      if (perdido) { // comentario huérfano: se rehace su grupo para poder leerlo, completarlo o borrarlo
        datos.grupos.push({ id: c.grupoId, nombre: c.grupoNombre || 'Grupo recuperado', color: COLORES_GRUPO[0], items: [] });
        guardar();
        construirCapas();
      }
      seleccionar(s);
      if (perdido) avisar('Grupo recuperado sin sus elementos: añádalos con Ctrl+clic derecho.');
      return;
    }
    const vistaDestino = esVivo(c) || esPantalla(c) ? 'app' : 'catalogo';
    if (vistaActual !== vistaDestino) cambiarVista(vistaDestino);
    let aviso = '';
    if (esVivo(c)) {
      if (!appEnVivo) aviso = 'Ese comentario es de la app en vivo: enciéndala para ver el elemento.';
      else if (rutaActualVivo() !== c.rutaApp) {
        try { appFrame.contentWindow.location.href = c.rutaApp; } catch { appFrame.src = c.rutaApp; }
      }
    } else if (esPantalla(c)) {
      if (appEnVivo) aviso = 'Ese comentario es de la pantalla recreada; con la app en vivo no se muestra.';
      else {
        if (pantallaActiva !== c.pantalla) irPantalla(c.pantalla);
        if (c.dialogo) abrirDialogo(c.dialogo);
        else cerrarDialogo();
      }
    }
    seleccionar(s);
    if (vistaDestino === 'catalogo') centrar(c.obj);
    if (aviso) avisar(aviso);
    else if (c.ruta !== undefined) mostrarElemento(s, 20);
  }
  /* la app en vivo puede tardar en pintar: reintenta unos 5 segundos */
  function mostrarElemento(s, intentos) {
    if (sel !== s) return;
    const el = resolverElemento(s);
    if (!el) {
      if (intentos) setTimeout(() => mostrarElemento(s, intentos - 1), 250);
      else avisar('No se encontró el elemento comentado (puede haber cambiado).');
      return;
    }
    seleccionar(s);
    if (!el.getClientRects().length) { avisar('El elemento está oculto (otra pestaña o estado).'); return; }
    if (vistaActual === 'app') { el.scrollIntoView({ block: 'center', inline: 'nearest' }); return; }
    const r = el.getBoundingClientRect(), l = lienzo.getBoundingClientRect();
    if (r.left < l.left || r.top < l.top || r.right > l.right || r.bottom > l.bottom) {
      vista.x += l.left + l.width / 2 - (r.left + r.width / 2);
      vista.y += l.top + l.height / 2 - (r.top + r.height / 2);
      aplicarVista();
    }
  }

  /* ---------- atajos de teclado ---------- */
  const ATAJOS = [
    ['Clic izquierdo', 'Usar la app y soltar la selección'], ['Clic derecho', 'Elegir y comentar; arrastrando, recuadro'],
    ['C', 'Comentar lo seleccionado'],
    ['Ctrl+clic derecho', 'Añadir o quitar del grupo'], ['?', 'Ver esta ayuda'], ['Esc', 'Quitar la selección o cerrar']
  ];
  const ayuda = h('dialog', { 'aria-label': 'Atajos de teclado' },
    h('h2', {}, 'Atajos de teclado'),
    h('ul', {}, ATAJOS.map(([tecla, que]) => h('li', {}, h('kbd', {}, tecla), ` ${que}`))),
    h('p', {}, 'No actúan mientras escribe en un campo.'),
    h('form', { method: 'dialog' }, h('button', {}, 'Cerrar')));
  document.body.append(ayuda);
  $('btnCopiar').before(h('button', { type: 'button', title: 'Atajos de teclado (tecla ?)', onclick: () => ayuda.showModal() }, 'Atajos (?)'));

  const CAMPOS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), '
    + '[role="textbox"], [role="searchbox"], [role="combobox"], [role="listbox"], [role="menu"], [role="grid"], [role="spinbutton"]';
  function atajo(e) {
    if (e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const origen = e.composedPath()[0];
    if (origen.isContentEditable || origen.closest?.(CAMPOS)) return;
    if (origen.ownerDocument?.querySelector('dialog[open], [aria-modal="true"]')) return; // modal de la app
    const tecla = e.key.toLowerCase();
    if (tecla === 'c') {
      if (!sel || !enfocarComentario()) avisar('Seleccione primero lo que quiere comentar.');
    } else if (tecla === '?') { window.focus(); ayuda.showModal(); }
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', atajo);

  /* ---------- capas ---------- */
  function seccionGrupos() {
    const inpNuevo = h('input', { type: 'text', placeholder: 'Nuevo grupo…', 'aria-label': 'Nombre del nuevo grupo' });
    const crear = () => {
      const g = crearGrupo(inpNuevo.value);
      inpNuevo.value = '';
      seleccionar({ tipo: 'grupo', grupoId: g.id });
    };
    inpNuevo.addEventListener('keydown', (e) => { if (e.key === 'Enter') crear(); });
    return h('details', { open: true }, h('summary', {}, `Grupos (${datos.grupos.length})`),
      h('div', { class: 'me-grupo-nuevo' }, inpNuevo, h('button', { type: 'button', onclick: crear }, '+')),
      datos.grupos.map((g) => h('button', {
        type: 'button', class: 'capas-obj' + (g.id === grupoActivoId ? ' activo' : ''),
        'data-grupo': g.id, 'data-busca': plano(g.nombre),
        onclick: () => seleccionar({ tipo: 'grupo', grupoId: g.id })
      },
      h('span', { class: 'me-dot', style: `background:${g.color};align-self:center` }),
      h('span', {}, g.nombre),
      h('span', { class: 'cuenta' }, String((g.items || []).length)))));
  }

  function construirCapas() {
    const bloques = [vistaActual === 'grupos' ? capasGrupos() : seccionGrupos(), h('details', { id: 'me-comentarios', open: true })];
    if (vistaActual === 'grupos') {
      // la lista de compartidos ya va arriba
    } else if (vistaActual === 'app' && appEnVivo) {
      const rutas = [...rutasVisitadas].sort();
      bloques.push(h('details', { open: true }, h('summary', {}, 'Rutas en vivo'),
        rutas.map((r) => {
          const nom = nombreRuta(r);
          return h('div', { class: 'me-ruta-fila' },
            h('button', {
              type: 'button', class: 'capas-obj', 'data-ruta': r, 'data-busca': plano(`${nom} ${r}`),
              title: r,
              onclick: () => { try { appFrame.contentWindow.location.href = r; } catch { appFrame.src = r; } }
            }, h('span', {}, nom || r), nom && h('b', {}, r), h('span', { class: 'cuenta', 'data-cuenta': `vivo:${r}` })),
            h('button', {
              type: 'button', class: 'me-renombrar', title: 'Poner nombre a esta ruta', 'aria-label': `Renombrar ruta ${r}`,
              onclick: () => {
                const nuevo = prompt(`Nombre legible para la ruta "${r}":`, nom);
                if (nuevo === null) return;
                const limpio = nuevo.trim();
                if (limpio) datos.nombresRutas[r] = limpio;
                else delete datos.nombresRutas[r];
                guardar();
                construirCapas();
                if (esVivo(sel) && sel.rutaApp === r) inspeccionar();
              }
            }, '✎'));
        })));
    } else if (vistaActual === 'app') {
      const grupos = new Map();
      pantallas.forEach((p) => {
        const g = p.grupo || 'Pantallas';
        if (!grupos.has(g)) grupos.set(g, []);
        grupos.get(g).push(p);
      });
      grupos.forEach((listaPan, nombreGrupo) => {
        bloques.push(h('details', { open: true }, h('summary', {}, nombreGrupo),
          listaPan.map((p) => h('button', {
            type: 'button', class: 'capas-obj', 'data-pan': p.id, 'data-busca': plano(`${p.id} ${p.nombre} ${p.grupo || ''}`),
            onclick: () => irPantalla(String(p.id))
          }, h('b', {}, p.id), h('span', {}, p.nombre), h('span', { class: 'cuenta', 'data-cuenta': `pan:${p.id}` })))));
      });
      if (mapaDialogos.size) {
        bloques.push(h('details', { open: true }, h('summary', {}, 'Diálogos'),
          [...mapaDialogos.values()].map((d) => h('button', {
            type: 'button', class: 'capas-obj', 'data-dlg': d.id, 'data-busca': plano(`${d.id} ${d.nombre}`),
            onclick: () => { if (pantallaActiva !== d.pantallaId) irPantalla(d.pantallaId); abrirDialogo(String(d.id)); }
          }, h('b', {}, d.id), h('span', {}, d.nombre), h('span', { class: 'cuenta', 'data-cuenta': `dlg:${d.id}` })))));
      }
    } else {
      modulos.forEach((m) => {
        bloques.push(h('details', { open: true }, h('summary', {}, `${m.id} · ${m.nombre}`),
          (m.objetos || []).map((o) => h('button', {
            type: 'button', class: 'capas-obj', 'data-obj': o.id, 'data-busca': plano(`${o.id} ${o.nombre}`),
            onclick: () => { seleccionar({ obj: String(o.id) }); centrar(String(o.id)); }
          }, h('b', {}, o.id), h('span', {}, o.nombre), h('span', { class: 'cuenta', 'data-cuenta': o.id })))));
      });
    }
    $('capas').replaceChildren(...bloques);
    filtrarCapas($('buscar').value);
    contar();
    marcar();
  }

  function filtrarCapas(valor) {
    const q = plano((valor || '').trim());
    $('capas').querySelectorAll('details').forEach((d) => {
      const botones = [...d.querySelectorAll('.capas-obj')];
      botones.forEach((b) => {
        const oculto = !b.dataset.busca.includes(q);
        const fila = b.closest('.me-ruta-fila');
        if (fila) fila.hidden = oculto;
        else b.hidden = oculto;
      });
      d.hidden = botones.length > 0 && botones.every((b) => !b.dataset.busca.includes(q));
      if (q) d.open = true;
    });
  }
  $('buscar').addEventListener('input', (e) => filtrarCapas(e.target.value));

  function contar() {
    const total = datos.ediciones.length + datos.comentarios.length + datos.grupos.length;
    $('btnCopiar').textContent = total ? `Copiar cambios (${total})` : 'Copiar cambios';
    document.querySelectorAll('[data-cuenta]').forEach((n) => {
      const clave = n.dataset.cuenta;
      let c = 0;
      if (clave.startsWith('vivo:')) {
        const r = clave.slice(5);
        c = datos.comentarios.filter((x) => esVivo(x) && x.rutaApp === r).length;
      } else if (clave.startsWith('pan:')) {
        const pid = clave.slice(4);
        c = datos.comentarios.filter((x) => esPantalla(x) && x.pantalla === pid && !x.dialogo).length;
      } else if (clave.startsWith('dlg:')) {
        const did = clave.slice(4);
        c = datos.comentarios.filter((x) => esPantalla(x) && x.dialogo === did).length;
      } else {
        c = datos.comentarios.filter((x) => !esPantalla(x) && !esVivo(x) && !esGrupo(x) && x.obj === clave).length;
      }
      n.textContent = c || '';
      n.hidden = !c;
      n.title = `${c} comentario(s)`;
    });
    pintarComentarios();
  }

  /* ---------- copiar cambios ---------- */
  function informe() {
    const elemInfo = (x) => x.firma ? ` | elemento: ${x.etiqueta ? `${x.etiqueta} ` : ''}${x.firma} [${x.ruta}]` : '';
    const linea = (x) => {
      if (esGrupo(x)) return `- Grupo "${x.grupoNombre || obtenerGrupo(x.grupoId)?.nombre || x.grupoId}" | estilo: ${nombreContexto(x)}`;
      if (esVivo(x)) return `- App en vivo ${etiquetaRuta(x.rutaApp)} | estilo: ${nombreContexto(x)}${elemInfo(x)}`;
      if (esPantalla(x)) {
        const p = mapaPantallas.get(x.pantalla);
        const d = x.dialogo && mapaDialogos.get(x.dialogo);
        const titulo = d ? `Diálogo ${x.dialogo} (${d.nombre}) en ${x.pantalla}` : `Pantalla ${x.pantalla} ${p?.nombre || ''}`;
        return `- ${titulo} | estilo: ${nombreContexto(x)}${elemInfo(x)}`
          + (p?.origen ? ` | origen: ${p.origen}` : '');
      }
      const orig = objetos.get(x.obj)?.origen;
      return `- ${x.obj} ${objetos.get(x.obj)?.nombre || '(objeto no cargado)'} | variante: ${x.vi === undefined ? '(objeto)' : nombreVariante(x.obj, x.vi)}`
        + ` | estilo: ${nombreContexto(x)}${elemInfo(x)}`
        + (orig ? ` | origen: ${orig}` : '');
    };
    const claveOrden = (x) => esGrupo(x) ? `3:${x.grupoId}` : esVivo(x) ? `2:${x.rutaApp}` : esPantalla(x) ? `1:${x.pantalla}:${x.dialogo || ''}` : `0:${x.obj}`;
    const orden = (a, b) => claveOrden(a).localeCompare(claveOrden(b));
    const gr = datos.grupos.map((g) => `- ${g.nombre} (${g.color}, ${(g.items || []).length} elem.)\n`
      + ((g.items || []).map((it) => `  * ${descripcionItem(it)} [${it.ruta ?? ''}]`).join('\n') || '  (sin elementos)'));
    const ed = [...datos.ediciones].sort(orden).map((e) => `${linea(e)}\n  ${e.prop}: antes "${e.antes}" -> después "${e.despues}"`);
    const co = [...datos.comentarios].sort(orden).map((c) => `${linea(c)}\n  ${c.texto.replace(/\n/g, '\n  ')}`);
    return `CAMBIOS MAPA ${raiz.dataset.proyecto}\n\nGRUPOS (${gr.length})\n${gr.join('\n') || '(ninguno)'}\n\nEDICIONES (${ed.length})\n${ed.join('\n') || '(ninguna)'}\n\nCOMENTARIOS (${co.length})\n${co.join('\n') || '(ninguno)'}\n`;
  }
  async function copiar() {
    const caja = $('txtCambios');
    let ok = true;
    try { await navigator.clipboard.writeText(caja.value); }
    catch { caja.select(); ok = document.execCommand('copy'); }
    avisar(ok ? 'Cambios copiados.' : 'Copie el texto manualmente (Ctrl+C).');
  }
  $('btnCopiar').addEventListener('click', () => {
    $('txtCambios').value = informe();
    $('dlgCambios').showModal();
    copiar();
  });
  $('btnCopiarTexto').addEventListener('click', copiar);

  /* ---------- vista, modo, estilo y tema ---------- */
  function cambiarVista(v) {
    vistaActual = VISTAS.includes(v) ? v : 'catalogo';
    datos.vista = vistaActual;
    const enApp = vistaActual === 'app', enCatalogo = vistaActual === 'catalogo';
    lienzo.hidden = !enCatalogo;
    vistaApp.hidden = !enApp;
    vistaGrupos.hidden = vistaActual !== 'grupos';
    $('ctrlCatalogo').hidden = !enCatalogo;
    $('ctrlApp').hidden = !enApp;
    $('btnVistaApp').classList.toggle('principal', enApp);
    $('btnVistaCatalogo').classList.toggle('principal', enCatalogo);
    $('btnVistaGrupos')?.classList.toggle('principal', vistaActual === 'grupos');
    appMarco.hidden = appEnVivo;
    appFrame.hidden = !appEnVivo;
    $('selEstilo').closest('label').hidden = enAppReal();
    guardar();
    construirCapas();
    if (enApp) {
      if (appEnVivo) {
        if (!appFrame.getAttribute('src')) appFrame.src = '/';
        pintarApp();
        seleccionar({ tipo: 'vivo', rutaApp: rutaActualVivo() });
      } else {
        pintarApp();
        seleccionar(pantallaActiva ? { tipo: 'pantalla', pantalla: pantallaActiva } : null);
      }
    } else if (!enCatalogo) {
      pintarGrupos();
      seleccionar(null);
    } else {
      mundo.querySelectorAll('.vcuerpo').forEach(pintarVariante); // el tema pudo cambiar estando en la app
      seleccionar(null);
      ajustar();
    }
  }

  function cambiarDispositivo(ancho) {
    appContenedor.style.setProperty('--me-app-ancho', ancho || '100%');
    datos.dispositivo = ancho;
    guardar();
  }

  function apariencia(e, t) {
    const estilos = [...$('selEstilo').options].map((o) => o.value);
    raiz.dataset.estilo = datos.estilo = estilos.includes(e) ? e : estilos[0];
    raiz.dataset.theme = datos.tema = t === 'dark' ? 'dark' : 'light';
    raiz.classList.toggle('dark', t === 'dark');
    $('selEstilo').value = raiz.dataset.estilo;
    $('btnTema').textContent = tema() === 'dark' ? 'Modo claro' : 'Modo oscuro';
  }
  function cambiarApariencia(e, t) {
    apariencia(e, t);
    guardar();
    mundo.querySelectorAll('.vcuerpo').forEach(pintarVariante);
    if (vistaActual === 'app') pintarApp();
    if (vistaActual === 'grupos') pintarGrupos();
    aplicarMarcasGrupos();
    seleccionar(sel);
  }

  $('btnVistaApp').addEventListener('click', () => cambiarVista('app'));
  $('btnVistaCatalogo').addEventListener('click', () => cambiarVista('catalogo'));
  $('btnVistaGrupos')?.addEventListener('click', () => cambiarVista('grupos'));
  const refrescarGrupos = () => { if (vistaActual === 'grupos') cambiarVista('grupos'); };
  document.head.append(h('script', { src: 'compartidos.js', onload: refrescarGrupos, onerror: refrescarGrupos }));
  $('selDispositivo').addEventListener('change', (e) => cambiarDispositivo(e.target.value));
  $('selEstilo').addEventListener('change', (e) => cambiarApariencia(e.target.value, tema()));
  $('btnTema').addEventListener('click', () => cambiarApariencia(raiz.dataset.estilo, tema() === 'dark' ? 'light' : 'dark'));
  $('btnAjustar').addEventListener('click', ajustar);
  $('btnMas').addEventListener('click', () => zoomEn(1.25));
  $('btnMenos').addEventListener('click', () => zoomEn(0.8));

  apariencia(datos.estilo, datos.tema || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  if (datos.dispositivo) {
    $('selDispositivo').value = datos.dispositivo;
    appContenedor.style.setProperty('--me-app-ancho', datos.dispositivo);
  }
  construir();
  cambiarVista(vistaActual);
  seguirMarcas();

  if (location.protocol.startsWith('http')) {
    fetch('/__mapa_meta__')
      .then((r) => (r.ok ? r.json() : null))
      .then((meta) => {
        if (meta?.modo === 'estatico') avisar(`App apagada: está viendo la recreación. Para verla en vivo, enciéndala en ${meta.url_app} y recargue (F5).`);
        if (!meta || meta.modo !== 'vivo') return;
        appEnVivo = true;
        avisar(meta.lectura === 'true' ? 'Modo lectura: es su app real; desde el mapa no se guarda nada.' : `Conectado a ${meta.url_app}`);
        cambiarVista(vistaActual);
      })
      .catch(() => {});
  }
})();
