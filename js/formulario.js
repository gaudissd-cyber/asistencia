'use strict';
const idReunion = location.hash.slice(1);
const f = $('formulario');
let reunion, envio;

/* ---------- Firma ---------- */
const lienzo = $('firma'), pincel = lienzo.getContext('2d');
let trazos = [];
const grosor = 2.4;

function dibujarFirma(ctx, escala, dx = 0, dy = 0) {
  ctx.lineWidth = grosor * escala; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = '#0b1f3a';
  for (const t of trazos) {
    ctx.beginPath();
    if (t.length === 1) { ctx.arc((t[0][0] - dx) * escala, (t[0][1] - dy) * escala, grosor * escala / 2, 0, 7); ctx.fill(); continue; }
    t.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo']((x - dx) * escala, (y - dy) * escala));
    ctx.stroke();
  }
}
function pintar() {
  const d = window.devicePixelRatio || 1, w = Math.round(lienzo.clientWidth * d), h = Math.round(lienzo.clientHeight * d);
  if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
  pincel.clearRect(0, 0, w, h); dibujarFirma(pincel, d);
  $('guiaFirma').hidden = trazos.length > 0; avanzar();
}
const punto = e => { const r = lienzo.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
let activo = null;
lienzo.addEventListener('pointerdown', e => {
  if (activo !== null || e.button > 0) return;
  activo = e.pointerId; lienzo.setPointerCapture(activo); trazos.push([punto(e)]); pintar(); e.preventDefault();
});
lienzo.addEventListener('pointermove', e => {
  if (e.pointerId !== activo) return;
  for (const p of (e.getCoalescedEvents?.() || [e])) trazos[trazos.length - 1].push(punto(p));
  pintar();
});
for (const t of ['pointerup', 'pointercancel']) lienzo.addEventListener(t, e => { if (e.pointerId === activo) activo = null; });
window.addEventListener('resize', pintar);
$('borrarFirma').addEventListener('click', () => { trazos = []; pintar(); });

const cajaFirma = () => {
  const p = trazos.flat(), xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
const hayFirma = () => { if (!trazos.length) return false; const c = cajaFirma(); return c.w + c.h > 30; };

/** Recorta la firma y la reduce hasta que quepa en el límite del servidor. */
function imagenFirma() {
  const c = cajaFirma(), m = 4;
  for (let s = Math.min(320 / (c.w + 2 * m), 120 / (c.h + 2 * m), 2); ; s *= 0.8) {
    const l = document.createElement('canvas');
    l.width = Math.max(1, Math.round((c.w + 2 * m) * s)); l.height = Math.max(1, Math.round((c.h + 2 * m) * s));
    dibujarFirma(l.getContext('2d'), s, c.x - m, c.y - m);
    const u = l.toDataURL('image/png');
    if (u.length < 38000) return u;
  }
}

/* ---------- Formulario ---------- */
const nuevoEnvio = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

const ETIQUETAS = { nombre: 'nombre y apellidos', documento: 'No. de documento', vinculacion: 'tipo de vinculación', entidad: 'entidad',
  dependencia: 'dependencia', cargo: 'cargo', telefono: 'teléfono o celular', email: 'e-mail' };

function primerError() {
  for (const c of f.elements) {
    if (!c.name) continue;
    if (!['checkbox', 'radio'].includes(c.type) && c.name !== 'sitioWeb') c.value = c.value.trim();
    const mal = !c.checkValidity();
    c.setAttribute('aria-invalid', mal);
  }
  const c = [...f.elements].find(x => x.name && !x.checkValidity());
  if (c && c.name !== 'autoriza') return [c, (c.validity.valueMissing ? 'Falta: ' : 'Revise: ') + ETIQUETAS[c.name] + '.'];
  if (reunion.modalidad === 'Presencial' && !hayFirma()) return [lienzo, 'Falta la firma.'];
  if (c) return [c, 'Debe autorizar el tratamiento de datos para registrarse.'];
}

/** Muestra cuánto falta del formulario. */
function avanzar() {
  if (!reunion) return;
  const campos = Object.keys(ETIQUETAS).map(k => !!f.elements[k].value.trim());
  if (reunion.modalidad === 'Presencial') campos.push(hayFirma());
  campos.push(f.elements.autoriza.checked);
  const n = campos.filter(Boolean).length;
  $('barra').style.setProperty('--parte', n / campos.length);
  $('conteo').textContent = n === campos.length ? 'Todo listo para registrar' : `${n} de ${campos.length} completos`;
}
f.addEventListener('input', e => { e.target.removeAttribute('aria-invalid'); $('error').hidden = true; avanzar(); }); f.addEventListener('change', avanzar);

f.addEventListener('change', e => {
  if (e.target.name !== 'vinculacion') return;
  const c = f.elements.entidad;
  if (e.target.value === 'Externo') { if (c.value === CONFIG.ENTIDAD) c.value = ''; }
  else if (!c.value.trim()) c.value = CONFIG.ENTIDAD;
});

f.addEventListener('submit', async e => {
  e.preventDefault();
  mostrarAviso($('error'), '');
  const mal = primerError();
  if (mal) { mostrarAviso($('error'), mal[1]); mal[0].focus({ preventScroll: true }); (mal[0].closest('label, .lienzo') || mal[0]).scrollIntoView({ block: 'center' }); return; }
  const d = Object.fromEntries(new FormData(f));
  d.autoriza = f.elements.autoriza.checked; d.id = idReunion; d.envio = envio;
  if (reunion.modalidad === 'Presencial') d.firma = imagenFirma();
  try {
    const r = await conBoton($('enviar'), 'Registrando…', () => api('registrar', d, 3));
    f.hidden = $('estado').hidden = true; $('listo').hidden = false;
    $('resumen').textContent = `${d.nombre}, su registro quedó guardado a las ${hora12(r.hora.slice(11, 16))}. Ya puede cerrar esta página.`;
    f.reset(); trazos = []; $('listo').focus();
  } catch (x) {
    mostrarAviso($('error'), x.message);
    if (x.codigo === 'cerrada') { $('enviar').disabled = true; }
  }
});

$('otra').addEventListener('click', () => { $('listo').hidden = true; $('estado').hidden = false; abrirFormulario(); f.elements.nombre.focus(); });

function abrirFormulario() {
  envio = nuevoEnvio(); f.hidden = false; $('enviar').disabled = false;
  $('zonaFirma').hidden = reunion.modalidad !== 'Presencial';
  pintar();
}

async function iniciar() {
  if (CONFIG.URL_POLITICA.startsWith('https://')) { $('politica').href = CONFIG.URL_POLITICA; $('politica').hidden = false; }
  const estado = $('estado');
  if (!idReunion) return mostrarAviso(estado, 'Abra el enlace o escanee el código QR que compartió el responsable de la reunión.', 'info');
  try { reunion = await api('reunion', { id: idReunion }, 3); }
  catch (e) { return mostrarAviso(estado, e.message); }
  $('reunion').replaceChildren(hojaFecha(reunion.fecha), el('div', {}, el('h2', {}, reunion.actividad),
    el('p', { class: 'datos' }, dato('agenda', fechaLarga(reunion.fecha)), dato('reloj', `${hora12(reunion.horaInicial)} a ${hora12(reunion.horaFinal)}`),
      dato(reunion.modalidad === 'Virtual' ? 'video' : 'lugar', reunion.lugar), dato('persona', 'Responsable: ' + reunion.responsable))));
  $('reunion').hidden = false;
  if (reunion.estado === 'pendiente') return mostrarAviso(estado, `El registro abre el ${momento(reunion.apertura)}. Vuelva a abrir este enlace a esa hora.`, 'info');
  if (reunion.estado === 'cerrada') return mostrarAviso(estado, `El registro cerró el ${momento(reunion.cierre)}. Si asistió y no alcanzó a registrarse, avise al responsable.`);
  mostrarAviso(estado, `Puede registrarse hasta el ${momento(reunion.cierre)}.`, 'info');
  abrirFormulario();
}
window.addEventListener('hashchange', () => location.reload());
iniciar();
