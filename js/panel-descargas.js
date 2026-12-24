'use strict';
function elegirDescarga() {
  const r = reuniones.find(x => x.id === $('elegir').value);
  $('opcionesDescarga').hidden = !r;
  if (!r) return;
  const punto = (bien, texto, extra) => el('li', { class: bien ? 'si' : 'no' }, icono(bien ? 'chulo' : 'alerta'), el('span', {}, texto), extra);
  $('estadoDescarga').replaceChildren(
    punto(r.acta, r.acta ? 'Acta guardada' : 'Falta el acta', el('button', { type: 'button', class: 'enlace', onclick: () => seccion('acta') }, r.acta ? 'Revisar' : 'Crear acta')),
    r.sinRegistro ? punto(false, 'Sin lista de asistencia: ese formato sale en blanco para firmarlo a mano') : punto(r.asistentes > 0, r.asistentes === 1 ? '1 asistente registrado' : r.asistentes ? `${r.asistentes} asistentes registrados` : 'Nadie se ha registrado'),
    r.sinRegistro || r.estado === 'cerrada' ? '' : punto(false, 'El registro sigue abierto: pueden llegar más personas'));
  for (const b of document.querySelectorAll('[data-baja]')) b.disabled = !r.acta && !b.dataset.baja.startsWith('lista');
  $('textoConjunto').textContent = r.asistentes ? 'Primero el acta y al final el registro de asistencia.' : 'Primero el acta y al final el formato de asistencia en blanco.';
  $('textoLista').textContent = r.asistentes ? 'ME-SIG-F-002' : 'ME-SIG-F-002, en blanco';
  $('cajaDatos').hidden = r.sinRegistro;
  if (!r.sinRegistro) camposReunion($('datosReunion'), r, 'Guardar cambios'); $('cajaDatos').open = false;
}
$('elegir').addEventListener('change', () => { reunionActiva = $('elegir').value; elegirDescarga(); });

alEnviar('datosReunion', 'Guardando', async (_, form) => {
  await privada('editar', { ...leerReunion(form), id: $('elegir').value });
  await cargar(); elegirDescarga(); aviso('Datos de la reunión guardados.', 'exito');
});

/** Muestra lo que falta verificar y deja decidir. Devuelve true si se descarga de todos modos. */
function avisarPendientes(l) {
  return new Promise(responder => {
    const v = $('ventana'), cerrar = x => { respuesta = x; v.close(); };
    let respuesta = false;
    $('contenidoVentana').replaceChildren(icono('alerta'),
      el('h2', { id: 'tituloVentana' }, l.length === 1 ? 'Falta verificar 1 punto del acta' : `Falta verificar ${l.length} puntos del acta`),
      el('ul', { class: 'faltantes' }, ...l.slice(0, 6).map(p => el('li', {}, el('strong', {}, p.titulo), p.clase === 'nuevo' ? '' : p.frase ? ': ' + p.frase.slice(0, 110) + (p.frase.length > 110 ? '…' : '') : ' sin indicar')), l.length > 6 ? el('li', {}, `y ${l.length - 6} más`) : null),
      el('div', { class: 'acciones' }, el('button', { type: 'button', class: 'principal', onclick: () => { cerrar(false); seccion('acta'); esperarVerificacion(); } }, 'Verificar ahora'),
        el('button', { type: 'button', class: 'secundario', onclick: () => cerrar(true) }, 'Descargar de todos modos')));
    v.addEventListener('close', () => responder(respuesta), { once: true });
    v.showModal();
  });
}
/** Lleva al paso 4 cuando el acta termina de cargar. */
async function esperarVerificacion() {
  for (let i = 0; i < 100 && ($('pasosActa').hidden || $('verificacion').hidden); i++) await esperar(150);
  $('paso4').scrollIntoView({ block: 'start' });
}

for (const b of document.querySelectorAll('[data-baja]')) b.addEventListener('click', async () => {
  const [que, tipo] = b.dataset.baja.split('-'), id = $('elegir').value;
  aviso('');
  try {
    const hecho = await conBoton(b, 'Preparando', async () => {
      const [d, x] = await Promise.all([privada('detalle', { id }), que === 'lista' ? null : privada('acta', { id })]);
      const r = d.reunion, a = x && x.acta, nombre = t => [t, r.fecha, nombreArchivo(r.actividad)].filter(Boolean).join(' ');
      if (que !== 'lista') {
        if (!a) throw new Error('Esta reunión todavía no tiene acta guardada.');
        const faltan = pendientesActa(r, a, x.asistentes, {}, p => omitidos(id).includes(resumen(p.nombre)));
        if (faltan.length && !await avisarPendientes(faltan)) return false;
      }
      const acta = { tipo: 'acta', r, a }, lista = { tipo: 'asistencia', r, asistentes: d.asistentes };
      if (que === 'todo') {
        if (tipo === 'pdf') descargar(await generarPdf([acta, lista]), nombre('Acta y asistencia') + '.pdf');
        else if (tipo === 'word') descargar(await generarWordConjunto(r, a, d.asistentes), nombre('Acta y asistencia') + '.docx');
        else descargar(await generarExcelConjunto(r, a, d.asistentes), nombre('Acta y asistencia') + '.xlsx');
        return true;
      }
      const codigo = que === 'acta' ? 'ME-SIG-F-001' : 'ME-SIG-F-002';
      if (tipo === 'pdf') descargar(await generarPdf([que === 'acta' ? acta : lista]), nombre(codigo) + '.pdf');
      else descargar(que === 'acta' ? await generarActa(r, a) : await generarFormato(r, d.asistentes), nombre(codigo) + '.docx');
      return true;
    });
    if (hecho) aviso('Archivo descargado.', 'exito');
  } catch (e) { aviso(e.message); }
});
