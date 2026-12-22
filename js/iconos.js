'use strict';
/* Iconos de trazo, 24 x 24. En HTML: <i data-icono="nombre"></i> */
const ICONOS = {
  agenda: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  mas: 'M12 5v14M5 12h14', acta: 'M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M8.5 13h7M8.5 17h5',
  bajar: 'M12 4v11M7.5 11l4.500 4.500L16.500 11M5 20h14', tabla: 'M4 5h16v14H4zM4 10h16M4 14.500h16M10 10v9',
  salir: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', enlace: 'M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1',
  cerrar: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', abrir: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.800-1.200',
  reloj: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 7.500V12l3 2', lugar: 'M12 21s6.500-6 6.500-11a6.500 6.500 0 0 0-13 0c0 5 6.500 11 6.500 11zM12 12.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600z',
  video: 'M4 7h11v10H4zM15 11l5-3v8l-5-3', personas: 'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-3.500 2.900-5.500 6.500-5.500s6.500 2 6.500 5.500M16 5a3.300 3.300 0 0 1 0 6.300M18 15c2.100.7 3.500 2.400 3.500 5',
  persona: 'M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c0-3.800 3.300-6 7.500-6s7.500 2.200 7.500 6', trabajo: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  contacto: 'M4 6h16v12H4zM4 7l8 6 8-6', firma: 'M4 20h16M6 15l9-9 3 3-9 9H6zM13 8l3 3', chulo: 'M5 12.500l4.500 4.500L19 7.500', flecha: 'M7 10l5 5 5-5',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.500 4.500', copiar: 'M9 9h11v11H9zM15 9V4H4v11h5', editar: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3',
  opciones: 'M12 5.500v.01M12 12v.01M12 18.500v.01', borrar: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  alerta: 'M12 4l9 16H3zM12 10v4.500M12 17v.2', quitar: 'M6 6l12 12M18 6L6 18', pegar: 'M8 5H5v15h14V5h-3M9 3h6v4H9zM9 12h6M9 16h4', ojo: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'
};
function icono(nombre) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icono'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONOS[nombre]); s.append(p); return s;
}
for (const i of document.querySelectorAll('[data-icono]')) i.replaceWith(icono(i.dataset.icono));
