/* Motor del mapa visual. Sin dependencias; funciona con file://. */
(function () {
  'use strict';

  const CLAVE = 'map-editor-v1:' + document.documentElement.dataset.proyecto;
  const PROPS = [ // [propiedad CSS, etiqueta, es color]
    ['color', 'Color', true], ['background-color', 'Fondo', true], ['border', 'Borde'],
    ['border-radius', 'Radio'], ['font-size', 'Tamaño']
  ];
  const $ = (id) => document.getElementById(id);
  const raiz = document.documentElement;
  const lienzo = $('lienzo'), mundo = $('mundo'), inspector = $('inspector');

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
  const plano = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const avisar = (t) => { $('aviso').textContent = t; };

  /* ---------- datos ---------- */
  const modulos = ((window.MAPA && window.MAPA.modulos) || []).filter(Boolean)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const objetos = new Map();
  modulos.forEach((m) => (m.objetos || []).forEach((o) => objetos.set(String(o.id), o)));

  const datos = { comentarios: [], ediciones: [] };
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (crudo) {
      try { Object.assign(datos, JSON.parse(crudo)); }
      catch { localStorage.setItem(CLAVE + '-danado', crudo); avisar('Datos guardados ilegibles; se conservó una copia.'); }
    }
  } catch { avisar('Sin almacenamiento: los cambios se perderán al cerrar.'); }

  function guardar() {
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); }
    catch { avisar('No se pudo guardar. Use "Copiar cambios" antes de cerrar.'); }
    contar();
  }

  const estilo = () => raiz.dataset.estilo;
  const tema = () => raiz.dataset.theme;
  const nombreContexto = (x) => `${x.estilo === 'actual' ? 'Actual' : x.estilo}, ${x.tema === 'dark' ? 'oscuro' : 'claro'}`;
  const nombreVariante = (id, vi) => objetos.get(id)?.variantes?.[vi]?.nombre || `Variante ${vi + 1}`;

  /* ---------- elementos dentro de una variante ---------- */
  const firma = (el) => el.tagName.toLowerCase() + [...el.classList].filter((c) => c !== 'me-sel').map((c) => '.' + c).join('');
  function ruta(el, cuerpo) {
    const r = [];
    for (; el !== cuerpo; el = el.parentElement) r.unshift([...el.parentElement.children].indexOf(el));
    return r.join('.');
  }
  const porRuta = (cuerpo, r) => r.split('.').reduce((n, i) => n && n.children[i], cuerpo);
  const cuerpoDe = (id, vi) => [...mundo.querySelectorAll('.vcuerpo')].find((c) => c.dataset.obj === id && +c.dataset.vi === vi);
  const mismoElemento = (a, b) => a.obj === b.obj && a.vi === b.vi && a.ruta === b.ruta && a.firma === b.firma;
  const delContexto = (x) => x.estilo === estilo() && x.tema === tema();

  function pintarVariante(cuerpo) {
    const id = cuerpo.dataset.obj, vi = +cuerpo.dataset.vi;
    cuerpo.innerHTML = objetos.get(id).variantes[vi].html || ''; // html de objetos/*.js: código propio, no texto del usuario
    datos.ediciones.filter((e) => e.obj === id && e.vi === vi && delContexto(e)).forEach((e) => {
      const el = porRuta(cuerpo, e.ruta);
      if (el && firma(el) === e.firma) el.style.setProperty(e.prop, e.despues, 'important');
    });
  }

  /* ---------- lienzo ---------- */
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
    // lo que no cabe en una columna (tablas, bloques web) ocupa las dos
    [...mundo.querySelectorAll('.tarjeta')]
      .filter((t) => [...t.querySelectorAll('.vcuerpo')].some((c) => c.scrollWidth > c.clientWidth + 1))
      .forEach((t) => t.classList.add('ancha'));
  }

  /* ---------- paneo y zoom ---------- */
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
    if (espacio || e.button === 1 || (e.button === 0 && !e.target.closest('.tarjeta'))) {
      e.preventDefault();
      arrastre = { x: e.clientX - vista.x, y: e.clientY - vista.y, x0: e.clientX, y0: e.clientY, fondo: !espacio && e.button === 0 };
      lienzo.setPointerCapture(e.pointerId);
      lienzo.classList.add('arrastrando');
      return;
    }
    // se selecciona en pointerdown porque los controles deshabilitados no emiten click
    const cuerpo = e.button === 0 && e.target.closest('.vcuerpo');
    if (cuerpo) {
      const vi = +cuerpo.dataset.vi, el = e.target;
      seleccionar(el === cuerpo ? { obj: cuerpo.dataset.obj, vi } : { obj: cuerpo.dataset.obj, vi, ruta: ruta(el, cuerpo), firma: firma(el) });
    }
  });
  lienzo.addEventListener('pointermove', (e) => {
    if (!arrastre) return;
    vista.x = e.clientX - arrastre.x;
    vista.y = e.clientY - arrastre.y;
    aplicarVista();
  });
  const soltar = (e) => {
    if (arrastre?.fondo && e.type === 'pointerup' && Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0) < 3) seleccionar(null);
    arrastre = null;
    lienzo.classList.remove('arrastrando');
  };
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);
  lienzo.addEventListener('scroll', () => { lienzo.scrollTop = lienzo.scrollLeft = 0; }); // el foco no debe desplazar el visor

  /* Los objetos son muestras: ni navegan, ni envían, ni reciben foco con el ratón. */
  for (const tipo of ['click', 'auxclick', 'dblclick', 'submit', 'mousedown', 'dragstart', 'keydown']) {
    mundo.addEventListener(tipo, (e) => {
      if (!e.target.closest('.vcuerpo') || (tipo === 'keydown' && e.key !== 'Enter')) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }
  document.addEventListener('keydown', (e) => {
    if ($('dlgCambios').open) return;
    if (e.key === 'Escape') seleccionar(null);
    if (e.code !== 'Space' || e.target.closest('.barra, .panel, .titulo')) return;
    e.preventDefault();
    marcarEspacio(true);
  });
  document.addEventListener('keyup', (e) => { if (e.code === 'Space' && espacio) { e.preventDefault(); marcarEspacio(false); } });
  window.addEventListener('blur', () => marcarEspacio(false));

  /* ---------- selección e inspector ---------- */
  let sel = null; // { obj, vi?, ruta?, firma? }
  function elementoSel() {
    if (!sel || sel.ruta === undefined) return null;
    const c = cuerpoDe(sel.obj, sel.vi), el = c && porRuta(c, sel.ruta);
    return el && firma(el) === sel.firma ? el : null;
  }
  function marcar() {
    mundo.querySelectorAll('.me-sel').forEach((n) => n.classList.remove('me-sel'));
    elementoSel()?.classList.add('me-sel');
    document.querySelectorAll('.tarjeta, .capas-obj').forEach((n) => {
      n.classList.toggle(n.classList.contains('tarjeta') ? 'activa' : 'activo', n.dataset.obj === sel?.obj);
    });
  }
  function seleccionar(s) {
    sel = s;
    marcar();
    inspeccionar();
  }

  const pincel = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  function aHex(valor) { // cualquier color CSS (rgb, oklch...) a #rrggbb
    pincel.clearRect(0, 0, 1, 1);
    pincel.fillStyle = '#000';
    pincel.fillStyle = valor;
    pincel.fillRect(0, 0, 1, 1);
    return '#' + [...pincel.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('');
  }
  function calculado(el, prop) {
    const cs = getComputedStyle(el);
    return cs.getPropertyValue(prop) || (prop === 'border' ? cs.getPropertyValue('border-top') : '');
  }

  function editar(prop, valor) { // devuelve false si el valor no es CSS válido
    const el = elementoSel();
    valor = valor.trim();
    if (!el || (valor && !CSS.supports(prop, valor))) return false;
    const i = datos.ediciones.findIndex((e) => mismoElemento(e, sel) && delContexto(e) && e.prop === prop);
    const previa = datos.ediciones[i];
    const antes = previa ? previa.antes : calculado(el, prop);
    if (i >= 0) datos.ediciones.splice(i, 1);
    if (valor) datos.ediciones.push({ ...sel, estilo: estilo(), tema: tema(), prop, antes, despues: valor });
    guardar();
    pintarVariante(cuerpoDe(sel.obj, sel.vi));
    marcar();
    return true;
  }
  function quitarEdicion(ed) {
    datos.ediciones.splice(datos.ediciones.indexOf(ed), 1);
    guardar();
    const c = cuerpoDe(ed.obj, ed.vi);
    if (c) pintarVariante(c);
    seleccionar(sel);
  }

  function campo(el, [prop, etiqueta, esColor]) {
    const actual = calculado(el, prop);
    const texto = h('input', { type: 'text', value: actual, 'aria-label': etiqueta });
    const cambiar = (v) => {
      if (editar(prop, v)) inspeccionar();
      else texto.setAttribute('aria-invalid', 'true');
    };
    texto.addEventListener('change', () => cambiar(texto.value));
    const muestra = esColor && h('input', { type: 'color', value: aHex(actual), 'aria-label': `Elegir ${etiqueta.toLowerCase()}` });
    if (muestra) muestra.addEventListener('change', () => cambiar(muestra.value));
    return h('div', { class: 'campo' }, h('span', {}, etiqueta), texto, muestra);
  }

  const lista = (pares) => h('dl', {}, pares.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  const donde = (x) => [x.vi !== undefined && nombreVariante(x.obj, x.vi), x.firma, nombreContexto(x)].filter(Boolean).join(' · ');
  const nota = (x, texto, etiqueta, alQuitar) => h('div', { class: 'nota' },
    h('button', { type: 'button', 'aria-label': etiqueta, title: etiqueta, onclick: alQuitar }, '×'), h('small', {}, donde(x)), texto);

  function inspeccionar() {
    const o = sel && objetos.get(sel.obj);
    if (!o) {
      inspector.replaceChildren(h('p', {}, 'Seleccione un objeto en las capas o un elemento en el lienzo.'),
        h('p', {}, 'Arrastre el fondo (o espacio y arrastrar) para moverse; use la rueda para acercar.'));
      return;
    }
    const el = elementoSel();
    const partes = [
      h('h2', {}, `${sel.obj} · ${o.nombre}`),
      lista([['ID', sel.obj], ['Nombre', o.nombre], ['Origen', o.origen || '—'], ['Apps', (o.apps || []).join(', ') || '—'],
        ...(sel.vi !== undefined ? [['Variante', nombreVariante(sel.obj, sel.vi)]] : [])])
    ];
    if (el) {
      const r = el.getBoundingClientRect();
      partes.push(h('h3', {}, `Elemento ${sel.firma}`),
        lista([['Fuente', calculado(el, 'font-family')], ['Medida', `${Math.round(r.width / vista.z)} × ${Math.round(r.height / vista.z)} px`]]),
        h('h3', {}, 'Estilos calculados (vaciar un campo quita la edición)'), ...PROPS.map((p) => campo(el, p)));
    }
    const ediciones = datos.ediciones.filter((e) => e.obj === sel.obj);
    if (ediciones.length) {
      partes.push(h('h3', {}, 'Ediciones'),
        ...ediciones.map((e) => nota(e, `${e.prop}: ${e.antes} -> ${e.despues}`, 'Quitar edición', () => quitarEdicion(e))));
    }
    const caja = h('textarea', { rows: 3, 'aria-label': 'Nuevo comentario', placeholder: 'Escriba un comentario' });
    const agregar = () => {
      const texto = caja.value.trim();
      if (!texto) return;
      datos.comentarios.push({ ...sel, estilo: estilo(), tema: tema(), texto });
      guardar();
      inspeccionar();
    };
    caja.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) agregar(); });
    partes.push(h('h3', {}, 'Comentarios'),
      ...datos.comentarios.filter((c) => c.obj === sel.obj).map((c) => nota(c, c.texto, 'Borrar comentario', () => {
        if (!confirm('¿Borrar este comentario?')) return;
        datos.comentarios.splice(datos.comentarios.indexOf(c), 1);
        guardar();
        inspeccionar();
      })),
      caja, h('button', { type: 'button', class: 'principal', onclick: agregar }, 'Comentar'));
    inspector.replaceChildren(...partes);
  }

  /* ---------- capas ---------- */
  function construirCapas() {
    $('capas').append(...modulos.map((m) => h('details', { open: true }, h('summary', {}, `${m.id} · ${m.nombre}`),
      (m.objetos || []).map((o) => h('button', {
        type: 'button', class: 'capas-obj', 'data-obj': o.id, 'data-busca': plano(`${o.id} ${o.nombre}`),
        onclick: () => { seleccionar({ obj: String(o.id) }); centrar(String(o.id)); }
      }, h('b', {}, o.id), h('span', {}, o.nombre), h('span', { class: 'cuenta', 'data-cuenta': o.id }))))));
  }
  $('buscar').addEventListener('input', (e) => {
    const q = plano(e.target.value.trim());
    $('capas').querySelectorAll('details').forEach((d) => {
      const botones = [...d.querySelectorAll('.capas-obj')];
      botones.forEach((b) => { b.hidden = !b.dataset.busca.includes(q); });
      d.hidden = botones.every((b) => b.hidden);
      if (q) d.open = true;
    });
  });
  function contar() {
    document.querySelectorAll('[data-cuenta]').forEach((n) => {
      const c = datos.comentarios.filter((x) => x.obj === n.dataset.cuenta).length;
      n.textContent = c || '';
      n.hidden = !c;
      n.title = `${c} comentario(s)`;
    });
  }

  /* ---------- copiar cambios ---------- */
  function informe() {
    const origen = (x) => objetos.get(x.obj)?.origen;
    const linea = (x) => `- ${x.obj} ${objetos.get(x.obj)?.nombre || '(objeto no cargado)'} | variante: ${x.vi === undefined ? '(objeto)' : nombreVariante(x.obj, x.vi)}`
      + ` | estilo: ${nombreContexto(x)}${x.firma ? ` | elemento: ${x.firma} [${x.ruta}]` : ''}`
      + (origen(x) ? ` | origen: ${origen(x)}` : '');
    const orden = (a, b) => a.obj.localeCompare(b.obj);
    const ed = [...datos.ediciones].sort(orden).map((e) => `${linea(e)}\n  ${e.prop}: antes "${e.antes}" -> después "${e.despues}"`);
    const co = [...datos.comentarios].sort(orden).map((c) => `${linea(c)}\n  ${c.texto.replace(/\n/g, '\n  ')}`);
    return `CAMBIOS MAPA ${raiz.dataset.proyecto}\n\nEDICIONES (${ed.length})\n${ed.join('\n') || '(ninguna)'}\n\nCOMENTARIOS (${co.length})\n${co.join('\n') || '(ninguno)'}\n`;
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

  /* ---------- estilo y tema ---------- */
  function apariencia(e, t) {
    const estilos = [...$('selEstilo').options].map((o) => o.value); // los define index.html
    raiz.dataset.estilo = datos.estilo = estilos.includes(e) ? e : estilos[0];
    raiz.dataset.theme = datos.tema = t === 'dark' ? 'dark' : 'light';
    raiz.classList.toggle('dark', t === 'dark');
    $('selEstilo').value = estilo();
    $('btnTema').textContent = tema() === 'dark' ? 'Modo claro' : 'Modo oscuro';
  }
  function cambiarApariencia(e, t) {
    apariencia(e, t);
    guardar();
    mundo.querySelectorAll('.vcuerpo').forEach(pintarVariante);
    seleccionar(sel);
  }
  $('selEstilo').addEventListener('change', (e) => cambiarApariencia(e.target.value, tema()));
  $('btnTema').addEventListener('click', () => cambiarApariencia(estilo(), tema() === 'dark' ? 'light' : 'dark'));
  $('btnAjustar').addEventListener('click', ajustar);
  $('btnMas').addEventListener('click', () => zoomEn(1.25));
  $('btnMenos').addEventListener('click', () => zoomEn(0.8));

  apariencia(datos.estilo, datos.tema || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  construir();
  construirCapas();
  contar();
  inspeccionar();
  ajustar();
})();
