'use strict';
/* Dibuja en PDF los formatos ME-SIG-F-001 y ME-SIG-F-002 con las medidas de las plantillas. Unidades en puntos. */
const aBase64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
async function bajarBytes(ruta) {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error('No se encontró el archivo ' + ruta + '.');
  return new Uint8Array(await r.arrayBuffer());
}

/** partes: [{ tipo: 'acta', r, a } | { tipo: 'asistencia', r, asistentes }], en el orden en que deben salir. */
async function generarPdf(partes) {
  const [regular, negrilla, logo] = await Promise.all(['fuentes/formato-regular.ttf', 'fuentes/formato-bold.ttf', 'img/logo.png'].map(bajarBytes));
  const orienta = p => p.tipo === 'acta' ? 'portrait' : 'landscape';
  const doc = new jspdf.jsPDF({ unit: 'pt', format: 'letter', orientation: orienta(partes[0]), compress: true });
  for (const [b, e] of [[regular, 'normal'], [negrilla, 'bold']]) { const n = `formato-${e}.ttf`; doc.addFileToVFS(n, aBase64(b)); doc.addFont(n, 'Formato', e); }
  const datosLogo = 'data:image/png;base64,' + aBase64(logo), medida = doc.getImageProperties(datosLogo);
  doc.setLineWidth(0.5); doc.setDrawColor(0);
  partes.forEach((p, i) => { if (i) doc.addPage('letter', orienta(p)); (p.tipo === 'acta' ? pdfActa : pdfAsistencia)(p); });
  return doc.output('blob');

  function fuente(tam, b) { doc.setFont('Formato', b ? 'bold' : 'normal'); doc.setFontSize(tam); }
  function partir(t, w, tam, b) { fuente(tam, b); return t ? doc.splitTextToSize(t, w) : []; }

  function motor({ x, arriba, limite, ancho, encabezar, pie, repetir }) {
    let y = arriba; const primera = doc.getNumberOfPages();
    encabezar();
    const m = {
      get y() { return y; },
      saltar() { doc.addPage('letter', ancho > 600 ? 'landscape' : 'portrait'); encabezar(); y = arriba; repetir?.(m); },
      asegurar(h) { if (y + h > limite) m.saltar(); },
      medir: (celdas, minimo) => Math.max(minimo, ...celdas.map(k => partir(k.t, k.w - 9, k.tam || 10, k.b).length * (k.tam || 10) * 1.2 + 3.3)),
      /** Fila de celdas: { t, w, tam, b, fondo, al, img }. Crece según el texto. */
      fila(celdas, minimo, libre) {
        const c = celdas.map(k => ({ tam: 10, ...k })).map(k => ({ ...k, lineas: partir(k.t, k.w - 9, k.tam, k.b) }));
        const h = Math.max(minimo, ...c.map(k => k.lineas.length * k.tam * 1.2 + 3.3));
        if (!libre) m.asegurar(h);
        let cx = x;
        for (const k of c) {
          if (k.fondo) { doc.setFillColor(k.fondo); doc.rect(cx, y, k.w, h, 'FD'); } else doc.rect(cx, y, k.w, h);
          fuente(k.tam, k.b);
          let ty = y + (h - k.lineas.length * k.tam * 1.2) / 2 + k.tam * 0.93;
          for (const l of k.lineas) { doc.text(l, k.al === 'c' ? cx + k.w / 2 : cx + 4.5, ty, { align: k.al === 'c' ? 'center' : 'left' }); ty += k.tam * 1.2; }
          if (k.img) {
            const p = doc.getImageProperties(k.img), e = Math.min((k.w - 10) / p.width, (h - 3) / p.height);
            doc.addImage(k.img, 'PNG', cx + (k.w - p.width * e) / 2, y + (h - p.height * e) / 2, p.width * e, p.height * e, undefined, 'FAST');
          }
          cx += k.w;
        }
        y += h;
      },
      /** Texto largo en una celda que puede continuar en otra página. */
      bloque(parrafos, minimo) {
        const tam = 12, alto = 14.4; let desde = y;
        const cerrar = fin => doc.rect(x, desde, ancho, fin - desde);
        y += 3;
        for (const p of parrafos) {
          const lineas = partir(p.t, ancho - 11, tam, p.b);
          if (p.b && y + alto * 3 > limite) { cerrar(y); m.saltar(); desde = y; y += 3; }
          lineas.forEach((l, i) => {
            if (y + alto > limite) { cerrar(y); m.saltar(); desde = y; y += 3; }
            fuente(tam, p.b);
            const pal = l.trim().split(' '), hueco = ancho - 11 - doc.getTextWidth(pal.join(''));
            if (p.just && i < lineas.length - 1 && pal.length > 3 && hueco / (pal.length - 1) < 12) {
              let px = x + 5.5; for (const w of pal) { doc.text(w, px, y + 11); px += doc.getTextWidth(w) + hueco / (pal.length - 1); }
            } else doc.text(l.trim(), x + 5.5, y + 11);
            y += alto;
          });
          y += p.esp || 0;
        }
        y = Math.max(y + 3, Math.min(desde + minimo, limite)); cerrar(y);
      },
      terminar() {
        const n = doc.getNumberOfPages() - primera + 1;
        for (let i = 0; i < n; i++) { doc.setPage(primera + i); pie(i + 1, n); }
      }
    };
    return m;
  }

  /** Encabezado institucional de tres columnas. */
  function membrete(x, y, [w1, w2, w3], [h1, h2, h3], azul, titulo, subtitulo, codigo, vigencia) {
    const H = h1 + h2 + h3, e = Math.min((w1 - 10) / medida.width, (H - 4) / medida.height);
    doc.rect(x, y, w1, H);
    doc.addImage(datosLogo, 'PNG', x + (w1 - medida.width * e) / 2, y + (H - medida.height * e) / 2, medida.width * e, medida.height * e, 'logo', 'FAST');
    doc.setFillColor(azul); doc.rect(x + w1, y, w2, h1 + h2, 'FD'); doc.rect(x + w1, y + h1 + h2, w2, h3);
    const l = partir(titulo, w2 - 10, 11, true);
    l.slice(0, 3).forEach((t, i) => doc.text(t, x + w1 + w2 / 2, y + (h1 + h2) / 2 + 4 + (i - (Math.min(l.length, 3) - 1) / 2) * 12.5, { align: 'center' }));
    fuente(11, true); doc.text(subtitulo, x + w1 + w2 / 2, y + h1 + h2 + h3 / 2 + 4, { align: 'center' });
    let cy = y;
    for (const [h, a, b] of [[h1, 'Código: ', codigo], [h2, 'Versión: ', '1'], [h3, 'Fecha de vigencia: ', vigencia]]) {
      doc.rect(x + w1 + w2, cy, w3, h); fuente(11, true); doc.text(a, x + w1 + w2 + 5, cy + h / 2 + 4);
      const d = doc.getTextWidth(a); fuente(11); doc.text(b, x + w1 + w2 + 5 + d, cy + h / 2 + 4); cy += h;
    }
  }
  function piePagina(centro, y, ancho) {
    return (i, n) => {
      doc.setTextColor(0); fuente(11); doc.text(`Página ${i} de ${n}`, centro + ancho * 0.33, y, { align: 'center' });
      fuente(10, true); doc.setTextColor('#a6a6a6');
      partir('Este Formato no puede ser alterado o modificado sin previa autorización de la Oficina de Sistemas Integrados de Gestión.', ancho * 0.78, 10, true)
        .forEach((t, k) => doc.text(t, centro, y + 17 + k * 12, { align: 'center' }));
      doc.setTextColor(0);
    };
  }

  function pdfActa({ r, a }) {
    const x = 39.8, AZUL = '#8db3e2', W = [1760, 2519, 1130, 1739, 905, 810, 989, 796].map(v => v / 20), ancho = 532.4;
    const m = motor({ x, ancho, arriba: 101, limite: 700, pie: piePagina(306, 722, 532),
      encabezar: () => membrete(x, 21, [104.800, 270.850, 156.750], [21.400, 18.700, 22.600], AZUL, a.dependencia.toUpperCase(), ('ACTA No. ' + a.numero).trim(), 'ME-SIG-F-001', '21/06/2019') });
    const rot = (t, w, al) => ({ t, w, b: true, fondo: AZUL, tam: 11, al }), val = (t, w, tam = 11) => ({ t, w, tam });
    const titulo = t => { m.asegurar(70); m.fila([rot(t, ancho, 'c')], 16); };
    m.fila([rot('ACTIVIDAD:', W[0]), val(r.actividad, ancho - W[0])], 16);
    m.fila([rot('RESPONSABLE:', W[0]), val(r.responsable, ancho - W[0])], 16);
    m.fila([rot('LUGAR:', W[0]), val(r.lugar, W[1]), rot('FECHA:', W[2], 'c'), val(fechaCorta(r.fecha), W[3]), rot('HORA INICIAL', W[4]), val(hora12(r.horaInicial), W[5], 10), rot('HORA FINAL', W[6]), val(hora12(r.horaFinal), W[7], 10)], 30);
    const lineas = t => t.split('\n').map(l => l.trim()).filter(Boolean);
    titulo('OBJETIVO'); m.bloque(lineas(a.objetivo).map(t => ({ t, just: true })), 34);
    titulo('CONVOCADOS');
    const C = [176.050, 95.600, 260.750];
    m.fila([rot('NOMBRE', C[0], 'c'), rot('CARGO', C[1], 'c'), rot('OBSERVACIONES', C[2], 'c')], 16);
    const lista = a.convocados.length ? a.convocados : Array(9).fill({ nombre: '', cargo: '', observacion: '' });
    for (const p of lista) m.fila([val(p.nombre, C[0], 10), val(p.cargo, C[1], 9), val(p.observacion, C[2], 10)], 19);
    m.fila([{ t: 'Se debe anexar Formato de Listado de Asistencia como parte integral de la presente Acta de Reunión.', w: ancho, b: true, tam: 9 }], 18);
    titulo('ORDEN DEL DÍA'); m.bloque(lineas(a.orden).map((t, i) => ({ t: `${i + 1}. ${t.replace(/^\d+[.)]\s+/, '')}` })), 60);
    titulo('DESARROLLO DE LA REUNIÓN');
    m.bloque(lineas(a.desarrollo).map(t => /^TEMA:/i.test(t) ? { t: t.replace(/^TEMA:\s*/i, ''), b: true, esp: 2 } : { t, just: true, esp: 7 }), 80);
    titulo('COMPROMISOS O ACUERDOS'); m.bloque(textoCompromisos(a).map(t => ({ t, just: true, esp: 5 })), 60);
    m.terminar();
  }

  function pdfAsistencia({ r, asistentes }) {
    const x = 13.250, ancho = 765.5, AZUL = '#bdd6ee', tw = l => l.map(v => v / 20);
    const F1 = tw([1300, 6177, 1666, 6167]), F2 = tw([1300, 6177, 1107, 1764, 1404, 1006, 851, 1701]), C = tw([535, 3151, 1701, 2977, 1984, 2552, 2410]);
    const rot = (t, w, al) => ({ t, w, b: true, fondo: AZUL, al }), val = (t, w, tam = 10) => ({ t, w, fondo: AZUL, tam });
    const datos = m => {
      m.fila([rot('ACTIVIDAD:', F1[0]), val(r.actividad, F1[1]), rot('RESPONSABLE:', F1[2]), val(r.responsable, F1[3])], 21, true);
      m.fila([rot('LUGAR:', F2[0]), val(r.lugar, F2[1]), rot('FECHA:', F2[2]), val(fechaCorta(r.fecha), F2[3]), rot('HORA INICIAL:', F2[4]), val(hora12(r.horaInicial), F2[5], 9), rot('HORA FINAL:', F2[6]), val(hora12(r.horaFinal), F2[7], 9)], 26, true);
      m.fila(['No.', 'NOMBRE Y APELLIDOS', 'No. DE DOCUMENTO', 'ENTIDAD/DEPENDENCIA/CARGO', 'TELEFONO/CELULAR', 'E-MAIL', 'FIRMA'].map((t, i) => rot(t, C[i], 'c')), 26, true);
    };
    const m = motor({ x, ancho, arriba: 91, limite: 540, repetir: datos, pie: piePagina(396, 556, 765),
      encabezar: () => membrete(x, 21.300, tw([3261, 8930, 3119]), [21, 16, 21], AZUL, 'FORMATO DE REGISTRO DE ASISTENCIA', 'MACROPROCESO ESTRATÉGICO', 'ME-SIG-F-002', '15/02/2023') });
    datos(m);
    const n = asistentes.length || 16; // sin asistentes queda en blanco para firmar a mano
    const fila = (i, e) => {
      const p = asistentes[i], t = v => v * e, dep = p ? [p.entidad, p.dependencia, p.cargo].join(' / ') : '';
      return [{ t: String(i + 1), w: C[0], b: true, al: 'c', tam: Math.min(10, t(10)) }, ...(p ? [{ t: p.nombre, tam: t(9) }, { t: p.documento, tam: t(9), al: 'c' }, { t: dep, tam: t(dep.length > 80 ? 6.5 : 7.5) },
        { t: p.telefono, tam: t(9), al: 'c' }, { t: p.email, tam: t(p.email.length > 30 ? 7 : 8) }, { t: '', img: r.modalidad === 'Presencial' && p.firma || null }] : Array(6).fill({ t: '' })).map((c, k) => ({ ...c, w: C[k + 1] }))];
    };
    // Hasta 16 asistentes caben siempre en una hoja: si no alcanza, se reduce la letra.
    let escala = 1, alto = 21.4;
    if (n <= 16) {
      const libre = 540 - m.y; alto = Math.min(alto, libre / n);
      while (escala > 0.5 && Array.from({ length: n }, (_, i) => m.medir(fila(i, escala), alto)).reduce((x, y) => x + y, 0) > libre) escala -= 0.04;
    }
    for (let i = 0; i < n; i++) m.fila(fila(i, escala), alto, n <= 16);
    m.terminar();
  }
}
