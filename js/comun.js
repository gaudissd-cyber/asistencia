'use strict';
// Evita que otra página muestre esta dentro de un marco para engañar con clics.
if (window.top !== window.self) {
  document.documentElement.textContent = '';
  throw new Error('Página bloqueada dentro de un marco');
}

const $ = id => document.getElementById(id);

/** Crea elementos usando siempre texto plano: los datos de las personas nunca se interpretan como HTML. */
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...hijos.filter(h => h != null));
  return e;
}

class ErrorServidor extends Error {
  constructor(m, codigo) { super(m); this.codigo = codigo; }
}
const esperar = ms => new Promise(r => setTimeout(r, ms));

async function api(accion, datos = {}, reintentos = 0) {
  const url = CONFIG.URL_SERVIDOR;
  if (!/^(https:\/\/script\.google\.com\/|\/api$)/.test(url)) throw new ErrorServidor('Falta configurar la dirección del servidor en js/config.js.', 'config');
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, {
        method: 'POST', body: JSON.stringify({ ...datos, accion }),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', referrerPolicy: 'no-referrer'
      });
      const j = await r.json();
      if (j.ok) return j.datos;
      throw new ErrorServidor(j.error, j.codigo);
    } catch (e) {
      const pasajero = !(e instanceof ErrorServidor) || e.codigo === 'ocupado' || e.codigo === 'interno';
      if (!pasajero || i >= reintentos) {
        throw e instanceof ErrorServidor ? e : new ErrorServidor('No hay conexión con el servidor. Revise su internet e intente de nuevo.', 'red');
      }
      await esperar(1500 * (i + 1) + Math.random() * 1500);
    }
  }
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = f => { if (!f) return ''; const [a, m, d] = f.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };
const fechaCorta = f => f.split('-').reverse().join('/');
const hora12 = h => { if (!h) return ''; const [x, m] = h.split(':'); return `${x % 12 || 12}:${m} ${x < 12 ? 'AM' : 'PM'}`; };
const horario = r => [r.horaInicial, r.horaFinal].filter(Boolean).map(hora12).join(' a ');
/** Milisegundos -> "21 de diciembre, 3:30 PM" en hora de Colombia. */
function momento(ms) {
  const [f, h] = new Date(ms - 5 * 3600000).toISOString().split('T');
  return `${fechaLarga(f).replace(/ de \d{4}$/, '')}, ${hora12(h.slice(0, 5))}`;
}

/** Ejecuta una tarea mostrando el avance en el botón. */
async function conBoton(boton, texto, tarea) {
  const antes = [...boton.childNodes];
  boton.disabled = true; boton.replaceChildren(el('span', { class: 'girando' }), texto);
  try { return await tarea(); } finally { boton.disabled = false; boton.replaceChildren(...antes); }
}
/** Confirma una acción en el mismo botón durante unos segundos. */
function confirmarEn(boton, texto) {
  if (boton.dataset.ocupado) return;
  const antes = [...boton.childNodes];
  boton.dataset.ocupado = 1; boton.replaceChildren(icono('chulo'), texto);
  setTimeout(() => { delete boton.dataset.ocupado; boton.replaceChildren(...antes); }, 2500);
}

function mostrarAviso(e, texto, tipo = 'error') {
  e.textContent = texto || ''; e.className = 'aviso ' + tipo; e.hidden = !texto;
}

/** Hoja de calendario con el día de la reunión. */
function hojaFecha(f) {
  if (!f) return el('span', { class: 'hoja', 'aria-hidden': 'true' }, el('span', {}, 'sin'), el('strong', {}, '?'));
  const [, m, d] = f.split('-').map(Number);
  return el('span', { class: 'hoja', 'aria-hidden': 'true' }, el('span', {}, MESES[m - 1].slice(0, 3)), el('strong', {}, String(d)));
}
const dato = (i, t) => el('span', { class: 'dato' }, icono(i), el('span', {}, t));

/** Copia texto; si el navegador bloquea el portapapeles moderno usa el método anterior. */
async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { /* se intenta abajo */ }
  const t = el('textarea', { class: 'trampa', readonly: true }), foco = document.activeElement;
  t.value = texto; document.body.append(t); t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* sin soporte */ }
  t.remove(); foco?.focus?.(); return ok;
}
