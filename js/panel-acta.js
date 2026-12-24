'use strict';
const borrador = $('borrador');
let idActa = '', asistentesActa = [], textoGuardado = '', cambios = false;
const actaConCambios = () => cambios;
const actaAbierta = () => idActa;
const SUELTOS = ['actividad', 'responsable', 'lugar', 'fecha', 'horaInicial', 'horaFinal'];
const modoActa = () => document.querySelector('[name=modoActa]:checked').value;
/** Sin lista: la reunión se arma con lo que extrae la IA y solo se crea al guardar. */
const sinRegistro = () => modoActa() === 'sin' || !!reuniones.find(r => r.id === idActa)?.sinRegistro;
const reunionActa = () => sinRegistro() ? { sinRegistro: true, ...Object.fromEntries(SUELTOS.map(k => [k, borrador.elements[k].value.trim()])) } : reuniones.find(r => r.id === idActa);
const CAMPOS = {
  compromisos: [['tarea', 'Tarea', 1500], ['responsable', 'Responsable', 200], ['fecha', 'Fecha', 100]],
  convocados: [['nombre', 'Nombre', 150], ['cargo', 'Cargo', 150], ['observacion', 'Observaciones', 300]]
};

function agregarFila(tipo, datos = {}) {
  const fila = el('div', { class: 'filaEditable' }, ...CAMPOS[tipo].map(([k, t, max]) => {
    const e = el(k === 'tarea' ? 'textarea' : 'input', { 'data-campo': k, placeholder: t, 'aria-label': t, maxlength: max, rows: k === 'tarea' ? 2 : null });
    e.value = datos[k] || ''; return e;
  }), el('button', { type: 'button', class: 'enlace', 'aria-label': 'Quitar', onclick: () => { fila.remove(); marcar(); } }, icono('quitar')));
  $(tipo).append(fila); return fila;
}
const leerFilas = tipo => [...$(tipo).children].map(f => Object.fromEntries([...f.querySelectorAll('[data-campo]')].map(e => [e.dataset.campo, e.value.trim()])))
  .filter(o => Object.values(o).some(Boolean));

function actaActual() {
  const a = Object.fromEntries(['dependencia', 'numero', 'objetivo', 'orden', 'desarrollo'].map(k => [k, borrador.elements[k].value.trim()]));
  a.compromisos = leerFilas('compromisos').filter(x => x.tarea);
  a.convocados = leerFilas('convocados').filter(x => x.nombre);
  return a;
}

/* ---------- Convocados: la lista en pantalla es la que sale en el acta ---------- */
const filasConvocados = () => [...$('convocados').children];
const celda = (f, k) => f.querySelector(`[data-campo=${k}]`);
const datosFila = f => ({ nombre: celda(f, 'nombre').value.trim(), cargo: celda(f, 'cargo').value.trim(), observacion: celda(f, 'observacion').value.trim() });
const filaPreside = () => filasConvocados().find(f => esPreside(datosFila(f)));
const registrada = c => asistentesActa.some(p => mismaPersona(p.nombre, c.nombre));
const agregarRegistrado = p => agregarFila('convocados', { nombre: p.nombre, cargo: p.cargo });

/** Deja a una sola persona presidiendo, de primera, sin perder otras observaciones. */
function marcarPreside(fila) {
  const antes = filaPreside();
  if (antes && antes !== fila) {
    const o = celda(antes, 'observacion'); o.value = o.value.replace(/^preside la reuni[oó]n\.?\s*/i, '');
    if (!datosFila(antes).nombre) antes.remove();
  }
  if (!fila || fila === antes) return;
  const o = celda(fila, 'observacion'); o.value = PRESIDE + (o.value.trim() ? '. ' + o.value.trim() : '');
  $('convocados').prepend(fila);
}
function elegirPreside(nombre, cargo = '') {
  if (!nombre) return marcarPreside(null);
  const lista = filasConvocados(), p = buscarPersona(nombre, lista.map(f => ({ nombre: datosFila(f).nombre, f })));
  const fila = p ? p.f : agregarFila('convocados', { nombre });
  marcarPreside(fila);
  if (!celda(fila, 'cargo').value) celda(fila, 'cargo').value = cargo || cargoRecordado(nombre);
}
/** El cargo de quien preside se recuerda en este equipo para la siguiente acta. */
function cargoRecordado(nombre) {
  try { const x = JSON.parse(guardado('localStorage', 'preside')); return mismaPersona(x.nombre, nombre) ? x.cargo : ''; } catch { return ''; }
}
function pintarOpciones() {
  const filas = filasConvocados(), jefe = filaPreside(), otra = jefe && !registrada(datosFila(jefe)), s = $('preside');
  s.replaceChildren(el('option', { value: '' }, 'Sin indicar'), ...filas.flatMap((f, i) => f === jefe && !datosFila(f).nombre ? [] : [el('option', { value: i }, datosFila(f).nombre || `Persona ${i + 1}`)]), el('option', { value: '*' }, 'Otra persona'));
  s.value = !jefe ? '' : datosFila(jefe).nombre ? filas.indexOf(jefe) : '*';
  $('cajaPreside').hidden = !jefe; $('cajaOtra').hidden = !otra;
  for (const [id, k] of [['presideOtra', 'nombre'], ['presideCargo', 'cargo']]) if (jefe && document.activeElement !== $(id)) $(id).value = celda(jefe, k).value;
  const dentro = asistentesActa.length - sinIncluir(asistentesActa, filas.map(datosFila)).length;
  $('incluir').checked = dentro > 0;
  $('cuantos').textContent = `${dentro} de ${asistentesActa.length} en el acta. Puede corregirlos en «Asistentes».`;
  $('nombresActa').replaceChildren(...filas.map(f => el('option', { value: datosFila(f).nombre })));
}
$('preside').addEventListener('change', () => {
  const v = $('preside').value;
  if (v === '*') { marcarPreside(agregarFila('convocados')); } else marcarPreside(v === '' ? null : filasConvocados()[v]);
  const f = filaPreside(); if (f && datosFila(f).nombre && !datosFila(f).cargo) celda(f, 'cargo').value = cargoRecordado(datosFila(f).nombre);
  cambios = true; refrescarActa(); if (v === '*') $('presideOtra').focus();
});
for (const [id, k] of [['presideOtra', 'nombre'], ['presideCargo', 'cargo']]) $(id).addEventListener('input', () => { const f = filaPreside(); if (f) { celda(f, k).value = $(id).value; marcar(); } });
$('incluir').addEventListener('change', () => {
  const filas = filasConvocados();
  if ($('incluir').checked) sinIncluir(asistentesActa, filas.map(datosFila)).forEach(agregarRegistrado);
  else {
    const quitar = filas.filter(f => f !== filaPreside() && registrada(datosFila(f)));
    const tocadas = quitar.some(f => { const d = datosFila(f); return d.observacion || !asistentesActa.some(p => p.nombre === d.nombre && p.cargo === d.cargo); });
    if (tocadas && !confirm('Se perderán las correcciones hechas a los asistentes. ¿Quitarlos del acta?')) return refrescarActa();
    quitar.forEach(f => f.remove());
  }
  cambios = true; refrescarActa();
});
/** Personas que se decidió dejar por fuera: se recuerda por reunión, sin guardar nombres. */
const resumen = t => [...plano(t)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const omitidos = id => { try { return JSON.parse(guardado('localStorage', 'omitidos_' + id)) || []; } catch { return []; } };
const omitir = p => guardar('localStorage', 'omitidos_' + idActa, JSON.stringify([...omitidos(idActa), resumen(p.nombre)]));

/* ---------- Pestañas del paso 3 ---------- */
function mostrarPestana(cual) {
  $('vista').hidden = cual !== 'vista'; $('edicion').hidden = cual !== 'texto'; $('cajaConvocados').hidden = cual !== 'personas';
  for (const b of document.querySelectorAll('[data-pestana]')) b.setAttribute('aria-pressed', b.dataset.pestana === cual);
}
for (const b of document.querySelectorAll('[data-pestana]')) b.addEventListener('click', () => mostrarPestana(b.dataset.pestana));
mostrarPestana('vista');

/* ---------- Vista previa ---------- */
const resaltar = (t, marca = 'mark') => partirDudas(t).map(x => x.duda ? el(marca, {}, x.t.replace(/^[\[(]|[\])]$/g, '')) : x.t);
function vistaActa(r, a) {
  const lineas = t => t.split('\n').map(x => x.trim()).filter(Boolean);
  // Resalta lo pendiente sin interpretar el texto como HTML.
  const p = (t, clase) => el('p', { class: clase || '' }, ...resaltar(t));
  const bloque = (t, ...h) => [el('h4', {}, t), el('div', {}, ...h)];
  return [
    el('header', {}, el('strong', {}, a.dependencia.toUpperCase() || 'Dependencia sin indicar'), el('span', {}, a.numero ? 'Acta No. ' + a.numero : 'Acta sin número')),
    el('dl', {}, ...[['Actividad', r.actividad], ['Responsable', r.responsable], ['Lugar', r.lugar], ['Fecha', [fechaLarga(r.fecha), horario(r)].filter(Boolean).join(', ')]].flatMap(([t, v]) => [el('dt', {}, t), el('dd', {}, ...(v ? resaltar(v) : [el('mark', {}, 'sin indicar')]))])),
    ...bloque('Objetivo', ...lineas(a.objetivo || 'Sin objetivo').map(t => p(t))),
    ...bloque(a.convocados.length ? `Convocados (${a.convocados.length})` : 'Convocados', !a.convocados.length ? el('p', { class: 'nota' }, 'En blanco') : el('ul', { class: 'convocados' }, ...a.convocados.map(c => el('li', {}, el('strong', {}, c.nombre), c.cargo ? ', ' + c.cargo : '', c.observacion ? el('em', {}, c.observacion) : null)))),
    ...bloque('Orden del día', el('ol', {}, ...lineas(a.orden).map(t => el('li', {}, ...resaltar(t.replace(/^\d+[.)]\s+/, '')))))),
    ...bloque('Desarrollo de la reunión', ...lineas(a.desarrollo).map(t => /^TEMA:/i.test(t) ? p(t.replace(/^TEMA:\s*/i, ''), 'tema') : p(t))),
    ...bloque('Compromisos o acuerdos', ...textoCompromisos(a).map(t => p(t)))
  ];
}
const extension = () => document.querySelector('[name=extension]:checked').value;
{ const x = document.querySelector(`[name=extension][value="${guardado('localStorage', 'extension').replace(/\W/g, '')}"]`); if (x) x.checked = true; }
for (const x of document.querySelectorAll('[name=extension]')) x.addEventListener('change', () => { guardar('localStorage', 'extension', x.value); refrescarActa(); });
function refrescarActa() {
  const hay = !!borrador.elements.desarrollo.value.trim(), t = $('transcripcion').value.trim(), r = reunionActa();
  if (!r) return;
  $('revision').hidden = $('verificacion').hidden = !hay; $('sinActa').hidden = $('sinVerificar').hidden = hay;
  $('paso1').classList.toggle('hecho', hay); $('paso2').classList.toggle('hecho', hay); $('paso3').classList.toggle('actual', hay);
  $('verPrompt').value = instruccionActa(r, asistentesActa, t.length > 3000 ? t.slice(0, 3000) + '\n(…el prompt copiado lleva la transcripción completa…)' : t, extension());
  $('ayudaPrompt').textContent = t ? 'El prompt ya incluye la transcripción: solo péguelo en la IA.' : 'Después de pegar el prompt en la IA, adjunte o pegue ahí mismo la transcripción.';
  $('textoPrompt').textContent = r.sinRegistro ? 'Le pide a la IA el tema, el responsable, el lugar, la fecha, las horas y todo el contenido del acta.' : 'Lleva los datos de la reunión y las reglas para redactar un acta formal.';
  $('datosSueltos').hidden = !r.sinRegistro; $('cajaIncluir').hidden = !asistentesActa.length; $('sinLista').hidden = !!asistentesActa.length;
  pintarOpciones();
  if (!hay) return;
  const a = actaActual(), n = pintarVerificacion(r, a);
  mostrarAviso($('notaActa'), n ? `${n === 1 ? 'Hay 1 punto pendiente' : `Hay ${n} puntos pendientes`}. Resuélvalos en el paso 4.` : '', 'alerta');
  $('paso3').classList.toggle('hecho', !n);
  $('vista').replaceChildren(...vistaActa(r, a));
}
let relojVista;
function marcar() { cambios = true; clearTimeout(relojVista); relojVista = setTimeout(refrescarActa, 200); }
for (const e of [borrador, $('transcripcion'), $('convocados')]) e.addEventListener('input', marcar);
borrador.addEventListener('submit', e => e.preventDefault());
window.addEventListener('beforeunload', e => { if (cambios) e.preventDefault(); });

/* ---------- Cargar ---------- */
function limpiarActa() {
  idActa = textoGuardado = ''; asistentesActa = []; cambios = false; anterior = null; dejados.clear(); escritos.clear(); sugeridos = {}; $('deshacer').hidden = true;
  borrador.reset(); for (const x of ['transcripcion', 'respuesta', 'archivo', 'verPrompt', 'presideOtra', 'presideCargo', 'pedido', 'respuestaAjuste']) $(x).value = '';
  for (const x of ['compromisos', 'convocados', 'vista', 'preside']) $(x).replaceChildren();
  $('pasosActa').hidden = true; mostrarPestana('vista'); $('cajaTranscripcion').open = $('cajaSugerencias').open = $('cajaAjuste').open = false;
}
/** Siguiente número a partir de la última acta: 014-2026 pasa a 015-2026. */
const siguiente = n => n.replace(/\d+/, d => String(Number(d) + 1).padStart(d.length, '0'));

function elegirModo(modo) {
  document.querySelector(`[name=modoActa][value=${modo}]`).checked = true;
  $('cajaElegirActa').hidden = modo === 'sin';
  if (modo === 'sin' && $('pasosActa').hidden) { $('pasosActa').hidden = false; refrescarActa(); }
}
for (const m of document.querySelectorAll('[name=modoActa]')) m.addEventListener('change', () => {
  if (cambios && !confirm('El acta tiene cambios sin guardar. ¿Descartarlos?')) return elegirModo(m.value === 'sin' ? 'con' : 'sin');
  limpiarActa(); aviso(''); elegirModo(m.value);
  if (m.value === 'con') { $('elegirActa').value = reunionActiva || reuniones[0]?.id || ''; $('elegirActa').dispatchEvent(new Event('change')); }
});
$('elegirActa').addEventListener('change', async () => {
  const id = $('elegirActa').value;
  reunionActiva = id;
  if (id && id === idActa) return;
  if (cambios && !confirm('El acta tiene cambios sin guardar. ¿Descartarlos?')) { $('elegirActa').value = idActa; return; }
  limpiarActa(); aviso('');
  if (!id) return;
  $('acta').setAttribute('aria-busy', 'true');
  try {
    const d = await privada('acta', { id });
    if ($('elegirActa').value !== id) return;
    idActa = id; asistentesActa = d.asistentes; textoGuardado = $('transcripcion').value = d.transcripcion;
    const r = reuniones.find(x => x.id === id), jefe = buscarPersona(r.responsable, d.asistentes);
    const a = d.acta || { dependencia: d.ultima?.dependencia || jefe?.dependencia || '', numero: d.ultima ? siguiente(d.ultima.numero) : '', compromisos: [], convocados: [] };
    for (const k of ['dependencia', 'numero', 'objetivo', 'orden', 'desarrollo']) borrador.elements[k].value = a[k] || '';
    if (r.sinRegistro) for (const k of SUELTOS) borrador.elements[k].value = r[k];
    a.compromisos.forEach(x => agregarFila('compromisos', x));
    if (d.acta) a.convocados.forEach(x => agregarFila('convocados', x));
    else if (d.asistentes.length) { d.asistentes.forEach(agregarRegistrado); elegirPreside(r.responsable); }
    $('cajaTranscripcion').open = !!d.transcripcion && !d.acta;
    $('pasosActa').hidden = false; refrescarActa();
  } catch (e) { $('elegirActa').value = ''; aviso(e.message); } finally { $('acta').removeAttribute('aria-busy'); }
});

$('archivo').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  if (f.size > 3e6) return aviso('El archivo es demasiado grande para ser una transcripción de texto.');
  const b = await f.arrayBuffer();
  let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1252').decode(b); }
  // Quita numeración y tiempos de los subtítulos (.vtt, .srt).
  if (/\.(vtt|srt)$/i.test(f.name)) t = t.replace(/^WEBVTT.*$/m, '').replace(/^\d+\s*\r?\n(?=[\d:.,]+ -->)/gm, '').replace(/^.*-->.*$/gm, '').replace(/<v ([^>]+)>/g, '$1: ').replace(/<[^>]+>/g, '').replace(/(\r?\n){2,}/g, '\n').trim();
  if (t.length > 800000) return aviso('La transcripción supera 800.000 caracteres. Adjúntela directamente en la IA.');
  $('transcripcion').value = t; marcar(); aviso('');
});

/* ---------- Prompt y respuesta ---------- */
$('copiarInstruccion').addEventListener('click', async e => {
  const b = e.currentTarget; aviso('');
  if (await copiarTexto(instruccionActa(reunionActa(), asistentesActa, $('transcripcion').value.trim(), extension()))) confirmarEn(b, 'Prompt copiado');
  else aviso('El navegador no permitió copiar. Abra «Ver el prompt», selecciónelo y cópielo.');
});
const CUERPO = ['objetivo', 'orden', 'desarrollo'];
let anterior = null;
function ponerContenido(a) {
  for (const k of CUERPO) borrador.elements[k].value = a[k];
  $('compromisos').replaceChildren(); a.compromisos.forEach(x => agregarFila('compromisos', x));
  cambios = true; $('deshacer').hidden = !anterior; refrescarActa();
}
const contenidoActual = () => { const a = actaActual(); return a.desarrollo ? { objetivo: a.objetivo, orden: a.orden, desarrollo: a.desarrollo, compromisos: a.compromisos } : null; };

function organizar() {
  try {
    const a = leerRespuestaActa($('respuesta').value), previo = contenidoActual();
    if (previo && !confirm('Ya hay un acta en esta reunión. ¿Reemplazar su contenido?')) return;
    if (a.preside && asistentesActa.length) elegirPreside(a.preside, a.cargoPreside);
    if (sinRegistro()) for (const k of [...SUELTOS, 'dependencia']) if (a.datos[k]) borrador.elements[k].value = a.datos[k].slice(0, 200);
    anterior = previo; dejados.clear(); escritos.clear(); sugeridos = sinRegistro() ? a.datos.sugeridos : {}; ponerContenido(a); $('respuesta').value = '';
    aviso(a.faltan.length ? `Acta organizada. La respuesta no traía: ${a.faltan.join(', ')}.` : 'Acta organizada. Revísela antes de guardar.', 'exito');
    $('paso3').scrollIntoView({ block: 'start' });
  } catch (e) { aviso(e.message); }
}
$('usarRespuesta').addEventListener('click', organizar);
$('respuesta').addEventListener('paste', () => setTimeout(() => { if (/desarrollo/i.test($('respuesta').value)) organizar(); }));

/* ---------- Verificación ---------- */
let sugeridos = {};
const escritos = new Map(), dejados = new Set(); // correcciones sin confirmar y sugerencias descartadas
const llave = p => [p.clase, p.campo, p.i, p.marca || p.frase, p.titulo, (p.antes || '').slice(-12)].join('|');
const campoDe = p => p.fila === undefined ? borrador.elements[p.campo] : $(p.clase === 'convocado' ? 'convocados' : 'compromisos').children[p.fila].querySelector(`[data-campo=${p.campo}]`);

/** Aplica la corrección de una ficha sobre el borrador. */
function resolver(p, valor) {
  const c = campoDe(p);
  if (p.clase === 'duda') {
    if (c.value.trim().slice(p.inicio, p.fin) !== p.marca) { refrescarActa(); return aviso('El texto cambió. Revise de nuevo este punto.'); }
    // La línea se une sola para no tocar los saltos de los demás párrafos.
    const t = c.value.trim(), ini = t.lastIndexOf('\n', p.inicio - 1) + 1, sig = t.indexOf('\n', p.fin), fin = sig < 0 ? t.length : sig;
    c.value = t.slice(0, ini) + unir(t.slice(ini, p.inicio), valor, t.slice(p.fin, fin)) + t.slice(fin);
  } else if (p.clase === 'frase') c.value = c.value.replace(p.frase, () => valor).replace(/\n{3,}/g, '\n\n').trim();
  else { c.value = valor; delete sugeridos[p.campo]; }
  escritos.delete(llave(p)); cambios = true; refrescarActa();
}
const enfocarSiguiente = () => ($('pendientes').querySelector('input, textarea') || $('guardarActa')).focus({ preventScroll: true });

/** Ficha de una duda de la IA: opciones para elegir, dato propio y vista de cómo queda la frase. */
function fichaDuda(p) {
  const k = llave(p), campo = el('input', { placeholder: p.opciones.length ? 'O escriba otro dato' : 'Escriba el dato correcto', 'aria-label': 'Dato correcto', maxlength: 500, list: $('convocados').children.length ? 'nombresActa' : null });
  const queda = el('p', { class: 'queda', 'aria-live': 'polite' }), botones = p.opciones.map(o => el('button', { type: 'button', onclick: () => { campo.value = o; cambio(); } }, o));
  function cambio() {
    const v = campo.value.trim(); escritos.set(k, campo.value);
    botones.forEach((b, i) => b.setAttribute('aria-pressed', p.opciones[i] === v));
    queda.hidden = !v; queda.replaceChildren(el('strong', {}, 'Quedará: '), ...resaltar(unir(p.antes, v, p.despues), 'u'));
  }
  const aplicar = v => { aviso(''); resolver(p, v); enfocarSiguiente(); };
  const confirmar = () => { const v = campo.value.trim(); if (!v) { campo.focus(); return aviso(p.opciones.length ? 'Elija una opción o escriba el dato.' : 'Escriba el dato, o pulse «Quitar la marca».'); } aplicar(v); };
  campo.value = escritos.get(k) || ''; campo.addEventListener('input', cambio);
  campo.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } }); cambio();
  return el('div', { class: 'revisar' }, el('strong', {}, p.titulo), p.contexto ? el('p', {}, p.contexto) : null,
    el('p', { class: 'frase' }, ...resaltar(p.antes, 'u'), el('mark', {}, p.marca.replace(/^[\[(]|[\])]$/g, '')), ...resaltar(p.despues, 'u')),
    botones.length ? el('div', { class: 'fichas', role: 'group', 'aria-label': 'Opciones' }, ...botones) : null, campo, queda,
    el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'secundario', onclick: confirmar }, icono('chulo'), 'Confirmar'),
      el('button', { type: 'button', class: 'enlace', onclick: () => aplicar('') }, 'Quitar la marca')));
}

function fichaRevision(p, sugerencia) {
  const k = llave(p), quitar = () => { dejados.add(k); refrescarActa(); };
  if (p.clase === 'duda') return fichaDuda(p);
  if (p.clase === 'preside') return el('div', { class: 'revisar' }, el('strong', {}, p.titulo), el('button', { type: 'button', class: 'secundario', onclick: () => { $('preside').scrollIntoView({ block: 'center' }); $('preside').focus({ preventScroll: true }); } }, 'Elegir'));
  if (p.clase === 'nuevo') return el('div', { class: 'revisar' }, el('strong', {}, p.titulo), el('div', { class: 'acciones' },
    el('button', { type: 'button', class: 'secundario', onclick: () => { agregarRegistrado(p.persona); cambios = true; refrescarActa(); } }, icono('mas'), 'Agregar'),
    el('button', { type: 'button', class: 'enlace', onclick: () => { omitir(p.persona); refrescarActa(); } }, 'Dejar por fuera')));
  if (p.clase === 'nota') return el('div', { class: 'revisar' }, el('strong', {}, p.titulo), el('p', {}, p.frase), el('button', { type: 'button', class: 'enlace', onclick: quitar }, 'Dejar así'));
  const largo = p.clase === 'frase', max = p.clase === 'falta' ? borrador.elements[p.campo].maxLength : 0;
  const campo = el(largo ? 'textarea' : 'input', { 'aria-label': p.titulo, rows: largo ? Math.min(6, Math.ceil(p.valor.length / 55) + 1) : null, type: largo ? null : p.tipo || 'text', maxlength: max > 0 ? max : null });
  campo.value = escritos.get(k) ?? p.valor;
  campo.addEventListener('input', () => escritos.set(k, campo.value));
  const confirmar = () => {
    const v = campo.value.replace(/\s*\n\s*/g, ' ').trim();
    if (!v && !largo) { campo.focus(); return aviso('Escriba el dato antes de confirmar.'); }
    aviso(''); resolver(p, v); enfocarSiguiente();
  };
  if (!largo) campo.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } });
  return el('div', { class: 'revisar' }, el('strong', {}, p.titulo), p.contexto ? el('p', {}, p.contexto) : null,
    p.clase === 'falta' && p.valor ? el('p', {}, 'La IA propone este dato, pero tiene dudas.') : null, campo,
    el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'secundario', onclick: confirmar }, icono('chulo'), sugerencia ? 'Aplicar' : 'Confirmar'),
      sugerencia ? el('button', { type: 'button', class: 'enlace', onclick: quitar }, 'Dejar así') : null));
}

/** Pinta el paso 4 y devuelve cuántos puntos quedan pendientes. */
function pintarVerificacion(r, a) {
  // actaActual() omite filas vacías: se ubica la fila real de cada compromiso.
  const filas = [...$('compromisos').children].map((f, i) => [f.querySelector('[data-campo=tarea]').value.trim(), i]).filter(x => x[0]).map(x => x[1]);
  const personas = filasConvocados().map((f, i) => [datosFila(f).nombre, i]).filter(x => x[0]).map(x => x[1]);
  const conFila = l => l.map(p => p.i === undefined ? p : { ...p, fila: (p.clase === 'convocado' ? personas : filas)[p.i] });
  const pend = conFila(pendientesActa(r, a, asistentesActa, sugeridos, p => omitidos(idActa).includes(resumen(p.nombre)))), sug = conFila(sugerenciasActa(a)).filter(p => !dejados.has(llave(p)));
  $('balance').className = 'aviso ' + (pend.length ? 'alerta' : 'listoya');
  $('balance').replaceChildren(icono(pend.length ? 'alerta' : 'chulo'), el('span', {}, pend.length ? `${pend.length === 1 ? 'Falta verificar 1 punto' : `Falta verificar ${pend.length} puntos`}. Elija una opción o escriba el dato y confirme.` : 'No hay datos por confirmar. Lea el acta completa antes de descargarla.'));
  $('pendientes').replaceChildren(...pend.map(p => fichaRevision(p)));
  const n = contarPalabras(a.desarrollo), larga = n > 700;
  $('medida').firstElementChild.textContent = `El desarrollo tiene ${n} palabras: unos ${Math.max(1, Math.round(n / 200))} min de lectura.` + (larga ? ' Es largo para que el personal lo lea completo.' : '');
  $('resumir').hidden = !larga;
  $('cajaSugerencias').hidden = !sug.length; $('tituloSugerencias').textContent = `Redacción por revisar (${sug.length})`;
  $('sugerencias').replaceChildren(...sug.map(p => fichaRevision(p, true)));
  $('paso4').classList.toggle('actual', pend.length > 0); $('paso4').classList.toggle('hecho', !pend.length);
  return pend.length;
}

for (const b of document.querySelectorAll('[data-pedido]')) b.addEventListener('click', () => { const t = $('pedido'), x = b.dataset.pedido === 'esencial' ? PEDIDO_ESENCIAL : b.dataset.pedido; if (!t.value.includes(x)) t.value = (t.value.trim() + '\n' + x).trim(); });
$('resumir').addEventListener('click', () => { $('pedido').value = PEDIDO_ESENCIAL; $('cajaAjuste').open = true; $('cajaAjuste').scrollIntoView({ block: 'start' }); $('copiarAjuste').focus({ preventScroll: true }); });
$('copiarAjuste').addEventListener('click', async e => {
  const b = e.currentTarget, pedido = $('pedido').value.trim();
  if (!pedido) { $('pedido').focus(); return aviso('Escriba qué quiere cambiar o elija una opción.'); }
  aviso(''); if (await copiarTexto(instruccionAjuste(actaActual(), pedido))) confirmarEn(b, 'Prompt copiado'); else aviso('El navegador no permitió copiar.');
});
$('usarAjuste').addEventListener('click', () => {
  try {
    const a = leerRespuestaActa($('respuestaAjuste').value), previo = contenidoActual();
    anterior = previo;
    ponerContenido({ objetivo: a.objetivo || previo.objetivo, orden: a.orden || previo.orden, desarrollo: a.desarrollo, compromisos: a.faltan.includes('compromisos') ? previo.compromisos : a.compromisos });
    $('respuestaAjuste').value = $('pedido').value = ''; $('cajaAjuste').open = false;
    aviso('Ajuste aplicado. Compare el resultado; puede deshacerlo.', 'exito');
  } catch (e) { aviso(e.message); }
});
$('deshacer').addEventListener('click', () => { const x = anterior; anterior = null; ponerContenido(x); aviso('Se recuperó el texto anterior.', 'exito'); });

$('masCompromiso').addEventListener('click', () => agregarFila('compromisos').querySelector('textarea').focus());
$('masConvocado').addEventListener('click', () => agregarFila('convocados').querySelector('input').focus());

async function guardarActa(boton, ir) {
  aviso('');
  let id = idActa; const a = actaActual(), r = reunionActa(), texto = $('transcripcion').value.trim();
  try {
    if (r.sinRegistro && !r.actividad) { mostrarPestana('texto'); borrador.elements.actividad.focus(); throw new Error('Falta: actividad o tema.'); }
    await conBoton(boton, 'Guardando', async () => {
      if (r.sinRegistro) {
        const g = await privada(id ? 'editar' : 'crear', { ...r, id });
        id = idActa = g.id;
      }
      await privada('guardarActa', { ...a, id, ...(texto !== textoGuardado.trim() ? { transcripcion: texto } : {}) });
      const jefe = a.convocados.find(esPreside); if (jefe?.cargo) guardar('localStorage', 'preside', JSON.stringify({ nombre: jefe.nombre, cargo: jefe.cargo }));
      textoGuardado = texto; cambios = false; reunionActiva = id; await cargar();
      elegirModo('con'); $('elegirActa').value = id;
    });
    if (ir) { reunionActiva = id; seccion('descargas'); }
    aviso('Acta guardada.', 'exito');
  } catch (x) { aviso(x.codigo === 'sesion' ? x.message + ' El acta sigue en esta página: entre y guárdela.' : x.message); }
}
$('guardarActa').addEventListener('click', e => guardarActa(e.currentTarget, true));
$('guardarBorrador').addEventListener('click', e => guardarActa(e.currentTarget, false));
