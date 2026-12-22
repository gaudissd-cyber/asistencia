// Imita los servicios de Google que usa apps-script/Codigo.gs para probar sin tocar datos reales.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function crear() {
  const estado = { props: {}, cache: new Map(), hojas: {}, correos: [], logs: [], errores: [], formulas: 0, desfase: 0 };
  const ahora = () => Date.now() + estado.desfase;
  const firmados = b => Array.from(b, x => (x > 127 ? x - 256 : x));

  // Reproduce la conversión de Google Sheets: "=" es fórmula, los números pierden ceros.
  const convertir = v => {
    if (typeof v !== 'string') return v;
    if (v[0] === "'") return v.slice(1);
    if (/^[=+]/.test(v)) { estado.formulas++; return '#EJECUTADA!'; }
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  };
  const hoja = nombre => {
    const f = [], h = { max: 1000, filas: f };
    return Object.assign(h, {
      getLastRow: () => f.length, getMaxRows: () => h.max,
      insertRowsAfter: (_, n) => { h.max += n; }, setFrozenRows() {},
      getRange(fila, col, nf, nc) {
        if (fila + nf - 1 > h.max) throw new Error('Las coordenadas del rango están fuera de la hoja');
        const r = {
          getValues: () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => (f[fila - 1 + i] || [])[col - 1 + j] ?? '')),
          setValues(v) {
            if (v.length !== nf || v[0].length !== nc) throw new Error('Tamaño de rango incorrecto');
            v.forEach((x, i) => { x.forEach(c => { if (String(c).length > 50000) throw new Error('Celda > 50000'); }); f[fila - 1 + i] = x.map(convertir); });
            return r;
          },
          setFontWeight: () => r
        };
        return r;
      }
    });
  };
  const libro = { getSheetByName: n => estado.hojas[n] || null, insertSheet: n => (estado.hojas[n] = hoja(n)) };
  class Fecha extends Date { constructor(...a) { a.length ? super(...a) : super(ahora()); } static now() { return ahora(); } }

  const ctx = {
    Date: Fecha,
    console: { log: m => estado.logs.push(String(m)), error: m => estado.errores.push(String(m)) },
    SpreadsheetApp: { getActiveSpreadsheet: () => libro, flush() {} },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in estado.props ? estado.props[k] : null),
      setProperty: (k, v) => { estado.props[k] = String(v); }, deleteProperty: k => { delete estado.props[k]; },
      getProperties: () => ({ ...estado.props }) }) },
    CacheService: { getScriptCache: () => ({
      get(k) { const o = estado.cache.get(k); return o && o.vence > ahora() ? o.v : null; },
      put(k, v, s) { if (k.length > 250) throw new Error('Clave larga'); estado.cache.set(k, { v, vence: ahora() + s * 1000 }); },
      remove: k => { estado.cache.delete(k); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (s, k) => firmados(crypto.createHmac('sha256', k).update(s, 'utf8').digest()),
      base64Decode: s => firmados(Buffer.from(s, 'base64'))
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'administrador@ejemplo.gov.co' }) },
    MailApp: { sendEmail: (para, asunto, cuerpo) => estado.correos.push({ para, asunto, cuerpo }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ t, setMimeType() { return this; } }) }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Codigo.gs'), 'utf8'), ctx);
  const crudo = cuerpo => JSON.parse(ctx.doPost({ postData: { contents: cuerpo } }).t);
  return {
    estado, ctx, crudo,
    llamar: (accion, d = {}) => crudo(JSON.stringify({ ...d, accion })),
    avanzar: min => { estado.desfase += min * 60000; }, ahora,
    codigoActivacion: () => estado.logs.filter(l => l.includes('ACTIVACIÓN')).pop().split('): ')[1],
    codigoCorreo: () => estado.correos.filter(c => c.asunto.startsWith('Código')).pop().asunto.slice(-6)
  };
}
module.exports = { crear };
