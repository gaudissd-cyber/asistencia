// Demostración en su equipo, sin Google:  node pruebas/servidor-local.js  ->  http://localhost:8080
// Los códigos que en producción llegan al correo se muestran en esta ventana. Nada se guarda al cerrar.
const http = require('http'), fs = require('fs'), path = require('path');
const { crear } = require('./emulador');
const raiz = path.join(__dirname, '..');
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.docx': 'application/octet-stream' };

function iniciar(puerto, callado) {
  const g = crear(); g.ctx.configurar();
  const s = http.createServer((q, r) => {
    const ruta = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (q.method === 'POST' && ruta === '/api') {
      let c = ''; q.on('data', d => { c += d; }); q.on('end', () => {
        const antes = g.estado.correos.length, t = JSON.stringify(g.crudo(c));
        if (!callado) g.estado.correos.slice(antes).forEach(m => console.log('[correo] ' + m.asunto));
        r.writeHead(200, { 'Content-Type': 'application/json' }).end(t);
      });
      return;
    }
    if (ruta === '/js/config.js') {
      const t = fs.readFileSync(path.join(raiz, 'js/config.js'), 'utf8').replace(/URL_SERVIDOR:\s*'[^']*'/, "URL_SERVIDOR: '/api'");
      r.writeHead(200, { 'Content-Type': tipos['.js'] }).end(t); return;
    }
    const f = path.join(raiz, ruta === '/' ? 'index.html' : ruta);
    if (!f.startsWith(raiz + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
  });
  return new Promise(ok => s.listen(puerto, '127.0.0.1', () => ok({ g, s, url: 'http://localhost:' + s.address().port })));
}
module.exports = { iniciar };
if (require.main === module) iniciar(8080).then(({ g, url }) => {
  console.log('Formulario: ' + url + '\nPanel:      ' + url + '/panel.html\nCódigo de activación: ' + g.codigoActivacion());
});
