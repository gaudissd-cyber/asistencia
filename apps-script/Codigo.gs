/**
 * REGISTRO DE ASISTENCIA - ME-SIG-F-002
 * Servidor en Google Apps Script. Va dentro de una hoja de cálculo PRIVADA
 * (Extensiones > Apps Script). No contiene claves: se crean al ejecutar "configurar".
 *
 * Funciones que ejecuta el administrador desde el editor:
 *   configurar()         Primera vez: prepara las hojas y entrega un código de activación.
 *   restablecerAcceso()  Si olvidó la contraseña: anula todo acceso y entrega otro código.
 *   desbloquear()        Quita el bloqueo por intentos fallidos.
 */

var HOJAS = {
  reuniones: ['id', 'actividad', 'responsable', 'lugar', 'fecha', 'horaInicial', 'horaFinal',
    'modalidad', 'minAntes', 'minDespues', 'apertura', 'cierre', 'creada', 'tipo'],   // tipo "acta": sin registro virtual de asistencia
  registros: ['id', 'idReunion', 'fechaRegistro', 'nombre', 'documento', 'vinculacion', 'entidad',
    'dependencia', 'cargo', 'telefono', 'email', 'autorizacionDatos', 'envio'],
  firmas: ['idRegistro', 'imagen'],
  actas: ['idReunion', 'numero', 'dependencia', 'objetivo', 'orden', 'desarrollo', 'compromisos', 'convocados', 'actualizada'],
  transcripciones: ['idReunion', 'parte', 'texto'],
  bitacora: ['fecha', 'evento', 'detalle']
};
var NOMBRES = { reuniones: 'Reuniones', registros: 'Registros', firmas: 'Firmas', actas: 'Actas', transcripciones: 'Transcripciones', bitacora: 'Bitacora' };

var VINCULACIONES = ['Planta', 'Contratista', 'Externo'];
var CODIGO_POR_CORREO = false;    // true = además de la contraseña, pide un código enviado al correo
var INTENTOS = 5;                 // fallos permitidos antes de bloquear
var BLOQUEO_MIN = 15;             // primer bloqueo; se duplica hasta BLOQUEO_MAX
var BLOQUEO_MAX = 60;
var CODIGO_SEG = 600;             // vigencia del código enviado al correo
var CODIGOS_HORA = 10;            // códigos por correo, máximo por hora
var SESION_INACTIVA_SEG = 7200;   // 2 horas sin actividad
var SESION_TOTAL_SEG = 28800;     // 8 horas en total
var DISPOSITIVO_DIAS = 60;
var ACTIVACION_MIN = 60;
var MAX_CUERPO = 60000;
var MAX_CUERPO_ACTA = 1500000;    // solo para guardar actas, con sesión
var MAX_TRANSCRIPCION = 800000;   // unas 10 horas de reunión
var MAX_CELDA = 45000;            // Google Sheets admite 50.000 caracteres por celda
var MAX_FIRMA = 40000;
var MAX_POR_REUNION = 1000;
var MAX_POR_MINUTO = 120;         // registros por minuto en una misma reunión

/* ===================== Entrada ===================== */

var PUBLICAS = { reunion: verReunion_, registrar: registrar_, parametros: parametros_,
  activar: activar_, ingreso: ingreso_, verificar: verificar_ };
var PRIVADAS = { listar: listar_, crear: crear_, editar: editar_, eliminar: eliminar_, cerrar: cerrar_, reabrir: reabrir_,
  detalle: detalle_, consolidado: consolidado_, acta: acta_, guardarActa: guardarActa_, salir: salir_ };

function doGet() {
  return salida_({ ok: false, error: 'Use el formulario de asistencia.' });
}

function doPost(e) {
  try {
    var cuerpo = e && e.postData && e.postData.contents;
    if (typeof cuerpo !== 'string' || cuerpo.length > MAX_CUERPO_ACTA) throw aviso_('Solicitud no válida.');
    var p;
    try { p = JSON.parse(cuerpo); } catch (x) { throw aviso_('Solicitud no válida.'); }
    if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.accion !== 'string') throw aviso_('Solicitud no válida.');
    if (cuerpo.length > MAX_CUERPO && p.accion !== 'guardarActa') throw aviso_('Solicitud no válida.');
    if (tiene_(PUBLICAS, p.accion)) return salida_({ ok: true, datos: PUBLICAS[p.accion](p) });
    if (tiene_(PRIVADAS, p.accion)) {
      exigirSesion_(p.sesion);
      return salida_({ ok: true, datos: PRIVADAS[p.accion](p) });
    }
    throw aviso_('Solicitud no válida.');
  } catch (err) {
    if (err && err.aviso) return salida_({ ok: false, error: err.message, codigo: err.codigo || '' });
    console.error(err && err.stack || err); // el detalle queda solo en el registro interno
    return salida_({ ok: false, error: 'No se pudo completar la solicitud. Intente de nuevo.', codigo: 'interno' });
  }
}

function salida_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function aviso_(mensaje, codigo) {
  var e = new Error(mensaje); e.aviso = true; e.codigo = codigo; return e;
}
function tiene_(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

/* ===================== Formulario público ===================== */

function verReunion_(p) {
  var r = buscarReunion_(p.id);
  return publica_(r);
}

function publica_(r) {
  return { actividad: r.actividad, responsable: r.responsable, lugar: r.lugar, fecha: r.fecha,
    horaInicial: r.horaInicial, horaFinal: r.horaFinal, modalidad: r.modalidad,
    estado: estado_(r), apertura: Number(r.apertura), cierre: Number(r.cierre) };
}

function estado_(r) {
  var ahora = Date.now();
  return ahora < Number(r.apertura) ? 'pendiente' : ahora >= Number(r.cierre) ? 'cerrada' : 'abierta';
}

function registrar_(p) {
  // Casilla trampa: las personas no la ven; los robots la llenan.
  if (p.sitioWeb) throw aviso_('Solicitud no válida.');
  if (p.autoriza !== true) throw aviso_('Debe autorizar el tratamiento de datos para registrarse.');
  var d = {
    nombre: texto_(p.nombre, 'Nombre y apellidos', 5, 120),
    documento: texto_(p.documento, 'No. de documento', 4, 20).replace(/[.\s-]/g, '').toUpperCase(),
    vinculacion: opcion_(p.vinculacion, 'Tipo de vinculación', VINCULACIONES),
    entidad: texto_(p.entidad, 'Entidad', 2, 120),
    dependencia: texto_(p.dependencia, 'Dependencia', 2, 120),
    cargo: texto_(p.cargo, 'Cargo', 2, 120),
    telefono: texto_(p.telefono, 'Teléfono o celular', 7, 25),
    email: texto_(p.email, 'E-mail', 6, 120).toLowerCase()
  };
  if (!/^[A-Z0-9]{4,15}$/.test(d.documento)) throw aviso_('El No. de documento solo puede tener letras y números.');
  var digitos = d.telefono.replace(/\D/g, '');
  if (!/^\+?[0-9 ()-]+$/.test(d.telefono) || digitos.length < 7 || digitos.length > 15) throw aviso_('Revise el teléfono o celular.');
  if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(d.email)) throw aviso_('Revise el e-mail.');
  if (typeof p.envio !== 'string' || !/^[a-f0-9]{32}$/.test(p.envio)) throw aviso_('Solicitud no válida.');

  return conCandado_(function () {
    var r = buscarReunion_(p.id);
    var est = estado_(r);
    if (est === 'pendiente') throw aviso_('El registro de esta reunión todavía no está abierto.', 'pendiente');
    if (est === 'cerrada') throw aviso_('El registro de esta reunión ya cerró.', 'cerrada');
    var firma = r.modalidad === 'Presencial' ? validarFirma_(p.firma) : null;

    var previos = leer_('registros').filter(function (x) { return x.idReunion === r.id; });
    for (var i = 0; i < previos.length; i++) {
      if (previos[i].documento === d.documento) {
        if (previos[i].envio === p.envio) return { hora: previos[i].fechaRegistro }; // reintento por mala conexión
        throw aviso_('Este documento ya está registrado en esta reunión.', 'repetido');
      }
    }
    if (previos.length >= MAX_POR_REUNION) throw aviso_('La reunión alcanzó el máximo de registros. Avise al responsable.');
    limitar_('reg_' + r.id, MAX_POR_MINUTO, 60, 'Hay muchas personas registrándose. Espere un minuto e intente de nuevo.');

    var id = aleatorio_(), hora = fechaBogota_(Date.now());
    if (firma) agregar_('firmas', { idRegistro: id, imagen: firma });
    d.id = id; d.idReunion = r.id; d.fechaRegistro = hora; d.autorizacionDatos = 'Sí - ' + hora; d.envio = p.envio;
    agregar_('registros', d);
    return { hora: hora };
  });
}

/** Acepta únicamente un PNG real y pequeño. */
function validarFirma_(f) {
  if (typeof f !== 'string' || !f) throw aviso_('Falta la firma.');
  var m = /^data:image\/png;base64,([A-Za-z0-9+\/]+={0,2})$/.exec(f);
  if (!m || f.length > MAX_FIRMA || m[1].length % 4 || m[1].length < 80) throw aviso_('La firma no es válida. Bórrela y firme de nuevo.');
  var b = Utilities.base64Decode(m[1]).map(function (x) { return x & 255; });
  var cab = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
  for (var i = 0; i < cab.length; i++) if (b[i] !== cab[i]) throw aviso_('La firma no es válida. Bórrela y firme de nuevo.');
  var ancho = ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0;
  var alto = ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0;
  if (!ancho || !alto || ancho > 800 || alto > 400) throw aviso_('La firma no es válida. Bórrela y firme de nuevo.');
  return f;
}

/* ===================== Acceso del administrador ===================== */

function parametros_() {
  var ps = props_();
  if (!ps.getProperty('SAL')) throw aviso_('Falta ejecutar "configurar" en Apps Script.', 'sinconfigurar');
  return { sal: ps.getProperty('SAL'), activa: !!ps.getProperty('CLAVE') };
}

/** Crea la contraseña con el código de un solo uso que entrega configurar(). */
function activar_(p) {
  var res = conCandado_(function () {
    var ps = props_(), c = contador_(null);
    exigirSinBloqueo_(c);
    var a = json_(ps.getProperty('ACTIVACION'));
    var bien = typeof p.codigo === 'string' && a && Date.now() < a.vence &&
      iguales_(hmac_('act:' + p.codigo.replace(/[\s-]/g, '').toUpperCase()), a.h);
    if (!bien) return fallo_(c, 'activación');
    if (!esClave_(p.clave)) throw aviso_('Solicitud no válida.');
    ps.setProperty('CLAVE', hmac_('clave:' + p.clave));
    ps.deleteProperty('ACTIVACION');
    limpiarContador_(c);
    bitacora_('Contraseña creada', '');
    return { bien: true };
  });
  if (!res.bien) throw res.error;
  return {};
}

/** Contraseña. El navegador envía una derivación PBKDF2, nunca la contraseña. */
function ingreso_(p) {
  var res = conCandado_(function () {
    var ps = props_(), c = contador_(p.dispositivo);
    exigirSinBloqueo_(c);
    var guardada = ps.getProperty('CLAVE') || hmac_('inexistente');
    var bien = esClave_(p.clave) && iguales_(hmac_('clave:' + p.clave), guardada) && !!ps.getProperty('CLAVE');
    if (!bien) return fallo_(c, 'contraseña');
    if (!CODIGO_POR_CORREO) return { bien: true, datos: abrirSesion_(c, !c.confiable) };
    limitar_('codigos', CODIGOS_HORA, 3600, 'Se pidieron demasiados códigos. Espere una hora.');
    var paso = aleatorio_(), codigo = codigoNumerico_();
    CacheService.getScriptCache().put('paso_' + hmac_('paso:' + paso),
      JSON.stringify({ h: hmac_('otp:' + paso + ':' + codigo), n: 0 }), CODIGO_SEG);
    return { bien: true, paso: paso, codigo: codigo };
  });
  if (!res.bien) throw res.error;
  if (res.datos) return res.datos;
  correo_('Código de ingreso: ' + res.codigo,
    'Su código para entrar al panel de asistencia es ' + res.codigo + '. Vence en 10 minutos.\n\n' +
    'Si usted no intentó entrar, alguien conoce su contraseña: cámbiela ejecutando "restablecerAcceso" en Apps Script.');
  return { paso: res.paso };
}

/** Segundo paso opcional (CODIGO_POR_CORREO): código de 6 dígitos enviado al correo. */
function verificar_(p) {
  var res = conCandado_(function () {
    var c = contador_(p.dispositivo), cache = CacheService.getScriptCache();
    exigirSinBloqueo_(c);
    var clave = typeof p.paso === 'string' ? 'paso_' + hmac_('paso:' + p.paso) : '';
    var o = clave ? json_(cache.get(clave)) : null;
    var bien = o && typeof p.codigo === 'string' && /^\d{6}$/.test(p.codigo) &&
      iguales_(hmac_('otp:' + p.paso + ':' + p.codigo), o.h);
    if (!bien) {
      if (o) {
        o.n++;
        if (o.n >= INTENTOS) cache.remove(clave); else cache.put(clave, JSON.stringify(o), CODIGO_SEG);
      }
      return fallo_(c, 'código');
    }
    cache.remove(clave); // un solo uso
    return { bien: true, datos: abrirSesion_(c, p.recordar === true), nuevo: !c.confiable };
  });
  if (!res.bien) throw res.error;
  if (res.nuevo) correo_('Ingreso al panel de asistencia', 'Se entró al panel desde un equipo no recordado, ' +
    fechaBogota_(Date.now()) + '.\nSi no fue usted, ejecute "restablecerAcceso" en Apps Script.');
  return res.datos;
}

function abrirSesion_(c, recordar) {
  limpiarContador_(c);
  var sesion = aleatorio_() + aleatorio_();
  CacheService.getScriptCache().put('ses_' + hmac_('ses:' + sesion), JSON.stringify({ i: Date.now(), v: version_() }), SESION_INACTIVA_SEG);
  bitacora_('Ingreso', c.confiable ? 'Equipo conocido' : 'Equipo nuevo');
  return { sesion: sesion, dispositivo: recordar ? recordarDispositivo_() : '' };
}

function exigirSesion_(s) {
  var cache = CacheService.getScriptCache(), error = aviso_('La sesión terminó. Ingrese de nuevo.', 'sesion');
  if (typeof s !== 'string' || !/^[a-f0-9]{64}$/.test(s)) throw error;
  var k = 'ses_' + hmac_('ses:' + s), o = json_(cache.get(k));
  if (!o || o.v !== version_()) throw error;
  var resta = SESION_TOTAL_SEG - Math.floor((Date.now() - o.i) / 1000);
  if (resta <= 0) { cache.remove(k); throw error; }
  cache.put(k, JSON.stringify(o), Math.min(SESION_INACTIVA_SEG, resta));
}

function salir_(p) {
  CacheService.getScriptCache().remove('ses_' + hmac_('ses:' + p.sesion));
  return {};
}

/* Los intentos desde un equipo ya recordado se cuentan aparte. Así un atacante puede
   bloquear los ingresos desconocidos, pero no dejar por fuera al administrador. */
function contador_(dispositivo) {
  var clave = 'FALLOS', confiable = false;
  if (typeof dispositivo === 'string' && /^[a-f0-9]{64}$/.test(dispositivo)) {
    var h = hmac_('disp:' + dispositivo);
    confiable = dispositivos_().some(function (d) { return iguales_(d.h, h); });
    if (confiable) clave = 'FALLOS_' + h.slice(0, 16);
  }
  var c = json_(props_().getProperty(clave)) || { n: 0, hasta: 0 };
  return { clave: clave, confiable: confiable, n: c.n, hasta: c.hasta };
}
function exigirSinBloqueo_(c) {
  if (Date.now() < c.hasta) {
    throw aviso_('Acceso bloqueado por intentos fallidos. Intente en ' + Math.ceil((c.hasta - Date.now()) / 60000) + ' min.', 'bloqueado');
  }
}
function fallo_(c, tipo) {
  c.n++;
  var error = aviso_('Los datos de ingreso no son correctos.', 'credenciales');
  if (c.n % INTENTOS === 0) {
    var min = Math.min(BLOQUEO_MIN * Math.pow(2, c.n / INTENTOS - 1), BLOQUEO_MAX);
    c.hasta = Date.now() + min * 60000;
    bitacora_('Bloqueo', c.n + ' intentos fallidos (' + tipo + '), ' + min + ' min');
    if (c.n === INTENTOS) {
      try {
        correo_('Alerta: intentos de ingreso', 'Hubo ' + c.n + ' intentos fallidos de entrar al panel de asistencia. ' +
          'El acceso quedó bloqueado ' + min + ' minutos.');
      } catch (x) { console.error(x); }
    }
    error = aviso_('Acceso bloqueado por intentos fallidos. Intente en ' + min + ' min.', 'bloqueado');
  }
  props_().setProperty(c.clave, JSON.stringify({ n: c.n, hasta: c.hasta }));
  return { bien: false, error: error };
}
function limpiarContador_(c) {
  props_().deleteProperty(c.clave);
  props_().deleteProperty('FALLOS');
}
function dispositivos_() {
  return (json_(props_().getProperty('DISPOSITIVOS')) || []).filter(function (d) { return d.vence > Date.now(); });
}
function recordarDispositivo_() {
  var t = aleatorio_() + aleatorio_(), lista = dispositivos_();
  lista.push({ h: hmac_('disp:' + t), vence: Date.now() + DISPOSITIVO_DIAS * 86400000 });
  props_().setProperty('DISPOSITIVOS', JSON.stringify(lista.slice(-5)));
  return t;
}

/* ===================== Panel ===================== */

function listar_() {
  var n = {};
  leer_('registros').forEach(function (x) { n[x.idReunion] = (n[x.idReunion] || 0) + 1; });
  var h = hoja_('actas'), filas = h.getLastRow() - 1, conActa = {};
  if (filas > 0) h.getRange(2, 1, filas, 1).getValues().forEach(function (v) { conActa[v[0]] = true; });
  return leer_('reuniones').map(function (r) {
    var o = completa_(r, n[r.id] || 0);
    o.acta = tiene_(conActa, r.id);
    return o;
  }).reverse();
}

function completa_(r, asistentes) {
  var o = publica_(r);
  o.id = r.id; o.asistentes = asistentes; o.sinRegistro = r.tipo === 'acta';
  o.minAntes = Number(r.minAntes); o.minDespues = Number(r.minDespues);
  return o;
}

/** Reunión que solo existe para su acta: no recibe registros y sus datos, salvo el tema, pueden faltar. */
function datosSoloActa_(p) {
  var r = { actividad: texto_(p.actividad, 'Actividad', 3, 200), responsable: libre_(p.responsable, 'Responsable', 150, false),
    lugar: libre_(p.lugar, 'Lugar', 150, false), fecha: libre_(p.fecha, 'Fecha', 10, false), horaInicial: libre_(p.horaInicial, 'Hora inicial', 5, false),
    horaFinal: libre_(p.horaFinal, 'Hora final', 5, false), modalidad: 'Virtual', minAntes: 0, minDespues: 0, apertura: 0, cierre: 0, tipo: 'acta' };
  validarFechaHora_(r);
  return r;
}

function datosReunion_(p) {
  var r = {
    actividad: texto_(p.actividad, 'Actividad', 3, 200),
    responsable: texto_(p.responsable, 'Responsable', 3, 150),
    lugar: texto_(p.lugar, 'Lugar', 2, 150),
    fecha: texto_(p.fecha, 'Fecha', 10, 10),
    horaInicial: texto_(p.horaInicial, 'Hora inicial', 5, 5),
    horaFinal: texto_(p.horaFinal, 'Hora final', 5, 5),
    modalidad: opcion_(p.modalidad, 'Modalidad', ['Presencial', 'Virtual']),
    minAntes: entero_(p.minAntes, 0, 1440), minDespues: entero_(p.minDespues, 0, 1440)
  };
  validarFechaHora_(r);
  r.apertura = Date.parse(r.fecha + 'T' + r.horaInicial + ':00-05:00') - r.minAntes * 60000;
  r.cierre = Date.parse(r.fecha + 'T' + r.horaFinal + ':00-05:00') + r.minDespues * 60000;
  return r;
}

/** Los campos vacíos se aceptan aquí; datosReunion_ ya exige que estén completos. */
function validarFechaHora_(r) {
  var hora = /^(([01]\d|2[0-3]):[0-5]\d)?$/;
  if (r.fecha) {
    var f = new Date(r.fecha + 'T00:00:00Z');
    if (!/^20\d\d-\d\d-\d\d$/.test(r.fecha) || isNaN(f) || f.toISOString().slice(0, 10) !== r.fecha) throw aviso_('Revise la fecha.');
  }
  if (!hora.test(r.horaInicial) || !hora.test(r.horaFinal)) throw aviso_('Revise las horas.');
  if (r.horaInicial && r.horaFinal && r.horaFinal <= r.horaInicial) throw aviso_('La hora final debe ser posterior a la hora inicial.');
}

function crear_(p) {
  var solo = p.sinRegistro === true, r = solo ? datosSoloActa_(p) : datosReunion_(p);
  if (!solo && r.cierre <= Date.now()) throw aviso_('Con esos datos el enlace ya estaría cerrado. Revise la fecha y las horas.');
  return conCandado_(function () {
    r.id = aleatorio_(); r.creada = fechaBogota_(Date.now());
    agregar_('reuniones', r);
    return completa_(r, 0);
  });
}

function editar_(p) {
  return conCandado_(function () {
    var r = buscarReunion_(p.id);
    if (r.tipo === 'acta') { actualizar_(r, datosSoloActa_(p)); return completa_(r, 0); }
    var n = datosReunion_(p);
    var total = leer_('registros').filter(function (x) { return x.idReunion === r.id; }).length;
    if (total && n.modalidad !== r.modalidad) throw aviso_('No se puede cambiar la modalidad: ya hay personas registradas.');
    // Si no cambió el horario se respeta un cierre o reapertura manual.
    var igual = ['fecha', 'horaInicial', 'horaFinal'].every(function (k) { return n[k] === r[k]; }) &&
      n.minAntes === Number(r.minAntes) && n.minDespues === Number(r.minDespues);
    if (igual) { n.apertura = Number(r.apertura); n.cierre = Number(r.cierre); }
    actualizar_(r, n);
    return completa_(r, total);
  });
}

/** Borra la reunión con sus registros, firmas, acta y transcripción. Exige confirmar cuántos asistentes tiene. */
function eliminar_(p) {
  return conCandado_(function () {
    var r = buscarReunion_(p.id), ids = {}, n = 0;
    leer_('registros').forEach(function (x) { if (x.idReunion === r.id) { ids[x.id] = true; n++; } });
    if (p.asistentes !== n) throw aviso_('La lista de asistencia cambió mientras confirmaba. Revise de nuevo.', 'cambio');
    borrarFilas_('firmas', leerPor_('firmas', ids));
    borrarFilas_('registros', leerPor_('registros', ids));
    borrarFilas_('actas', leerPor_('actas', clave_(r.id)));
    borrarFilas_('transcripciones', leerPor_('transcripciones', clave_(r.id)));
    borrarFilas_('reuniones', [r]); // de última: si algo falla antes, se puede repetir
    bitacora_('Reunión eliminada', r.actividad + ' (' + r.fecha + '), ' + n + ' asistentes');
    return {};
  });
}

function cerrar_(p) {
  return conCandado_(function () {
    var r = buscarReunion_(p.id);
    actualizar_(r, { cierre: Date.now() });
    return publica_(r);
  });
}

function reabrir_(p) {
  var min = entero_(p.minutos, 5, 1440);
  return conCandado_(function () {
    var r = buscarReunion_(p.id), ahora = Date.now();
    if (r.tipo === 'acta') throw aviso_('Esta reunión no usa registro de asistencia.');
    actualizar_(r, { apertura: Math.min(Number(r.apertura), ahora), cierre: ahora + min * 60000 });
    return publica_(r);
  });
}

function detalle_(p) {
  var r = buscarReunion_(p.id);
  var propios = leer_('registros').filter(function (x) { return x.idReunion === r.id; });
  var firmas = r.modalidad === 'Presencial' ? firmasDe_(propios) : {};
  var lista = propios.map(function (x) {
    var o = persona_(x); o.firma = firmas[x.id] || ''; return o;
  });
  bitacora_('Descarga de formato', r.actividad);
  return { reunion: completa_(r, lista.length), asistentes: lista };
}

function firmasDe_(registros) {
  var buscadas = {}, firmas = {};
  registros.forEach(function (x) { buscadas[x.id] = true; });
  leerPor_('firmas', buscadas).forEach(function (f) { firmas[f.idRegistro] = f.imagen; });
  return firmas;
}

/** Lee solo las filas cuya primera columna está en "buscadas", por tramos: las hojas de textos e imágenes crecen mucho. */
function leerPor_(n, buscadas) {
  var h = hoja_(n), cols = HOJAS[n], total = h.getLastRow() - 1, filas = [];
  if (total < 1 || !Object.keys(buscadas).length) return filas;
  var ids = h.getRange(2, 1, total, 1).getValues();
  for (var i = 0; i < total; i++) {
    if (!tiene_(buscadas, ids[i][0])) continue;
    var j = i;
    while (j + 1 < total && tiene_(buscadas, ids[j + 1][0])) j++;
    h.getRange(i + 2, 1, j - i + 1, cols.length).getValues().forEach(function (v, k) {
      var o = { fila_: i + 2 + k };
      cols.forEach(function (c, x) { o[c] = String(v[x]); });
      filas.push(o);
    });
    i = j;
  }
  return filas;
}

/* ---------- Actas ME-SIG-F-001 ---------- */

function clave_(id) { var o = {}; o[id] = true; return o; }

function acta_(p) {
  var r = buscarReunion_(p.id), a = leerPor_('actas', clave_(r.id))[0], partes = [];
  leerPor_('transcripciones', clave_(r.id)).forEach(function (t) { if (t.parte) partes[Number(t.parte) - 1] = t.texto; });
  var h = hoja_('actas'), ultima = h.getLastRow();
  bitacora_('Consulta de acta', r.actividad);
  return {
    acta: a ? { numero: a.numero, dependencia: a.dependencia, objetivo: a.objetivo, orden: a.orden, desarrollo: a.desarrollo,
      compromisos: json_(a.compromisos) || [], convocados: json_(a.convocados) || [] } : null,
    transcripcion: partes.join(''),
    // Propuestas para un acta nueva, tomadas de la última guardada.
    ultima: ultima > 1 ? { numero: String(h.getRange(ultima, 2, 1, 1).getValues()[0][0]), dependencia: String(h.getRange(ultima, 3, 1, 1).getValues()[0][0]) } : null,
    asistentes: leer_('registros').filter(function (x) { return x.idReunion === r.id; })
      .map(function (x) { return { nombre: x.nombre, cargo: x.cargo, dependencia: x.dependencia }; })
  };
}

function guardarActa_(p) {
  var a = {
    numero: libre_(p.numero, 'Acta No.', 40, false), dependencia: libre_(p.dependencia, 'Dependencia', 120, false),
    objetivo: libre_(p.objetivo, 'Objetivo', 5000, true), orden: libre_(p.orden, 'Orden del día', 10000, true),
    desarrollo: libre_(p.desarrollo, 'Desarrollo', MAX_CELDA, true),
    compromisos: filas_(p.compromisos, 'Compromisos', { tarea: 1500, responsable: 200, fecha: 100 }),
    convocados: filas_(p.convocados, 'Convocados', { nombre: 150, cargo: 150, observacion: 300 })
  };
  // Si no llega la transcripción, se conserva la guardada.
  var texto = p.transcripcion === undefined ? null : libre_(p.transcripcion, 'Transcripción', MAX_TRANSCRIPCION, true);
  return conCandado_(function () {
    var r = buscarReunion_(p.id), previa = leerPor_('actas', clave_(r.id))[0];
    a.idReunion = r.id; a.actualizada = fechaBogota_(Date.now());
    if (previa) escribir_('actas', previa.fila_, a); else agregar_('actas', a);
    if (texto !== null) {
      var filas = leerPor_('transcripciones', clave_(r.id)), n = Math.ceil(texto.length / MAX_CELDA);
      for (var i = 0; i < Math.max(n, filas.length); i++) {
        var o = { idReunion: r.id, parte: i < n ? i + 1 : '', texto: texto.slice(i * MAX_CELDA, (i + 1) * MAX_CELDA) };
        if (filas[i]) escribir_('transcripciones', filas[i].fila_, o); else agregar_('transcripciones', o);
      }
    }
    bitacora_('Acta guardada', r.actividad);
    return { actualizada: a.actualizada };
  });
}

/** Texto opcional; si admite párrafos conserva los saltos de línea. */
function libre_(v, nombre, max, parrafos) {
  if (typeof v !== 'string') throw aviso_('Revise: ' + nombre + '.');
  v = limpiar_(v.replace(/\r\n?/g, '\n').split('\n').join(parrafos ? '\n' : ' '));
  v = v.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (v.length > max) throw aviso_(nombre + ': máximo ' + max + ' caracteres.');
  return v;
}
function filas_(lista, nombre, campos) {
  if (!Array.isArray(lista) || lista.length > 500) throw aviso_('Revise: ' + nombre + '.');
  var t = JSON.stringify(lista.map(function (x) {
    var o = {};
    Object.keys(campos).forEach(function (c) { o[c] = libre_(x && x[c], nombre, campos[c], false); });
    return o;
  }));
  if (t.length > MAX_CELDA) throw aviso_(nombre + ': la lista es demasiado larga.');
  return t;
}

function consolidado_() {
  var reuniones = {};
  leer_('reuniones').forEach(function (r) { reuniones[r.id] = r; });
  var filas = [];
  leer_('registros').forEach(function (x) {
    var r = reuniones[x.idReunion];
    if (!r) return;
    var o = persona_(x);
    ['actividad', 'responsable', 'lugar', 'fecha', 'horaInicial', 'horaFinal', 'modalidad'].forEach(function (k) { o[k] = r[k]; });
    filas.push(o);
  });
  bitacora_('Descarga de consolidado', filas.length + ' registros');
  return filas;
}

function persona_(x) {
  var o = {};
  ['fechaRegistro', 'nombre', 'documento', 'vinculacion', 'entidad', 'dependencia', 'cargo', 'telefono', 'email']
    .forEach(function (k) { o[k] = x[k]; });
  return o;
}

/* ===================== Hoja de cálculo ===================== */

function hoja_(n) {
  var h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NOMBRES[n]);
  if (!h) throw new Error('Falta la hoja ' + NOMBRES[n]);
  return h;
}

function leer_(n) {
  var h = hoja_(n), cols = HOJAS[n], ultima = h.getLastRow();
  if (ultima < 2) return [];
  return h.getRange(2, 1, ultima - 1, cols.length).getValues().map(function (v, i) {
    var o = { fila_: i + 2 };
    cols.forEach(function (c, j) { o[c] = String(v[j]); });
    return o;
  });
}

/* El apóstrofo inicial obliga a Google Sheets a guardar texto: evita que "=FORMULA()"
   se ejecute y conserva ceros a la izquierda. No aparece al leer la celda. */
function celda_(v) { return "'" + (v === undefined || v === null ? '' : String(v)); }

function agregar_(n, o) {
  var h = hoja_(n), fila = h.getLastRow() + 1;
  if (fila > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), 200);
  h.getRange(fila, 1, 1, HOJAS[n].length).setValues([HOJAS[n].map(function (c) { return celda_(o[c]); })]);
}

function escribir_(n, fila, o) {
  hoja_(n).getRange(fila, 1, 1, HOJAS[n].length).setValues([HOJAS[n].map(function (c) { return celda_(o[c]); })]);
}

/** Borra filas de abajo hacia arriba, por tramos seguidos, para no mover las que faltan. */
function borrarFilas_(n, filas) {
  var h = hoja_(n), f = filas.map(function (x) { return x.fila_; }).sort(function (a, b) { return b - a; });
  // Google no permite quedarse sin filas debajo del título.
  if (f.length && h.getMaxRows() - f.length < 2) h.insertRowsAfter(h.getMaxRows(), 100);
  for (var i = 0; i < f.length; i++) {
    var fin = f[i];
    while (i + 1 < f.length && f[i + 1] === f[i] - 1) i++;
    h.deleteRows(f[i], fin - f[i] + 1);
  }
}

function actualizar_(r, cambios) {
  Object.keys(cambios).forEach(function (k) { r[k] = String(cambios[k]); });
  escribir_('reuniones', r.fila_, r);
}

function buscarReunion_(id) {
  if (typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)) {
    var r = leer_('reuniones').filter(function (x) { return x.id === id; })[0];
    if (r) return r;
  }
  throw aviso_('Este enlace no corresponde a ninguna reunión.', 'noexiste');
}

function bitacora_(evento, detalle) {
  agregar_('bitacora', { fecha: fechaBogota_(Date.now()), evento: evento, detalle: detalle });
}

/* ===================== Utilidades ===================== */

function texto_(v, nombre, min, max) {
  if (typeof v !== 'string') throw aviso_('Falta: ' + nombre + '.');
  if (v.length > max * 4) throw aviso_(nombre + ': texto demasiado largo.');
  v = limpiar_(v).replace(/\s+/g, ' ').trim();
  if (!v) throw aviso_('Falta: ' + nombre + '.');
  if (v.length < min) throw aviso_(nombre + ': revise el dato, está incompleto.');
  if (v.length > max) throw aviso_(nombre + ': máximo ' + max + ' caracteres.');
  return v;
}
/** Quita caracteres de control e invisibles. Conserva los saltos de línea. */
function limpiar_(v) {
  return v.normalize('NFC')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufffe\uffff\ud800-\udfff]/g, '');
}
function opcion_(v, nombre, lista) {
  if (typeof v !== 'string' || lista.indexOf(v) < 0) throw aviso_('Seleccione: ' + nombre + '.');
  return v;
}
function entero_(v, min, max) {
  if (typeof v !== 'number' || Math.floor(v) !== v || v < min || v > max) throw aviso_('Revise los minutos.');
  return v;
}
function conCandado_(f) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw aviso_('Hay muchas personas registrándose. Intente de nuevo.', 'ocupado');
  try { var r = f(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); }
}
function limitar_(clave, max, seg, mensaje) {
  var cache = CacheService.getScriptCache(), k = 'lim_' + clave + '_' + Math.floor(Date.now() / 1000 / seg);
  var n = Number(cache.get(k) || 0);
  if (n >= max) throw aviso_(mensaje, 'ocupado');
  cache.put(k, String(n + 1), seg);
}
function props_() { return PropertiesService.getScriptProperties(); }
function version_() { return props_().getProperty('VERSION') || '0'; }
function json_(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function hmac_(s) { return hex_(Utilities.computeHmacSha256Signature(s, props_().getProperty('PIMIENTA'))); }
function iguales_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function esClave_(c) { return typeof c === 'string' && /^[a-f0-9]{64}$/.test(c); }
/** 32 caracteres hexadecimales, 122 bits aleatorios. */
function aleatorio_() { return Utilities.getUuid().replace(/-/g, ''); }
function codigoNumerico_() {
  return ('00000' + parseInt(aleatorio_().slice(0, 11), 16) % 1000000).slice(-6);
}
function fechaBogota_(ms) { return new Date(ms - 5 * 3600000).toISOString().slice(0, 19).replace('T', ' '); }
function correo_(asunto, cuerpo) {
  MailApp.sendEmail(props_().getProperty('CORREO'), asunto, cuerpo, { name: 'Registro de asistencia' });
}

/* ===================== Funciones para el editor ===================== */

function configurar() {
  var libro = SpreadsheetApp.getActiveSpreadsheet(), ps = props_();
  Object.keys(HOJAS).forEach(function (n) {
    var h = libro.getSheetByName(NOMBRES[n]) || libro.insertSheet(NOMBRES[n]);
    h.getRange(1, 1, 1, HOJAS[n].length).setValues([HOJAS[n]]).setFontWeight('bold');
    h.setFrozenRows(1);
  });
  if (!ps.getProperty('PIMIENTA')) ps.setProperty('PIMIENTA', aleatorio_() + aleatorio_());
  if (!ps.getProperty('SAL')) ps.setProperty('SAL', aleatorio_());
  ps.setProperty('CORREO', Session.getEffectiveUser().getEmail());
  if (ps.getProperty('CLAVE')) console.log('Ya hay una contraseña. Para cambiarla ejecute restablecerAcceso.');
  else codigoActivacion_();
}

function restablecerAcceso() {
  var ps = props_();
  if (!ps.getProperty('PIMIENTA')) { configurar(); return; }
  ['CLAVE', 'DISPOSITIVOS'].forEach(function (k) { ps.deleteProperty(k); });
  desbloquear();
  ps.setProperty('SAL', aleatorio_());
  ps.setProperty('VERSION', aleatorio_()); // termina todas las sesiones abiertas
  bitacora_('Acceso restablecido', '');
  codigoActivacion_();
}

function desbloquear() {
  var ps = props_();
  Object.keys(ps.getProperties()).forEach(function (k) { if (k.indexOf('FALLOS') === 0) ps.deleteProperty(k); });
}

function codigoActivacion_() {
  var c = aleatorio_().slice(0, 20).toUpperCase();
  props_().setProperty('ACTIVACION', JSON.stringify({ h: hmac_('act:' + c), vence: Date.now() + ACTIVACION_MIN * 60000 }));
  console.log('CÓDIGO DE ACTIVACIÓN (vence en ' + ACTIVACION_MIN + ' minutos): ' + c.match(/.{4}/g).join('-'));
}
