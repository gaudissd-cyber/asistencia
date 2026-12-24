'use strict';
/* Diligencia la plantilla oficial ME-SIG-F-002 sin modificar su diseño. */
const aWord = zip => zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
const generarFormato = async (reunion, asistentes) => aWord(await armarFormato(reunion, asistentes));

/** Renglones que ocupa un texto, con anchos de letra aproximados por exceso. ancho en twips, tam en medios puntos. */
function renglones(texto, ancho, tam) {
  const cabe = (ancho - 230) / 10; let n = 1, x = 0;
  for (const p of String(texto).split(' ')) {
    const w = [...p].reduce((s, c) => s + (/[A-ZÁÉÍÓÚÑ@MW]/.test(c) ? 0.64 : /[ijl.,;:'|]/.test(c) ? 0.28 : 0.53), 0) * tam;
    if (x && x + w > cabe) { n++; x = 0; }
    if (w > cabe) { n += Math.ceil(w / cabe) - 1; x = w % cabe; } else x += w + 0.24 * tam;
  }
  return n;
}
/** La letra más grande, entre max y min, con la que el texto cabe en el alto de la fila. */
function letraQueCabe(texto, ancho, alto, max, min) {
  for (let t = max; t > min; t--) if (renglones(texto, ancho, t) * t * 12.4 <= alto) return t;
  return min;
}
/** Word exige un renglón después de la tabla: se deja de un punto para que no abra otra página. */
function encogerFinal(doc, W) {
  const cuerpo = doc.getElementsByTagNameNS(W, 'body')[0], p = [...cuerpo.children].filter(x => x.localName === 'p').pop();
  const w = (t, at = {}, ...h) => { const e = doc.createElementNS(W, 'w:' + t); for (const k in at) e.setAttributeNS(W, 'w:' + k, at[k]); e.append(...h); return e; };
  p.replaceChildren(w('pPr', {}, w('spacing', { before: 0, after: 0, line: 20, lineRule: 'exact' }), w('rPr', {}, w('sz', { val: 2 }), w('szCs', { val: 2 }))));
  return p;
}

async function armarFormato(reunion, asistentes) {
  const r = await fetch('plantilla/ME-SIG-F-002.docx');
  if (!r.ok) throw new Error('No se encontró la plantilla del formato.');
  const zip = await JSZip.loadAsync(await r.arrayBuffer());
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const leer = async n => new DOMParser().parseFromString(await zip.file(n).async('string'), 'application/xml');
  const doc = await leer('word/document.xml'), rels = await leer('word/_rels/document.xml.rels');
  const tabla = doc.getElementsByTagNameNS(W, 'tbl')[0];
  const hijos = (n, t) => [...n.children].filter(x => x.localName === t && x.namespaceURI === W);
  const w = (t, at = {}) => { const e = doc.createElementNS(W, 'w:' + t); for (const k in at) e.setAttributeNS(W, 'w:' + k, at[k]); return e; };
  const filas = hijos(tabla, 'tr');
  const celdas = f => hijos(f, 'tc');

  function escribir(celda, texto, { tam = 20, centro = false } = {}) {
    const p = hijos(celda, 'p')[0];
    hijos(p, 'r').forEach(x => x.remove());
    if (centro) {
      const pPr = hijos(p, 'pPr')[0];
      hijos(pPr, 'ind').forEach(x => x.remove());
      if (!hijos(pPr, 'jc').length) pPr.insertBefore(w('jc', { val: 'center' }), hijos(pPr, 'rPr')[0] || null);
    }
    const run = w('r'), pr = w('rPr');
    pr.append(w('sz', { val: tam }), w('szCs', { val: tam })); run.append(pr);
    if (typeof texto === 'string') { const t = w('t'); t.textContent = texto; t.setAttribute('xml:space', 'preserve'); run.append(t); }
    else run.append(texto);
    p.append(run);
  }

  const [f1, f2, f3] = filas;
  const a = celdas(f1), b = celdas(f2);
  escribir(a[1], reunion.actividad); escribir(a[3], reunion.responsable);
  escribir(b[1], reunion.lugar); escribir(b[3], fechaCorta(reunion.fecha));
  escribir(b[5], hora12(reunion.horaInicial), { tam: 18 }); escribir(b[7], hora12(reunion.horaFinal), { tam: 18 });

  // Con más de una página, los datos de la reunión se repiten arriba.
  for (const f of [f1, f2, f3]) hijos(f, 'trPr')[0].append(w('tblHeader'));

  const cuerpo = filas.slice(3), ultima = cuerpo[cuerpo.length - 1];
  // Una fila por asistente. Sin asistentes queda en blanco, con 16 filas, para firmar a mano.
  const total = asistentes.length || 16;
  while (cuerpo.length > total) cuerpo.pop().remove();
  for (const f of cuerpo) hijos(f, 'trPr')[0].prepend(w('cantSplit'));
  for (let i = cuerpo.length; i < total; i++) {
    const n = ultima.cloneNode(true);
    for (const e of [n, ...n.getElementsByTagName('*')]) for (const at of [...e.attributes]) if (/^(w14:|w:rsid)/.test(at.name)) e.removeAttribute(at.name);
    n.getElementsByTagNameNS(W, 't')[0].textContent = String(i + 1);
    tabla.append(n); cuerpo.push(n);
  }

  // Hasta 16 asistentes deben caber en una hoja: el alto se reparte y la letra se ajusta a él.
  const extra = [[reunion.actividad, 6177], [reunion.lugar, 6177]].reduce((s, [t, an]) => s + (renglones(t, an, 20) - 1) * 244, 0) + (renglones(reunion.responsable, 6167, 20) - 1) * 244;
  const justo = total > 10 && total <= 16, alto = justo ? Math.floor(Math.min(428, (6640 - extra) / total)) : 428;
  if (justo) for (const f of cuerpo) { const h = f.getElementsByTagNameNS(W, 'trHeight')[0]; h.setAttributeNS(W, 'w:val', alto); h.setAttributeNS(W, 'w:hRule', 'exact'); }

  for (let i = 0; i < asistentes.length; i++) {
    const p = asistentes[i], c = celdas(cuerpo[i]);
    const dependencia = [p.entidad, p.dependencia, p.cargo].join(' / ');
    escribir(c[1], p.nombre, { tam: letraQueCabe(p.nombre, 3151, alto, 18, 13) }); escribir(c[2], p.documento, { tam: 18, centro: true });
    escribir(c[3], dependencia, { tam: letraQueCabe(dependencia, 2977, alto, 16, justo ? 10 : 14) });
    escribir(c[4], p.telefono, { tam: 18, centro: true });
    escribir(c[5], p.email, { tam: letraQueCabe(p.email, 2552, alto, 16, 12) });
    if (reunion.modalidad === 'Presencial' && /^data:image\/png;base64,/.test(p.firma)) {
      const datos = Uint8Array.from(atob(p.firma.split(',')[1]), x => x.charCodeAt(0)), v = new DataView(datos.buffer);
      const nombre = `firma${i + 1}.png`, id = `rIdFirma${i + 1}`;
      zip.file('word/media/' + nombre, datos);
      const rel = rels.createElementNS(rels.documentElement.namespaceURI, 'Relationship');
      rel.setAttribute('Id', id); rel.setAttribute('Target', 'media/' + nombre);
      rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image');
      rels.documentElement.append(rel);
      escribir(c[6], imagen(id, i + 1, v.getUint32(16), v.getUint32(20)), { centro: true });
    }
  }

  function imagen(id, n, ancho, alto) {
    const EMU = 914400, s = Math.min(1.45 * EMU / ancho, 0.24 * EMU / alto);
    const cx = Math.round(ancho * s), cy = Math.round(alto * s);
    const x = new DOMParser().parseFromString(`<w:drawing xmlns:w="${W}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${9000 + n}" name="Firma ${n}" descr="Firma del asistente ${n}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${9000 + n}" name="Firma ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`, 'application/xml');
    return doc.importNode(x.documentElement, true);
  }

  encogerFinal(doc, W);
  const texto = d => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(d.documentElement);
  zip.file('word/document.xml', texto(doc)); zip.file('word/_rels/document.xml.rels', texto(rels));
  for (const n of Object.keys(zip.files)) if (zip.files[n].dir) delete zip.files[n];
  return zip;
}

/** Une los dos formatos en un Word: primero el acta y, en otra sección, la asistencia con su encabezado, pie y orientación. */
async function generarWordConjunto(r, a, asistentes) {
  const [A, B] = await Promise.all([armarActa(r, a), armarFormato(r, asistentes)]);
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const xml = async (z, n) => new DOMParser().parseFromString(await z.file(n).async('string'), 'application/xml');
  const poner = (n, d) => A.file(n, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(d.documentElement));
  const [dA, dB, rA, rB, tipos] = await Promise.all([xml(A, 'word/document.xml'), xml(B, 'word/document.xml'), xml(A, 'word/_rels/document.xml.rels'), xml(B, 'word/_rels/document.xml.rels'), xml(A, '[Content_Types].xml')]);
  const cA = dA.getElementsByTagNameNS(W, 'body')[0], cB = dB.getElementsByTagNameNS(W, 'body')[0];
  const seccion = c => [...c.children].find(x => x.localName === 'sectPr');

  // Partes de la asistencia que no pueden compartir nombre con las del acta.
  const nuevos = {}, agregarRel = (id, tipo, destino) => { const e = rA.createElementNS(rA.documentElement.namespaceURI, 'Relationship'); e.setAttribute('Id', id); e.setAttribute('Type', R + '/' + tipo); e.setAttribute('Target', destino); rA.documentElement.append(e); };
  for (const rel of rB.documentElement.children) {
    const tipo = rel.getAttribute('Type').split('/').pop(), id = rel.getAttribute('Id'), destino = rel.getAttribute('Target');
    if (tipo === 'image') { nuevos[id] = 'b' + id; agregarRel('b' + id, 'image', destino); A.file('word/' + destino, await B.file('word/' + destino).async('uint8array')); }
    if (tipo === 'header' || tipo === 'footer') {
      nuevos[id] = 'b' + id; agregarRel('b' + id, tipo, tipo + '9.xml');
      A.file(`word/${tipo}9.xml`, await B.file('word/' + destino).async('uint8array'));
      const rels = B.file(`word/_rels/${destino}.rels`);
      if (rels) { A.file(`word/_rels/${tipo}9.xml.rels`, (await rels.async('string')).replace('media/image1.png', 'media/logo9.png')); A.file('word/media/logo9.png', await B.file('word/media/image1.png').async('uint8array')); }
      const o = tipos.createElementNS(tipos.documentElement.namespaceURI, 'Override');
      o.setAttribute('PartName', `/word/${tipo}9.xml`); o.setAttribute('ContentType', `application/vnd.openxmlformats-officedocument.wordprocessingml.${tipo}+xml`); tipos.documentElement.append(o);
    }
  }
  // Cada formato numera sus propias páginas.
  for (const n of ['word/footer1.xml', 'word/footer9.xml']) A.file(n, (await A.file(n).async('string')).replace('NUMPAGES', 'SECTIONPAGES'));

  const sA = seccion(cA), ultimo = [...cA.children].filter(x => x.localName === 'p').pop();
  const pPr = [...ultimo.children].find(x => x.localName === 'pPr'); pPr.append(sA); // cierra la sección del acta
  for (const n of [...cB.children]) {
    const e = dA.importNode(n, true);
    for (const x of [e, ...e.getElementsByTagName('*')]) for (const at of [...x.attributes]) {
      if (/^(w14:|w:rsid)/.test(at.name)) x.removeAttribute(at.name);
      else if (at.namespaceURI === R && nuevos[at.value]) x.setAttributeNS(R, at.name, nuevos[at.value]);
    }
    cA.append(e);
  }
  const num = dA.createElementNS(W, 'w:pgNumType'); num.setAttributeNS(W, 'w:start', '1');
  const sB = seccion(cA); sB.insertBefore(num, [...sB.children].find(x => x.localName === 'cols'));
  poner('word/document.xml', dA); poner('word/_rels/document.xml.rels', rA); poner('[Content_Types].xml', tipos);
  for (const n of Object.keys(A.files)) if (A.files[n].dir) delete A.files[n];
  return aWord(A);
}
