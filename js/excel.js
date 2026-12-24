'use strict';
/* Crea archivos .xlsx. Todo dato de una persona se escribe como texto: nunca como fórmula.
   hoja: { nombre, cols: [ancho], filas: [{ alto, celdas: [{ c, hasta, v, e }] }], imagenes: [{ c, f, dx, dy, w, h, datos }], horizontal, fijar, filtro, titulos: [1, n], pie }
   estilo e: { b, tam, fondo, color, al, borde, formato } */
async function crearLibro(hojas) {
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const L = i => String.fromCharCode(65 + i), xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const D = 'http://schemas.openxmlformats.org/drawingml/2006', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const unicos = inicio => { const l = [...inicio]; return { l, id: x => { let i = l.indexOf(x); if (i < 0) i = l.push(x) - 1; return i; } }; };
  const letras = unicos(['<font><sz val="11"/><name val="Calibri"/></font>']), rellenos = unicos(['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']);
  const bordes = unicos(['<border><left/><right/><top/><bottom/><diagonal/></border>']), formatos = unicos([]), xfs = unicos(['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']);
  const lado = n => `<${n} style="thin"><color rgb="FF000000"/></${n}>`;
  function estilo(e = {}) {
    const f = letras.id(`<font>${e.b ? '<b/>' : ''}<sz val="${e.tam || 11}"/>${e.color ? `<color rgb="FF${e.color}"/>` : ''}<name val="Calibri"/></font>`);
    const r = e.fondo ? rellenos.id(`<fill><patternFill patternType="solid"><fgColor rgb="FF${e.fondo}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const b = e.borde ? bordes.id(`<border>${['left', 'right', 'top', 'bottom'].map(lado).join('')}<diagonal/></border>`) : 0;
    const n = e.formato ? 164 + formatos.id(e.formato) : e.general ? 0 : 49;
    return xfs.id(`<xf numFmtId="${n}" fontId="${f}" fillId="${r}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${e.al || 'left'}" vertical="${e.arriba ? 'top' : 'center'}"${e.borde && e.al !== 'center' ? ' indent="1"' : ''}${e.ajuste === false ? '' : ' wrapText="1"'}/></xf>`);
  }
  const zip = new JSZip(), o = { createFolders: false }, tipos = [], nombres = [];
  let nImg = 0;
  hojas.forEach((h, k) => {
    const n = k + 1, uniones = [], filas = h.filas.map((f, i) => {
      const c = [];
      for (const x of f.celdas) {
        const s = estilo(x.e), ref = L(x.c) + (i + 1), hasta = x.hasta ?? x.c, abajo = i + 1 + (x.filas || 1) - 1;
        c.push([x.c, x.v === undefined || x.v === '' ? `<c r="${ref}" s="${s}"/>` : typeof x.v === 'number' ? `<c r="${ref}" s="${s}"><v>${x.v}</v></c>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(x.v)}</t></is></c>`]);
        for (let j = x.c + 1; j <= hasta; j++) c.push([j, `<c r="${L(j)}${i + 1}" s="${s}"/>`]);
        if (!x.suelta && (hasta > x.c || abajo > i + 1)) uniones.push(`${ref}:${L(hasta)}${abajo}`);
      }
      return `<row r="${i + 1}"${f.alto ? ` ht="${f.alto}" customHeight="1"` : ''}>${c.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('')}</row>`;
    });
    const fin = L(h.cols.length - 1) + h.filas.length, q = `'${h.nombre}'`;
    if (h.filtro) nombres.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${k}" hidden="1">${q}!$A$1:$${L(h.cols.length - 1)}$${h.filas.length}</definedName>`);
    if (h.titulos) nombres.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${k}">${q}!$${h.titulos[0]}:$${h.titulos[1]}</definedName>`);
    const img = h.imagenes || [];
    zip.file(`xl/worksheets/sheet${n}.xml`, `${xml}<worksheet xmlns="${M}" xmlns:r="${R}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${fin}"/><sheetViews><sheetView${k ? '' : ' tabSelected="1"'}${h.filtro ? '' : ' showGridLines="0"'} workbookViewId="0">${
      h.fijar ? `<pane ySplit="${h.fijar}" topLeftCell="A${h.fijar + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${
      h.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${filas.join('')}</sheetData>${h.filtro ? `<autoFilter ref="A1:${fin}"/>` : ''}${
      uniones.length ? `<mergeCells count="${uniones.length}">${uniones.map(u => `<mergeCell ref="${u}"/>`).join('')}</mergeCells>` : ''}<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.4" bottom="0.8" header="0.3" footer="0.3"/><pageSetup orientation="${
      h.horizontal ? 'landscape' : 'portrait'}" fitToHeight="${h.unaHoja ? 1 : 0}"/>${h.pie ? `<headerFooter><oddFooter>${esc('&C&9Página &P de &N\n' + h.pie)}</oddFooter></headerFooter>` : ''}<ignoredErrors><ignoredError sqref="A1:${fin}" numberStoredAsText="1"/></ignoredErrors>${
      img.length ? '<drawing r:id="rId1"/>' : ''}</worksheet>`, o);
    tipos.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${CT}worksheet+xml"/>`);
    if (!img.length) return;
    const E = 12700, rels = [];
    const anclas = img.map((i, j) => {
      zip.file(`xl/media/imagen${++nImg}.png`, i.datos, o);
      rels.push(`<Relationship Id="rId${j + 1}" Type="${R}/image" Target="../media/imagen${nImg}.png"/>`);
      return `<xdr:oneCellAnchor><xdr:from><xdr:col>${i.c}</xdr:col><xdr:colOff>${Math.round(i.dx * E)}</xdr:colOff><xdr:row>${i.f}</xdr:row><xdr:rowOff>${Math.round(i.dy * E)}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round(i.w * E)}" cy="${Math.round(i.h * E)}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${j + 2}" name="Imagen ${j + 1}"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${j + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
    });
    zip.file(`xl/drawings/drawing${n}.xml`, `${xml}<xdr:wsDr xmlns:xdr="${D}/spreadsheetDrawing" xmlns:a="${D}/main" xmlns:r="${R}">${anclas.join('')}</xdr:wsDr>`, o);
    zip.file(`xl/drawings/_rels/drawing${n}.xml.rels`, `${xml}<Relationships xmlns="${P}/relationships">${rels.join('')}</Relationships>`, o);
    zip.file(`xl/worksheets/_rels/sheet${n}.xml.rels`, `${xml}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`, o);
    tipos.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
  });
  const grupo = (t, l) => `<${t} count="${l.length}">${l.join('')}</${t}>`;
  zip.file('xl/styles.xml', `${xml}<styleSheet xmlns="${M}">${formatos.l.length ? grupo('numFmts', formatos.l.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`)) : ''}${grupo('fonts', letras.l)}${grupo('fills', rellenos.l)}${grupo('borders', bordes.l)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${grupo('cellXfs', xfs.l)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`, o);
  zip.file('[Content_Types].xml', `${xml}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/>${tipos.join('')}</Types>`, o);
  zip.file('_rels/.rels', `${xml}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`, o);
  zip.file('xl/workbook.xml', `${xml}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${hojas.map((h, i) => `<sheet name="${esc(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${nombres.length ? `<definedNames>${nombres.join('')}</definedNames>` : ''}</workbook>`, o);
  zip.file('xl/_rels/workbook.xml.rels', `${xml}<Relationships xmlns="${P}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`, o);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: CT + 'sheet' });
}

/* ---------- Consolidado ---------- */
function generarExcel(filas) {
  const dia = f => Date.parse(f + 'T00:00:00Z') / 86400000 + 25569;
  const hora = h => { const [a, b, c = 0] = h.split(':').map(Number); return (a * 3600 + b * 60 + c) / 86400; };
  const F = 'dd/mm/yyyy', H = 'h:mm\\ AM/PM', simple = { ajuste: false };
  const cols = [
    ['No.', 6, (x, i) => i + 1, { general: true }], ['Actividad', 42, x => x.actividad], ['Modalidad', 12, x => x.modalidad],
    ['Fecha', 12, x => dia(x.fecha), { formato: F }], ['Hora inicial', 13, x => hora(x.horaInicial), { formato: H }], ['Hora final', 13, x => hora(x.horaFinal), { formato: H }],
    ['Lugar', 28, x => x.lugar], ['Responsable', 28, x => x.responsable], ['Nombre y apellidos', 34, x => x.nombre], ['No. de documento', 19, x => x.documento],
    ['Tipo de vinculación', 20, x => x.vinculacion], ['Entidad', 28, x => x.entidad], ['Dependencia', 34, x => x.dependencia], ['Cargo', 28, x => x.cargo],
    ['Teléfono / celular', 19, x => x.telefono], ['E-mail', 34, x => x.email], ['Registrado', 22, x => dia(x.fechaRegistro.slice(0, 10)) + hora(x.fechaRegistro.slice(11)), { formato: F + '\\ ' + H }]
  ];
  return crearLibro([{ nombre: 'Consolidado', cols: cols.map(c => c[1]), horizontal: true, fijar: 1, filtro: true, titulos: [1, 1], filas: [
    { alto: 24, celdas: cols.map((c, i) => ({ c: i, v: c[0], e: { b: true, fondo: '00578E', color: 'FFFFFF', ajuste: false } })) },
    ...filas.map((x, i) => ({ celdas: cols.map((c, j) => ({ c: j, v: c[2](x, i), e: { ...simple, ...c[3] } })) }))
  ] }]);
}

/* ---------- Acta y asistencia en un libro ---------- */
async function generarExcelConjunto(r, a, asistentes) {
  const logo = await bajarBytes('img/logo.png'), PIE = 'Este Formato no puede ser alterado o modificado sin previa autorización de la Oficina de Sistemas Integrados de Gestión.';
  const png = d => { const v = new DataView(d.buffer, d.byteOffset); return [v.getUint32(16), v.getUint32(20)]; };
  const ajustar = (d, w, h) => { const [a1, b1] = png(d), e = Math.min(w / a1, h / b1); return { w: a1 * e, h: b1 * e }; };
  const pts = w => w * 5.250 + 3.750; // ancho de columna de Excel a puntos
  const hoja = (nombre, cols, AZUL) => {
    const filas = [], W = (c, h) => cols.slice(c, h + 1).reduce((s, x) => s + x, 0);
    const lineas = (t, w, tam) => String(t).split('\n').reduce((s, l) => s + Math.max(1, Math.ceil(l.length * tam / 11 / (w * 1.02 - 1))), 0);
    const rot = (c, hasta, v, al) => ({ c, hasta, v, e: { b: true, fondo: AZUL, borde: true, al } });
    const val = (c, hasta, v, e = {}) => ({ c, hasta, v, e: { borde: true, ...e } });
    const fila = (celdas, min = 18) => filas.push({ celdas, alto: Math.min(405, Math.max(min, ...celdas.map(x => x.filas ? 0 : lineas(x.v || '', W(x.c, x.hasta), x.e.tam || 11) * (x.e.tam || 11) * 1.36 + 4))) });
    return { filas, W, rot, val, fila };
  };
  /** Excel limita la altura de una fila: los párrafos muy largos se reparten. */
  const trozos = (t, n = 1500) => { const s = []; while (t.length > n) { const i = t.lastIndexOf(' ', n) > n / 2 ? t.lastIndexOf(' ', n) : n; s.push(t.slice(0, i)); t = t.slice(i).trim(); } s.push(t); return s; };
  const parrafos = t => t.split('\n').map(x => x.trim()).filter(Boolean);
  function encabezado(h, [c1, c2, fin], titulo, sub, codigo, vigencia) {
    const t = { b: true, al: 'center', borde: true };
    h.filas.push({ alto: 21, celdas: [{ c: 0, hasta: c1, filas: 3, e: { borde: true } }, { c: c1 + 1, hasta: c2, filas: 2, v: titulo, e: { ...t, fondo: h.azul } }, h.val(c2 + 1, fin, 'Código: ' + codigo)] },
      { alto: 21, celdas: [{ ...h.val(0, c1), suelta: true }, { ...h.val(c1 + 1, c2), suelta: true }, h.val(c2 + 1, fin, 'Versión: 1')] },
      { alto: 21, celdas: [{ ...h.val(0, c1), suelta: true }, { c: c1 + 1, hasta: c2, v: sub, e: t }, h.val(c2 + 1, fin, 'Fecha de vigencia: ' + vigencia)] }, { alto: 8, celdas: [] });
  }

  const c1 = [17, 24, 11, 15, 9, 9, 9, 9], A = hoja('Acta', c1, '8DB3E2'); A.azul = '8DB3E2';
  encabezado(A, [0, 4, 7], a.dependencia.toUpperCase(), ('ACTA No. ' + a.numero).trim(), 'ME-SIG-F-001', '21/06/2019');
  A.fila([A.rot(0, 0, 'ACTIVIDAD:'), A.val(1, 7, r.actividad)]); A.fila([A.rot(0, 0, 'RESPONSABLE:'), A.val(1, 7, r.responsable)]);
  A.fila([A.rot(0, 0, 'LUGAR:'), A.val(1, 1, r.lugar), A.rot(2, 2, 'FECHA:', 'center'), A.val(3, 3, fechaCorta(r.fecha)), A.rot(4, 4, 'HORA INICIAL'), A.val(5, 5, hora12(r.horaInicial)), A.rot(6, 6, 'HORA FINAL'), A.val(7, 7, hora12(r.horaFinal))], 32);
  const titulo = t => A.fila([A.rot(0, 7, t, 'center')]);
  const cuerpo = (l, e) => l.forEach(x => trozos(x.t).forEach(t => A.fila([A.val(0, 7, t, { arriba: true, b: x.b, ...e })])));
  titulo('OBJETIVO'); cuerpo(parrafos(a.objetivo).map(t => ({ t })));
  titulo('CONVOCADOS'); A.fila([A.rot(0, 1, 'NOMBRE', 'center'), A.rot(2, 3, 'CARGO', 'center'), A.rot(4, 7, 'OBSERVACIONES', 'center')]);
  const lista = a.convocados.length ? a.convocados : Array(9).fill({ nombre: '', cargo: '', observacion: '' });
  for (const p of lista) A.fila([A.val(0, 1, p.nombre), A.val(2, 3, p.cargo), A.val(4, 7, p.observacion)]);
  A.fila([A.val(0, 7, 'Se debe anexar Formato de Listado de Asistencia como parte integral de la presente Acta de Reunión.', { b: true, tam: 9 })]);
  titulo('ORDEN DEL DÍA'); cuerpo(parrafos(a.orden).map((t, i) => ({ t: `${i + 1}. ${t.replace(/^\d+[.)]\s+/, '')}` })));
  titulo('DESARROLLO DE LA REUNIÓN'); cuerpo(parrafos(a.desarrollo).map(t => /^TEMA:/i.test(t) ? { t: t.replace(/^TEMA:\s*/i, ''), b: true } : { t }));
  titulo('COMPROMISOS O ACUERDOS'); cuerpo(textoCompromisos(a).map(t => ({ t })));
  const centrar = (d, w, h, base) => { const m = ajustar(d, w - 6, h - 4); return { ...base, datos: d, ...m, dx: (w - m.w) / 2, dy: (h - m.h) / 2 }; };

  const c2 = [6, 9, 25, 17, 18, 15, 18, 15, 15, 12, 14], B = hoja('Asistencia', c2, 'BDD6EE'), imagenes = [centrar(logo, pts(6) + pts(9) + pts(25), 63, { c: 0, f: 0 })]; B.azul = 'BDD6EE';
  encabezado(B, [2, 7, 10], 'FORMATO DE REGISTRO DE ASISTENCIA', 'MACROPROCESO ESTRATÉGICO', 'ME-SIG-F-002', '15/02/2023');
  const az = { fondo: 'BDD6EE' };
  B.fila([B.rot(0, 1, 'ACTIVIDAD:'), B.val(2, 4, r.actividad, az), B.rot(5, 5, 'RESPONSABLE:'), B.val(6, 10, r.responsable, az)], 22);
  B.fila([B.rot(0, 1, 'LUGAR:'), B.val(2, 4, r.lugar, az), B.rot(5, 5, 'FECHA:'), B.val(6, 6, fechaCorta(r.fecha), az), B.rot(7, 7, 'HORA INICIAL:'), B.val(8, 8, hora12(r.horaInicial), az), B.rot(9, 9, 'HORA FINAL:'), B.val(10, 10, hora12(r.horaFinal), az)], 22);
  B.fila([[0, 0, 'No.'], [1, 2, 'NOMBRE Y APELLIDOS'], [3, 3, 'No. DE DOCUMENTO'], [4, 5, 'ENTIDAD/DEPENDENCIA/CARGO'], [6, 6, 'TELEFONO/CELULAR'], [7, 8, 'E-MAIL'], [9, 10, 'FIRMA']].map(x => B.rot(...x, 'center')), 32);
  for (let i = 0; i < (asistentes.length || 16); i++) {
    const p = asistentes[i] || {};
    B.fila([{ c: 0, hasta: 0, v: i + 1, e: { b: true, al: 'center', borde: true, general: true } }, B.val(1, 2, p.nombre), B.val(3, 3, p.documento, { al: 'center' }),
      B.val(4, 5, p.nombre ? [p.entidad, p.dependencia, p.cargo].join(' / ') : '', { tam: 9 }), B.val(6, 6, p.telefono, { al: 'center' }), B.val(7, 8, p.email, { tam: 10 }), B.val(9, 10, '')], 30);
    if (r.modalidad === 'Presencial' && p.firma) imagenes.push(centrar(Uint8Array.from(atob(p.firma.split(',')[1]), x => x.charCodeAt(0)), pts(12) + pts(14), B.filas[B.filas.length - 1].alto, { c: 9, f: B.filas.length - 1 }));
  }
  return crearLibro([
    { nombre: 'Acta', cols: c1, filas: A.filas, imagenes: [centrar(logo, pts(17), 63, { c: 0, f: 0 })], pie: PIE },
    { nombre: 'Asistencia', cols: c2, filas: B.filas, imagenes, horizontal: true, unaHoja: asistentes.length <= 16, titulos: [1, 7], pie: PIE }
  ]);
}
