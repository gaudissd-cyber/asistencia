'use strict';
const guardado = (alm, k) => { try { return window[alm].getItem(k) || ''; } catch { return ''; } };
const guardar = (alm, k, v) => { try { v ? window[alm].setItem(k, v) : window[alm].removeItem(k); } catch { /* sin almacenamiento */ } };
let sesion = guardado('sessionStorage', 'sesion'), paso = '', sal = '', reuniones = [];
let relojAviso;
/** Mensaje flotante: siempre queda a la vista, sin importar el desplazamiento. */
function aviso(t, tipo = 'error') {
  clearTimeout(relojAviso);
  $('aviso').className = 'aviso flotante ' + tipo; $('aviso').hidden = !t;
  $('aviso').replaceChildren(...(t ? [icono(tipo === 'error' ? 'alerta' : 'chulo'), el('span', {}, t), el('button', { type: 'button', 'aria-label': 'Cerrar mensaje', onclick: () => aviso('') }, icono('quitar'))] : []));
  if (t && tipo !== 'error') relojAviso = setTimeout(() => aviso(''), 5000);
}

/* ---------- Ingreso ---------- */
/** La contraseña no sale del navegador: se envía una derivación PBKDF2 (600.000 iteraciones). */
async function derivar(clave) {
  const cod = new TextEncoder(), k = await crypto.subtle.importKey('raw', cod.encode(clave.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: cod.encode(sal), iterations: 600000 }, k, 256);
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
}

function ver(id) {
  for (const x of ['ingreso', 'codigo', 'activacion', 'panel']) { $(x).hidden = x !== id; if (x !== 'panel') $(x).reset(); }
  $('menu').hidden = $('abrirMenu').hidden = id !== 'panel'; menu(false); $('ventana').open && $('ventana').close();
  document.body.classList.toggle('dentro', id === 'panel');
  if (id !== 'panel') $(id).querySelector('input').focus();
}
async function pedirIngreso() {
  const p = await api('parametros', {}, 2);
  sal = p.sal; ver(p.activa ? 'ingreso' : 'activacion');
}
function cerrarSesion() {
  sesion = ''; guardar('sessionStorage', 'sesion', ''); reuniones = [];
  $('lista').replaceChildren(); $('contenidoVentana').replaceChildren();
}
/** Llamadas del panel: si la sesión venció, vuelve al ingreso. */
async function privada(accion, datos) {
  try { return await api(accion, { ...datos, sesion }, ['crear', 'reabrir', 'eliminar'].includes(accion) ? 0 : 2); }
  catch (e) { if (e.codigo === 'sesion') { cerrarSesion(); await pedirIngreso(); } throw e; }
}
function alEnviar(id, texto, tarea) {
  $(id).addEventListener('submit', async e => {
    e.preventDefault(); aviso('');
    const boton = e.submitter || $(id).querySelector('button.principal');
    try { await conBoton(boton, texto, () => tarea(new FormData($(id)), $(id))); } catch (x) { aviso(x.message); }
  });
}

async function abrirPanel(r) {
  sesion = r.sesion; guardar('sessionStorage', 'sesion', sesion);
  if (r.dispositivo) guardar('localStorage', 'equipo', r.dispositivo);
  await entrar();
}
alEnviar('ingreso', 'Verificando…', async d => {
  if (!d.get('clave')) throw new Error('Escriba la contraseña.');
  const r = await api('ingreso', { clave: await derivar(d.get('clave')), dispositivo: guardado('localStorage', 'equipo') });
  if (r.sesion) return abrirPanel(r);
  paso = r.paso; ver('codigo'); // solo si CODIGO_POR_CORREO está activo en el servidor
});
alEnviar('codigo', 'Entrando…', async d => {
  const r = await api('verificar', { paso, codigo: d.get('codigo').trim(), recordar: !!d.get('recordar'), dispositivo: guardado('localStorage', 'equipo') });
  await abrirPanel(r);
});
alEnviar('activacion', 'Guardando…', async d => {
  const c = d.get('clave');
  if (c.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
  if (new Set(c).size < 4) throw new Error('La contraseña repite demasiado los mismos caracteres.');
  if (c !== d.get('clave2')) throw new Error('Las contraseñas no coinciden.');
  await api('activar', { codigo: d.get('codigo'), clave: await derivar(c) });
  await pedirIngreso(); aviso('Contraseña creada. Ya puede ingresar.', 'exito');
});
$('volver').addEventListener('click', () => { aviso(''); ver('ingreso'); });
$('salir').addEventListener('click', async () => {
  if (actaConCambios() && !confirm('El acta tiene cambios sin guardar. ¿Salir de todos modos?')) return;
  const s = sesion; cerrarSesion(); limpiarActa(); $('elegirActa').replaceChildren(); $('elegir').replaceChildren(); elegirDescarga(); aviso('');
  api('salir', { sesion: s }).catch(() => {});
  try { await pedirIngreso(); } catch (e) { aviso(e.message); }
});

/* ---------- Menú ---------- */
function menu(abierto) {
  $('menu').classList.toggle('abierto', abierto); $('abrirMenu').setAttribute('aria-expanded', abierto);
}
$('abrirMenu').addEventListener('click', e => { e.stopPropagation(); menu(!$('menu').classList.contains('abierto')); });
document.addEventListener('click', e => { if (!$('menu').contains(e.target)) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('menu').classList.contains('abierto')) { menu(false); $('abrirMenu').focus(); } });

let reunionActiva = '';
function seccion(id) {
  for (const b of document.querySelectorAll('#menu [data-ver]')) {
    const si = b.dataset.ver === id; $(b.dataset.ver).hidden = !si;
    if (si) { b.setAttribute('aria-current', 'page'); $('seccionActual').textContent = b.querySelector('span').firstChild.textContent; } else b.removeAttribute('aria-current');
  }
  menu(false); window.scrollTo(0, 0);
  // Acta y Descargas abren con la última reunión usada; la primera vez, con la más reciente.
  const lista = { acta: $('elegirActa'), descargas: $('elegir') }[id];
  if (id === 'acta' && !reuniones.length && !actaConCambios()) return elegirModo('sin');
  if (!lista || !reuniones.length || id === 'acta' && (actaConCambios() || modoActa() === 'sin' && !reunionActiva)) return;
  if (id === 'acta') elegirModo('con');
  if (!reuniones.some(r => r.id === reunionActiva)) reunionActiva = reuniones[0].id;
  lista.value = reunionActiva; lista.dispatchEvent(new Event('change'));
}
for (const b of document.querySelectorAll('[data-ver], [data-ir]')) b.addEventListener('click', () => { aviso(''); seccion(b.dataset.ver || b.dataset.ir); });

/* ---------- Datos de la reunión (al crear y al corregir) ---------- */
const ANTES = [[0, 'A la hora de inicio'], [15, '15 minutos antes'], [30, '30 minutos antes (recomendado)'], [60, '1 hora antes'], [1440, '1 día antes']];
const DESPUES = [[0, 'A la hora final'], [15, '15 minutos después'], [30, '30 minutos después (recomendado)'], [60, '1 hora después'], [120, '2 horas después'], [1440, '1 día después']];

function camposReunion(form, r, boton) {
  const v = r || { modalidad: 'Presencial', minAntes: 30, minDespues: 30 }, fija = !!(r && r.asistentes);
  const campo = (t, name, at = {}, clase) => el('label', { class: clase || '' }, t, el('input', { name, value: v[name] || '', ...at }));
  const lista = (t, name, pares) => el('label', {}, t, el('select', { name }, ...pares.map(([x, y]) => el('option', { value: x, selected: x === v[name] }, y))));
  const tarjeta = (valor, i, detalle) => el('label', { class: 'tarjeta' }, el('input', { type: 'radio', name: 'modalidad', value: valor, checked: v.modalidad === valor, disabled: fija }), icono(i), el('span', {}, el('strong', {}, valor), el('small', {}, detalle)));
  const lugar = campo('Lugar', 'lugar', { maxlength: 150 }, 'ancho'), resumen = el('p', { class: 'nota ancho', 'aria-live': 'polite' });
  const grupo = (i, t, ...h) => el('fieldset', { class: 'grupo' }, el('legend', {}, icono(i), t), el('div', { class: 'rejilla' }, ...h));
  form.replaceChildren(
    grupo('acta', 'Tema', campo('Actividad o tema', 'actividad', { maxlength: 200 }, 'ancho'), campo('Responsable', 'responsable', { maxlength: 150 }, 'ancho')),
    grupo('personas', 'Modalidad', tarjeta('Presencial', 'firma', 'Cada persona firma en pantalla'), tarjeta('Virtual', 'video', 'Sin firma')),
    grupo('agenda', 'Fecha y lugar', campo('Fecha', 'fecha', { type: 'date' }, 'ancho'), campo('Hora inicial', 'horaInicial', { type: 'time' }, 'medio'), campo('Hora final', 'horaFinal', { type: 'time' }, 'medio'), lugar),
    grupo('reloj', 'Tiempo para registrarse', lista('Abre', 'minAntes', ANTES), lista('Cierra', 'minDespues', DESPUES), resumen),
    el('button', { class: 'principal' }, icono(r ? 'chulo' : 'enlace'), boton));
  const refrescar = () => {
    const d = Object.fromEntries([...form.elements].filter(c => c.name && (c.type !== 'radio' || c.checked)).map(c => [c.name, c.value]));
    lugar.firstChild.textContent = d.modalidad === 'Virtual' ? 'Plataforma o enlace de la sesión' : 'Lugar';
    const t = h => Date.parse(`${d.fecha}T${h}:00-05:00`), a = t(d.horaInicial) - d.minAntes * 60000, b = t(d.horaFinal) + d.minDespues * 60000;
    resumen.textContent = a < b ? `Recibirá registros del ${momento(a)} al ${momento(b)}.` : 'Escriba la fecha y las horas para ver cuándo se podrá registrar la gente.';
  };
  form.oninput = e => { e.target.removeAttribute('aria-invalid'); refrescar(); }; refrescar();
}
function leerReunion(form) {
  const nombres = { actividad: 'actividad o tema', responsable: 'responsable', lugar: 'lugar', fecha: 'fecha', horaInicial: 'hora inicial', horaFinal: 'hora final' };
  const d = {};
  let falta;
  for (const c of form.elements) if (c.name && (c.type !== 'radio' || c.checked)) {
    d[c.name] = c.value.trim();
    const mal = !d[c.name]; c.setAttribute('aria-invalid', mal);
    if (mal && !falta) falta = c;
  }
  if (falta) { falta.focus(); throw new Error('Falta: ' + nombres[falta.name] + '.'); }
  if (d.horaFinal <= d.horaInicial) { form.elements.horaFinal.focus(); throw new Error('La hora final debe ser posterior a la hora inicial.'); }
  d.minAntes = Number(d.minAntes); d.minDespues = Number(d.minDespues);
  return d;
}

/* ---------- Enlace y QR ---------- */
const enlaceDe = r => new URL('./#' + r.id, location.href).href;

function descargar(blob, nombre) {
  const a = el('a', { href: URL.createObjectURL(blob), download: nombre });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const nombreArchivo = s => s.replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

function lienzoQR(url) {
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), m = 4, t = 10, c = el('canvas', { role: 'img', 'aria-label': 'Código QR del enlace' });
  c.width = c.height = (n + 2 * m) * t;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + m) * t, (i + m) * t, t, t);
  return c;
}
function mostrarEnlace(r, nuevo) {
  const url = enlaceDe(r), qr = lienzoQR(url);
  const campo = el('input', { id: 'enlaceReunion', readonly: true, value: url, 'aria-label': 'Enlace de asistencia', onfocus: e => e.target.select() });
  $('contenidoVentana').replaceChildren(
    el('button', { type: 'button', class: 'cerrarVentana', 'aria-label': 'Cerrar', onclick: () => $('ventana').close() }, icono('quitar')),
    el('h2', { id: 'tituloVentana' }, nuevo ? 'Enlace listo para compartir' : 'Enlace de asistencia'),
    el('p', {}, el('strong', {}, r.actividad)), qr,
    el('p', { class: 'nota' }, `Recibe registros del ${momento(r.apertura)} al ${momento(r.cierre)}.`), campo,
    el('div', { class: 'acciones' },
      el('button', { type: 'button', class: 'principal', onclick: async e => {
        const b = e.currentTarget; if (await copiarTexto(url)) confirmarEn(b, 'Enlace copiado'); else campo.select();
      } }, icono('copiar'), 'Copiar enlace'),
      el('button', { type: 'button', class: 'secundario', onclick: () => qr.toBlob(b => descargar(b, `QR ${nombreArchivo(r.actividad)}.png`)) }, icono('bajar'), 'Descargar QR')));
  if (!$('ventana').open) $('ventana').showModal();
}
$('ventana').addEventListener('click', e => { if (e.target === $('ventana')) $('ventana').close(); });

/* ---------- Agenda de reuniones ---------- */
const ESTADOS = { abierta: 'Recibiendo registros', pendiente: 'Aún no abre', cerrada: 'Cerrada' };
function pintarLista() {
  const total = reuniones.reduce((s, r) => s + r.asistentes, 0), abiertas = reuniones.filter(r => r.estado === 'abierta').length;
  const cifra = (n, uno, varios) => el('span', {}, el('strong', {}, String(n)), ' ' + (n === 1 ? uno : varios));
  $('cifras').replaceChildren(...(reuniones.length ? [cifra(reuniones.length, 'reunión', 'reuniones'), cifra(total, 'asistente', 'asistentes'), cifra(abiertas, 'abierta ahora', 'abiertas ahora')] : []));
  $('buscador').hidden = reuniones.length < 5;
  const b = plano($('buscar').value), ver = reuniones.filter(r => !b || plano(`${r.actividad} ${r.responsable} ${r.lugar}`).includes(b));
  const boton = (i, t, f) => el('button', { type: 'button', onclick: f }, icono(i), t);
  const accion = (i, t, avance, tarea) => boton(i, t, async e => {
    const x = e.currentTarget; aviso(''); try { await conBoton(x, avance, tarea); } catch (y) { aviso(y.message); }
  });
  const ir = (s, id) => { reunionActiva = id; seccion(s); };
  const mas = r => el('details', { class: 'mas' }, el('summary', { 'aria-label': 'Más opciones de ' + r.actividad }, icono('opciones')),
    el('div', {}, boton('editar', 'Editar datos', () => editarReunion(r)), boton('borrar', 'Eliminar', () => eliminarReunion(r))));
  $('lista').replaceChildren(...ver.map(r => el('article', { class: 'reunion ' + r.estado }, hojaFecha(r.fecha), mas(r),
    el('div', { class: 'detalle' }, el('h3', {}, r.actividad),
      el('p', { class: 'datos' }, horario(r) ? dato('reloj', horario(r)) : null, r.lugar ? dato(r.modalidad === 'Virtual' && !r.sinRegistro ? 'video' : 'lugar', r.lugar) : null, r.sinRegistro ? null : dato('personas', `${r.asistentes} ${r.asistentes === 1 ? 'asistente' : 'asistentes'}`), r.acta ? dato('acta', 'Acta guardada') : null),
      el('p', { class: 'estado' }, r.sinRegistro ? 'Solo acta, sin lista de asistencia' : ESTADOS[r.estado])),
    el('div', { class: 'botonera' },
      r.sinRegistro ? null : boton('enlace', 'Enlace y QR', () => mostrarEnlace(r)),
      boton('acta', 'Acta', () => ir('acta', r.id)), boton('bajar', 'Descargas', () => ir('descargas', r.id)),
      r.sinRegistro ? null : r.estado === 'cerrada'
        ? accion('abrir', 'Reabrir 30 min', 'Reabriendo', async () => { await privada('reabrir', { id: r.id, minutos: 30 }); await cargar(); })
        : accion('cerrar', 'Cerrar', 'Cerrando', async () => { await privada('cerrar', { id: r.id }); await cargar(); })))));
  if (!ver.length) $('lista').replaceChildren(el('div', { class: 'vacio' }, icono(b ? 'buscar' : 'agenda'), el('p', {}, b ? 'Ninguna reunión coincide con la búsqueda.' : 'Todavía no hay reuniones. Cree la primera para obtener su enlace y código QR.')));
  for (const s of [$('elegir'), $('elegirActa')]) {
    const antes = s.value;
    s.replaceChildren(el('option', { value: '' }, reuniones.length ? 'Seleccione una reunión' : 'Primero cree una reunión'), ...reuniones.map(r => el('option', { value: r.id }, [fechaCorta(r.fecha), r.actividad].filter(Boolean).join(', '))));
    if (reuniones.some(r => r.id === antes)) s.value = antes;
  }
}
document.addEventListener('click', e => { for (const d of document.querySelectorAll('.mas[open]')) if (!d.contains(e.target) || e.target.closest('.mas > div')) d.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') for (const d of document.querySelectorAll('.mas[open]')) d.open = false; });

/* ---------- Editar y eliminar ---------- */
const cierreVentana = () => el('button', { type: 'button', class: 'cerrarVentana', 'aria-label': 'Cerrar', onclick: () => $('ventana').close() }, icono('quitar'));
/** Vuelve a cargar y actualiza el acta abierta si es de esa reunión. */
async function trasCambiar(id) { await cargar(); if (id === actaAbierta()) refrescarActa(); }

function editarReunion(r) {
  if (r.sinRegistro) { reunionActiva = r.id; seccion('acta'); $('edicion').open = true; return aviso('Los datos de esta reunión están en «Editar el acta».', 'info'); }
  const f = el('form', { novalidate: true, class: 'enVentana' });
  camposReunion(f, r, 'Guardar cambios');
  f.addEventListener('submit', async e => {
    e.preventDefault(); aviso('');
    try {
      const d = leerReunion(f);
      await conBoton(f.querySelector('button.principal'), 'Guardando', async () => { await privada('editar', { ...d, id: r.id }); await trasCambiar(r.id); });
      $('ventana').close(); aviso('Reunión actualizada.', 'exito');
    } catch (x) { fallaVentana(f, x); }
  });
  $('contenidoVentana').replaceChildren(cierreVentana(), el('h2', { id: 'tituloVentana' }, 'Editar reunión'), r.asistentes ? el('p', { class: 'nota' }, 'La modalidad no se puede cambiar porque ya hay personas registradas.') : '', f);
  $('ventana').showModal();
}

function eliminarReunion(r) {
  const n = r.asistentes, grave = n > 0 || r.acta, pierde = [n ? `${n === 1 ? '1 asistente registrado' : `${n} asistentes registrados`}${r.modalidad === 'Presencial' ? ' con su firma' : ''}` : '', r.acta ? 'el acta y su transcripción' : ''].filter(Boolean);
  const campo = el('input', { autocomplete: 'off', autocapitalize: 'characters' });
  const borrar = el('button', { type: 'button', class: 'peligro', disabled: grave, onclick: async () => {
    aviso('');
    try {
      await conBoton(borrar, 'Eliminando', () => privada('eliminar', { id: r.id, asistentes: n }));
      if (reunionActiva === r.id) reunionActiva = '';
      if (actaAbierta() === r.id) limpiarActa();
      if ($('elegir').value === r.id) { $('elegir').value = ''; elegirDescarga(); }
      $('ventana').close(); await cargar(); aviso('Reunión eliminada.', 'exito');
    } catch (x) { fallaVentana(borrar.parentElement, x); if (x.codigo === 'cambio') cargar().catch(() => {}); }
  } }, icono('borrar'), 'Eliminar reunión');
  campo.addEventListener('input', () => { borrar.disabled = campo.value.trim().toUpperCase() !== 'ELIMINAR'; });
  $('contenidoVentana').replaceChildren(cierreVentana(), icono('alerta'), el('h2', { id: 'tituloVentana' }, '¿Eliminar esta reunión?'), el('p', {}, el('strong', {}, r.actividad), r.fecha ? ', ' + fechaLarga(r.fecha) : ''),
    el('p', {}, pierde.length ? `Se borrará también: ${pierde.join(' y ')}. No se puede deshacer desde el panel.` : r.sinRegistro ? 'No se puede deshacer desde el panel.' : 'No tiene asistentes ni acta. El enlace dejará de funcionar.'),
    grave ? el('label', {}, 'Para confirmar, escriba ELIMINAR', campo) : '',
    el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'secundario', onclick: () => $('ventana').close() }, 'Cancelar'), borrar));
  $('ventana').showModal();
}
/** Los mensajes flotantes quedan detrás de la ventana: el error se muestra dentro de ella. */
function fallaVentana(junto, x) {
  if (x.codigo === 'sesion') return aviso(x.message);
  let p = $('contenidoVentana').querySelector('.aviso');
  if (!p) { p = el('p', { role: 'alert' }); junto.before(p); }
  mostrarAviso(p, x.message);
  p.scrollIntoView({ block: 'nearest' });
}

$('buscar').addEventListener('input', pintarLista);
async function cargar() { reuniones = await privada('listar'); pintarLista(); }

alEnviar('formNueva', 'Generando enlace', async (_, form) => {
  const r = await privada('crear', leerReunion(form));
  camposReunion(form, null, 'Generar enlace y QR'); await cargar(); seccion('reuniones'); mostrarEnlace(r, true);
});

/* ---------- Consolidado ---------- */
const hoyBogota = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
for (const b of document.querySelectorAll('[data-periodo]')) b.addEventListener('click', () => {
  const h = hoyBogota(), f = $('filtros').elements, p = b.dataset.periodo;
  f.desde.value = p === 'todo' ? '' : p === 'mes' ? h.slice(0, 8) + '01' : h.slice(0, 5) + '01-01'; f.hasta.value = p === 'todo' ? '' : h;
  marcarPeriodo(p);
});
const marcarPeriodo = p => { for (const x of document.querySelectorAll('[data-periodo]')) x.setAttribute('aria-pressed', x.dataset.periodo === p); };
marcarPeriodo('todo');
$('filtros').addEventListener('input', () => marcarPeriodo(''));
alEnviar('filtros', 'Preparando Excel', async d => {
  const desde = d.get('desde'), hasta = d.get('hasta');
  if (desde && hasta && hasta < desde) throw new Error('La fecha final es anterior a la inicial.');
  const filas = (await privada('consolidado')).filter(x => (!desde || x.fecha >= desde) && (!hasta || x.fecha <= hasta))
    .sort((a, b) => (a.fecha + a.horaInicial + a.actividad + a.fechaRegistro).localeCompare(b.fecha + b.horaInicial + b.actividad + b.fechaRegistro));
  if (!filas.length) throw new Error('No hay asistentes registrados en ese periodo.');
  descargar(await generarExcel(filas), `Consolidado de asistencia ${hoyBogota()}.xlsx`);
  aviso(`Excel descargado con ${filas.length} ${filas.length === 1 ? 'registro' : 'registros'}.`, 'exito');
});

/* ---------- Inicio ---------- */
async function entrar() {
  await cargar();
  camposReunion($('formNueva'), null, 'Generar enlace y QR'); ver('panel'); seccion('reuniones');
}
window.addEventListener('DOMContentLoaded', async () => {
  try { sesion ? await entrar() : await pedirIngreso(); }
  catch (e) { if (e.codigo !== 'sesion') aviso(e.message); }
});
