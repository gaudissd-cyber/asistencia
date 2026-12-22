'use strict';
/* Diligencia la plantilla oficial ME-SIG-F-002 sin modificar su diseño. */
async function generarFormato(reunion, asistentes) {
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
  const total = Math.max(cuerpo.length, asistentes.length);
  for (const f of cuerpo) hijos(f, 'trPr')[0].prepend(w('cantSplit'));
  for (let i = cuerpo.length; i < total; i++) {
    const n = ultima.cloneNode(true);
    for (const e of [n, ...n.getElementsByTagName('*')]) for (const at of [...e.attributes]) if (/^(w14:|w:rsid)/.test(at.name)) e.removeAttribute(at.name);
    n.getElementsByTagNameNS(W, 't')[0].textContent = String(i + 1);
    tabla.append(n); cuerpo.push(n);
  }

  for (let i = 0; i < asistentes.length; i++) {
    const p = asistentes[i], c = celdas(cuerpo[i]);
    const dependencia = [p.entidad, p.dependencia, p.cargo].join(' / ');
    escribir(c[1], p.nombre, { tam: 18 }); escribir(c[2], p.documento, { tam: 18, centro: true });
    escribir(c[3], dependencia, { tam: dependencia.length > 80 ? 14 : 16 });
    escribir(c[4], p.telefono, { tam: 18, centro: true });
    escribir(c[5], p.email, { tam: p.email.length > 30 ? 14 : 16 });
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
    const EMU = 914400, s = Math.min(1.45 * EMU / ancho, 0.26 * EMU / alto);
    const cx = Math.round(ancho * s), cy = Math.round(alto * s);
    const x = new DOMParser().parseFromString(`<w:drawing xmlns:w="${W}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${9000 + n}" name="Firma ${n}" descr="Firma del asistente ${n}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${9000 + n}" name="Firma ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`, 'application/xml');
    return doc.importNode(x.documentElement, true);
  }

  const texto = d => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(d.documentElement);
  zip.file('word/document.xml', texto(doc)); zip.file('word/_rels/document.xml.rels', texto(rels));
  for (const n of Object.keys(zip.files)) if (zip.files[n].dir) delete zip.files[n];
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
