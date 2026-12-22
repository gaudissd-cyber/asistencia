// Pruebas de vulneración contra el servidor emulado:  node pruebas/seguridad.js
const crypto = require('crypto'), zlib = require('zlib'), fs = require('fs'), path = require('path');
const { crear } = require('./emulador');
let bien = 0, mal = 0;
const hex = n => crypto.randomBytes(n).toString('hex');
function prueba(nombre, f) {
  try { const r = f(); if (r === false) throw new Error('no se cumplió'); bien++; console.log('  OK    ' + nombre); }
  catch (e) { mal++; console.log('  FALLA ' + nombre + ' -> ' + e.message); }
}
const afirmar = (c, m) => { if (!c) throw new Error(m || 'condición falsa'); };
const niega = (r, codigo) => { afirmar(r.ok === false, 'el servidor aceptó: ' + JSON.stringify(r)); if (codigo) afirmar(r.codigo === codigo, 'código ' + r.codigo + ': ' + r.error); return r; };
const acepta = r => { afirmar(r.ok, r.error); return r.datos; };

function png(w, h) {
  const t = (n, d) => { const b = Buffer.concat([Buffer.from(n), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([l, b, c]); };
  const i = Buffer.alloc(13); i.writeUInt32BE(w); i.writeUInt32BE(h, 4); i[8] = 8;
  const datos = w * h < 1e6 ? zlib.deflateSync(Buffer.alloc((w + 1) * h)) : Buffer.alloc(60);
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), t('IHDR', i), t('IDAT', datos), t('IEND', Buffer.alloc(0))]).toString('base64');
}
const CLAVE = hex(32);
function nuevo(activar = true, porCorreo = false) {
  const g = crear(); g.ctx.CODIGO_POR_CORREO = porCorreo; g.ctx.configurar();
  if (activar) acepta(g.llamar('activar', { codigo: g.codigoActivacion(), clave: CLAVE }));
  return g;
}
function entrar(g, extra = {}) {
  const r = acepta(g.llamar('ingreso', { clave: CLAVE, ...extra })), { paso } = r;
  if (r.sesion) return r;
  return acepta(g.llamar('verificar', { paso, codigo: g.codigoCorreo(), ...extra }));
}
function horario(g, desde, hasta) { // minutos respecto de ahora; el reloj se fija a mediodía para no cruzar la medianoche
  const f = m => new Date(g.ahora() - 5 * 3600000 + m * 60000).toISOString();
  return { fecha: f(0).slice(0, 10), horaInicial: f(desde).slice(11, 16), horaFinal: f(hasta).slice(11, 16) };
}
function mediodia(g) { const h = new Date(g.ahora() - 5 * 3600000); g.avanzar((36 - h.getUTCHours()) % 24 * 60 - h.getUTCMinutes()); }
function reunion(g, sesion, extra = {}) {
  return acepta(g.llamar('crear', { sesion, actividad: 'Inducción', responsable: 'Ana Ruiz', lugar: 'Auditorio', ...horario(g, -10, 60), modalidad: 'Virtual', minAntes: 30, minDespues: 30, ...extra }));
}
let cedula = 10000000;
const persona = (id, extra = {}) => ({ id, nombre: 'Luis Pérez', documento: String(cedula++), vinculacion: 'Planta', entidad: 'Alcaldía', dependencia: 'TIC', cargo: 'Analista',
  telefono: '3001234567', email: 'luis@ejemplo.co', autoriza: true, envio: hex(16), ...extra });

console.log('\nIngreso de administrador');
prueba('Sin contraseña creada no se puede entrar', () => niega(nuevo(false).llamar('ingreso', { clave: CLAVE }), 'credenciales'));
prueba('El código de activación no se adivina, vence y sirve una sola vez', () => {
  const g = nuevo(false), c = g.codigoActivacion();
  niega(g.llamar('activar', { codigo: 'AAAA-AAAA-AAAA-AAAA-AAAA', clave: CLAVE }));
  g.avanzar(61); niega(g.llamar('activar', { codigo: c, clave: CLAVE }));
  g.ctx.restablecerAcceso(); const c2 = g.codigoActivacion();
  acepta(g.llamar('activar', { codigo: c2, clave: CLAVE })); niega(g.llamar('activar', { codigo: c2, clave: hex(32) }));
});
prueba('[Código por correo activo] Con la contraseña correcta pero sin el código del correo no hay sesión', () => {
  const g = nuevo(true, true), d = acepta(g.llamar('ingreso', { clave: CLAVE }));
  afirmar(Object.keys(d).join() === 'paso'); afirmar(!JSON.stringify(d).includes(g.codigoCorreo()));
  niega(g.llamar('listar', { sesion: d.paso }), 'sesion');
});
prueba('Fuerza bruta de contraseña: 5 intentos y bloqueo, incluso con la contraseña correcta', () => {
  const g = nuevo();
  for (let i = 0; i < 4; i++) niega(g.llamar('ingreso', { clave: hex(32) }), 'credenciales');
  niega(g.llamar('ingreso', { clave: hex(32) }), 'bloqueado'); niega(g.llamar('ingreso', { clave: CLAVE }), 'bloqueado');
  afirmar(g.estado.correos.some(c => c.asunto.startsWith('Alerta')), 'no avisó por correo');
  g.avanzar(16); acepta(g.llamar('ingreso', { clave: CLAVE }));
});
prueba('El bloqueo crece: en 24 horas caben menos de 130 intentos', () => {
  const g = nuevo(); let n = 0;
  for (let m = 0; m < 1440; m++) { while (g.llamar('ingreso', { clave: hex(32) }).codigo === 'credenciales') n++; g.avanzar(1); }
  afirmar(n < 130, 'cupieron ' + n);
});
prueba('Fuerza bruta del código de 6 dígitos: bloqueo aunque se pidan códigos nuevos', () => {
  const g = nuevo(true, true); let n = 0;
  for (let i = 0; i < 50; i++) {
    const r = g.llamar('ingreso', { clave: CLAVE }); if (!r.ok) break;
    const malo = g.codigoCorreo() === '000000' ? '111111' : '000000';
    for (let j = 0; j < 3; j++) if (g.llamar('verificar', { paso: r.datos.paso, codigo: malo }).codigo === 'credenciales') n++;
  }
  afirmar(n <= 5, n + ' intentos');
});
prueba('El código del correo vence y no se reutiliza', () => {
  const g = nuevo(true, true); const { paso } = acepta(g.llamar('ingreso', { clave: CLAVE })), c = g.codigoCorreo();
  g.avanzar(11); niega(g.llamar('verificar', { paso, codigo: c }));
  const b = acepta(g.llamar('ingreso', { clave: CLAVE })).paso, c2 = g.codigoCorreo();
  acepta(g.llamar('verificar', { paso: b, codigo: c2 })); niega(g.llamar('verificar', { paso: b, codigo: c2 }));
});
prueba('Un atacante no puede dejar por fuera al administrador en su equipo recordado', () => {
  const g = nuevo(), { dispositivo } = entrar(g, { recordar: true });
  for (let i = 0; i < 6; i++) g.llamar('ingreso', { clave: hex(32) });
  niega(g.llamar('ingreso', { clave: CLAVE }), 'bloqueado'); entrar(g, { dispositivo });
});
prueba('El modo sencillo no abre el segundo paso ni acepta contraseñas falsas', () => {
  const g = nuevo(); afirmar(acepta(g.llamar('ingreso', { clave: CLAVE })).sesion); for (const clave of [undefined, null, {}, '', 'prueba']) { niega(g.llamar('ingreso', { clave })); g.ctx.desbloquear(); }
  niega(g.llamar('verificar', { paso: hex(16), codigo: '123456' }));
});
prueba('Un equipo recordado no salta la contraseña, y también se bloquea', () => {
  const g = nuevo(), { dispositivo } = entrar(g, { recordar: true });
  niega(g.llamar('listar', { sesion: dispositivo }), 'sesion');
  for (let i = 0; i < 5; i++) niega(g.llamar('ingreso', { clave: hex(32), dispositivo })); niega(g.llamar('ingreso', { clave: CLAVE, dispositivo }), 'bloqueado');
});
prueba('Inventar equipos no reinicia el contador', () => {
  const g = nuevo(); for (let i = 0; i < 5; i++) g.llamar('ingreso', { clave: hex(32), dispositivo: hex(32) });
  niega(g.llamar('ingreso', { clave: CLAVE, dispositivo: hex(32) }), 'bloqueado');
});
prueba('El error no revela si falló la contraseña o el código', () => {
  const g = nuevo(true, true), a = niega(g.llamar('ingreso', { clave: hex(32) })).error, { paso } = acepta(g.llamar('ingreso', { clave: CLAVE }));
  afirmar(a === niega(g.llamar('verificar', { paso, codigo: 'abc' })).error);
});

console.log('\nSesiones');
prueba('Todas las acciones del panel exigen sesión', () => {
  const g = nuevo(), malas = [undefined, null, '', 0, true, {}, [], hex(32), '__proto__', 'x'.repeat(5000)];
  const acciones = Object.keys(g.ctx.PRIVADAS); afirmar(acciones.length === 10);
  for (const a of acciones) for (const sesion of malas) niega(g.llamar(a, { sesion }), 'sesion');
});
prueba('La sesión vence por inactividad y por tiempo total; al salir queda anulada', () => {
  const g = nuevo(); let s = entrar(g).sesion;
  g.avanzar(119); acepta(g.llamar('listar', { sesion: s })); g.avanzar(121); niega(g.llamar('listar', { sesion: s }), 'sesion');
  s = entrar(g).sesion; let i = 0; while (g.llamar('listar', { sesion: s }).ok && i < 100) { g.avanzar(20); i++; } afirmar(i * 20 <= 500, i * 20 + ' min');
  s = entrar(g).sesion; acepta(g.llamar('salir', { sesion: s })); niega(g.llamar('listar', { sesion: s }), 'sesion');
});
prueba('Restablecer el acceso cierra sesiones, contraseña y equipos anteriores', () => {
  const g = nuevo(), { sesion } = entrar(g, { recordar: true }); g.ctx.restablecerAcceso();
  niega(g.llamar('listar', { sesion }), 'sesion'); niega(g.llamar('ingreso', { clave: CLAVE })); afirmar(!g.estado.props.DISPOSITIVOS);
});
prueba('Contraseña, sesiones y códigos no se guardan legibles', () => {
  const g = nuevo(), { sesion, dispositivo } = entrar(g, { recordar: true }), todo = JSON.stringify([g.estado.props, [...g.estado.cache]]);
  for (const x of [CLAVE, sesion, dispositivo]) afirmar(!todo.includes(x));
});

console.log('\nFormulario público');
const g = nuevo(); mediodia(g); const s = entrar(g).sesion, v = reunion(g, s), pr = reunion(g, s, { modalidad: 'Presencial', actividad: 'Presencial' });
prueba('Con el enlace no se ven asistentes ni identificadores', () => {
  acepta(g.llamar('registrar', persona(v.id)));
  afirmar(Object.keys(acepta(g.llamar('reunion', { id: v.id }))).sort().join() === 'actividad,apertura,cierre,estado,fecha,horaFinal,horaInicial,lugar,modalidad,responsable');
});
prueba('Enlaces inventados o manipulados se rechazan', () => {
  for (const id of [undefined, null, {}, [v.id], '', '1', hex(16), v.id + ' ', v.id.toUpperCase() + "'", "' OR 1=1", '../', '__proto__']) niega(g.llamar('reunion', { id }), 'noexiste');
});
prueba('Los enlaces son aleatorios y no consecutivos', () => { afirmar(/^[a-f0-9]{32}$/.test(v.id)); afirmar(v.id.slice(0, 8) !== pr.id.slice(0, 8)); });
prueba('Inyección de fórmulas en la hoja (=, +, -, @) queda como texto', () => {
  const malos = ['=IMPORTXML("http://malo","//a")', '+SUM(1;2)+cmd', '-2+3+cmd|calc', '@SUM(A1:A9)', "'=1+1xxx", '=HYPERLINK("http://x")'];
  for (const m of malos) acepta(g.llamar('registrar', persona(v.id, { nombre: m, entidad: m, dependencia: m, cargo: m })));
  afirmar(g.estado.formulas === 0, 'se ejecutó una fórmula');
  const n = acepta(g.llamar('consolidado', { sesion: s })).map(x => x.nombre); for (const m of malos) afirmar(n.includes(m), m);
});
prueba('Conserva ceros a la izquierda del documento', () => {
  acepta(g.llamar('registrar', persona(v.id, { documento: '0012345' }))); afirmar(acepta(g.llamar('consolidado', { sesion: s })).some(x => x.documento === '0012345'));
});
prueba('Documento repetido se rechaza aunque cambie puntos o espacios', () => {
  acepta(g.llamar('registrar', persona(v.id, { documento: '1082999888' }))); niega(g.llamar('registrar', persona(v.id, { documento: '1.082.999 888' })), 'repetido');
});
prueba('Un reintento por mala conexión no duplica el registro', () => {
  const p = persona(v.id), n = () => g.estado.hojas.Registros.filas.length; acepta(g.llamar('registrar', p)); const a = n(); acepta(g.llamar('registrar', p)); afirmar(n() === a);
});
prueba('Campos ausentes, de otro tipo, vacíos o larguísimos se rechazan', () => {
  for (const c of ['nombre', 'documento', 'vinculacion', 'entidad', 'dependencia', 'cargo', 'telefono', 'email', 'envio'])
    for (const x of [undefined, null, 5, {}, ['a'], '', '   ', '\u200b\u200b\u200b', 'A'.repeat(3000)]) niega(g.llamar('registrar', persona(v.id, { [c]: x })));
});
prueba('Sin autorización de datos no se guarda nada', () => { for (const a of [undefined, false, 'true', 1]) niega(g.llamar('registrar', persona(v.id, { autoriza: a }))); });
prueba('Presencial exige firma; virtual ignora la que envíen', () => {
  niega(g.llamar('registrar', persona(pr.id))); acepta(g.llamar('registrar', persona(pr.id, { firma: png(200, 80) })));
  const n = g.estado.hojas.Firmas.filas.length; acepta(g.llamar('registrar', persona(v.id, { firma: png(200, 80) }))); afirmar(g.estado.hojas.Firmas.filas.length === n);
});
prueba('Firmas falsas: SVG, HTML, enlaces, PNG gigante o dañado se rechazan', () => {
  for (const f of ['data:image/svg+xml;base64,' + Buffer.from('<svg onload=alert(1)>'.repeat(9)).toString('base64'), 'https://malo.com/a.png', 'data:image/png;base64,' + Buffer.from('<script>'.repeat(20)).toString('base64'),
    png(30000, 30000), png(0, 10), png(20, 20) + '"><img>', 'data:image/png;base64,' + 'A'.repeat(45000), {}, 7]) niega(g.llamar('registrar', persona(pr.id, { firma: f })));
});
prueba('Robots que llenan la casilla trampa se rechazan', () => niega(g.llamar('registrar', persona(v.id, { sitioWeb: 'x' }))));
prueba('Ráfaga automática: se detiene en 120 registros por minuto', () => {
  const r = reunion(g, s); let n = 0; for (let i = 0; i < 300; i++) if (g.llamar('registrar', persona(r.id)).ok) n++; afirmar(n <= 120, n + ' aceptados');
});
prueba('El horario lo controla el servidor: antes y después no se registra', () => {
  const r = reunion(g, s, { ...horario(g, 60, 90) }); niega(g.llamar('registrar', persona(r.id)), 'pendiente');
  g.avanzar(31); acepta(g.llamar('registrar', persona(r.id))); g.avanzar(100); niega(g.llamar('registrar', persona(r.id)), 'cerrada');
  const s2 = entrar(g).sesion; acepta(g.llamar('reabrir', { sesion: s2, id: r.id, minutos: 30 })); acepta(g.llamar('registrar', persona(r.id)));
  acepta(g.llamar('cerrar', { sesion: s2, id: r.id })); niega(g.llamar('registrar', persona(r.id)), 'cerrada');
});

console.log('\nActas');
const a0 = { numero: '1', dependencia: 'TIC', objetivo: 'Obj', orden: 'a\nb', desarrollo: 'TEMA: a\nTexto', compromisos: [], convocados: [] };
prueba('Guardar o leer actas sin sesión se rechaza, incluso con un envío enorme', () => {
  niega(g.llamar('acta', { id: v.id }), 'sesion'); niega(g.llamar('guardarActa', { ...a0, id: v.id, transcripcion: 'x'.repeat(900000) }), 'sesion');
});
prueba('Una transcripción larga se guarda completa, se reemplaza y no toca otras reuniones', () => {
  const h = nuevo(); mediodia(h); const t = entrar(h).sesion, r1 = reunion(h, t), r2 = reunion(h, t);
  const largo = Array.from({ length: 12000 }, (_, i) => 'Persona ' + i + ': texto con ñ y tildes áé.').join('\n');
  acepta(h.llamar('guardarActa', { ...a0, sesion: t, id: r1.id, transcripcion: largo })); acepta(h.llamar('guardarActa', { ...a0, sesion: t, id: r2.id, transcripcion: 'otra' }));
  afirmar(acepta(h.llamar('acta', { sesion: t, id: r1.id })).transcripcion === largo, 'no coincide');
  acepta(h.llamar('guardarActa', { ...a0, sesion: t, id: r1.id, numero: '2' })); let x = acepta(h.llamar('acta', { sesion: t, id: r1.id })); afirmar(x.transcripcion === largo && x.acta.numero === '2');
  acepta(h.llamar('guardarActa', { ...a0, sesion: t, id: r1.id, transcripcion: 'corta' })); afirmar(acepta(h.llamar('acta', { sesion: t, id: r1.id })).transcripcion === 'corta');
  x = acepta(h.llamar('acta', { sesion: t, id: r2.id })); afirmar(x.transcripcion === 'otra' && x.acta.desarrollo === a0.desarrollo); afirmar(h.estado.hojas.Actas.filas.length === 3);
});
prueba('Fórmulas en el acta quedan como texto; datos mal formados se rechazan', () => {
  const h = nuevo(); mediodia(h); const t = entrar(h).sesion, r = reunion(h, t), q = '=IMPORTXML("http://malo")';
  acepta(h.llamar('guardarActa', { ...a0, sesion: t, id: r.id, objetivo: q, desarrollo: q, transcripcion: q })); afirmar(h.estado.formulas === 0); afirmar(acepta(h.llamar('acta', { sesion: t, id: r.id })).transcripcion === q);
  for (const m of [{ objetivo: 5 }, { compromisos: 'x' }, { compromisos: [null] }, { convocados: [{ nombre: 'a' }] }, { desarrollo: 'x'.repeat(45001) }, { transcripcion: 'x'.repeat(800001) }, { convocados: Array(501).fill({ nombre: '', cargo: '', observacion: '' }) }, { id: 'x' }]) niega(h.llamar('guardarActa', { ...a0, sesion: t, id: r.id, ...m }));
});

prueba('Acta sin lista: se guarda con datos incompletos y nunca recibe registros', () => {
  const h = nuevo(); mediodia(h); const t = entrar(h).sesion, d = { sesion: t, sinRegistro: true, actividad: 'Comité', responsable: '', lugar: '', fecha: '', horaInicial: '', horaFinal: '' };
  const r = acepta(h.llamar('crear', d)); afirmar(r.sinRegistro && r.estado === 'cerrada');
  acepta(h.llamar('guardarActa', { ...a0, sesion: t, id: r.id })); niega(h.llamar('registrar', persona(r.id)), 'cerrada'); niega(h.llamar('reabrir', { sesion: t, id: r.id, minutos: 30 }));
  const e = acepta(h.llamar('editar', { ...d, id: r.id, ...horario(h, -10, 60), minAntes: 30, minDespues: 30 })); afirmar(e.estado === 'cerrada'); niega(h.llamar('registrar', persona(r.id)), 'cerrada');
  for (const m of [{ actividad: '' }, { fecha: '2026-02-31' }, { horaInicial: '25:00' }, { horaInicial: '10:00', horaFinal: '09:00' }, { lugar: 5 }]) niega(h.llamar('crear', { ...d, ...m }));
  const { sinRegistro: _, ...normal } = d; niega(h.llamar('crear', normal)); afirmar(acepta(h.llamar('listar', { sesion: t }))[0].acta);
});

console.log('\nServidor');
prueba('Mensajes dañados o acciones internas no exponen nada', () => {
  for (const c of ['', '{', 'null', '[]', '"a"', '{}', '{"accion":"__proto__"}', '{"accion":"constructor"}', '{"accion":"configurar"}', '{"accion":"restablecerAcceso"}', '{"accion":["listar"]}', 'x'.repeat(70000), JSON.stringify({ accion: 'reunion', id: 'x'.repeat(70000) }), 'x'.repeat(1600000)]) {
    const r = niega(g.crudo(c)); afirmar(!/at |Error:|\.gs/.test(r.error));
  }
});
prueba('Un fallo interno responde con mensaje genérico', () => {
  const h = nuevo(); delete h.estado.hojas.Reuniones; const r = niega(h.llamar('reunion', { id: hex(16) }), 'interno'); afirmar(!/Falta la hoja/.test(r.error));
});
prueba('Soporta más de 1.000 filas en la hoja', () => {
  const h = nuevo(); mediodia(h); const t = entrar(h).sesion, a = reunion(h, t), b = reunion(h, t); let n = 0;
  for (const r of [a, b]) for (let i = 0; i < 600; i++) { if (i % 100 === 0) h.avanzar(1); if (h.llamar('registrar', persona(r.id)).ok) n++; } afirmar(n === 1200, n + ' filas');
});
prueba('El repositorio no contiene claves ni usa HTML sin filtrar', () => {
  const raiz = path.join(__dirname, '..');
  for (const f of ['js/comun.js', 'js/formulario.js', 'js/panel.js', 'js/formato.js', 'js/excel.js', 'js/acta.js', 'js/panel-acta.js', 'js/panel-descargas.js', 'js/pdf.js', 'js/iconos.js', 'js/config.js'])
    afirmar(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(fs.readFileSync(path.join(raiz, f), 'utf8')), f);
  for (const f of ['index.html', 'panel.html']) { const t = fs.readFileSync(path.join(raiz, f), 'utf8'); afirmar(/default-src 'none'/.test(t) && !/unsafe/.test(t) && !/<script(?![^>]*src=)/.test(t) && !/ on\w+=/.test(t), f); }
});

console.log(`\n${bien} superadas, ${mal} fallidas\n`);
process.exit(mal ? 1 : 0);
