# Registro de asistencia y actas (ME-SIG-F-002 y ME-SIG-F-001)

- **Formulario** (`index.html`): cada reunión tiene su propio enlace y código QR.
- **Panel** (`panel.html`): se entra por el texto gris `ME-SIG-F-002` al pie del formulario.
- **Datos**: quedan en una hoja de cálculo privada de Google. En GitHub no se guarda ningún registro.

## Instalación

### 1. Servidor en Google
Use una cuenta institucional o del proceso, no una personal, y con verificación en dos pasos.

1. Cree una hoja de cálculo nueva en Google Drive. **No la comparta por enlace.**
2. En la hoja: **Extensiones > Apps Script**. Borre lo que aparece, pegue todo `apps-script/Codigo.gs` y guarde.
3. Arriba, elija la función **configurar** y pulse **Ejecutar**. Google pide permiso para usar la hoja y enviar correos. Si dice que la app no está verificada, es porque el código es suyo: entre en *Configuración avanzada* y continúe.
4. En el **Registro de ejecución** aparece el **código de activación**. Vence en 60 minutos y no debe compartirlo.
5. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier persona**. Copie la URL que termina en `/exec`.

Si «Cualquier persona» no aparece, el administrador de Google Workspace de la entidad lo tiene restringido y debe autorizarlo.

### 2. Página en GitHub
1. Abra `js/config.js` y pegue la URL en `URL_SERVIDOR`. Agregue en `URL_POLITICA` el enlace a la política de datos de la entidad.
2. Cree un repositorio y suba **el contenido** de esta carpeta (`index.html` debe quedar en la raíz).
3. **Settings > Pages > Deploy from a branch > main / (root) > Save**. En unos minutos aparece la dirección.

### 3. Primer ingreso
1. Abra la dirección terminada en `/panel.html`, escriba el código de activación y cree su contraseña.
2. Ingrese con esa contraseña.
3. Haga un ensayo completo: cree una reunión, regístrese desde un celular y descargue el formato y el Excel.

## Actas de reunión
1. En **Acta con IA**, elija la reunión y pulse **Copiar prompt**. Elija antes la extensión: breve, equilibrada o detallada. Péguelo en Claude, ChatGPT o Gemini junto con la transcripción. También puede cargarla antes en el panel para que el prompt ya la incluya.
2. Copie toda la respuesta de la IA y péguela en el paso 2. El acta se organiza sola.
3. Revise. Los asistentes registrados entran con las observaciones en blanco y solo se marca quién preside, con su cargo. En **Corregir texto** y **Asistentes** se ajusta todo: redacción, nombres, cargos y observaciones.
4. Verifique: el paso 4 lista cada dato faltante y cada duda que la IA dejó entre corchetes, para elegir una de las opciones o escribir el dato correcto, sugiere frases con redacción informal y permite pedir ajustes a la IA. Luego guarde.
5. En **Descargas** obtenga el acta y la asistencia en un solo Word, PDF o Excel, o cada formato por separado en Word o PDF. Si queda algo por verificar, el panel lo avisa antes de descargar.

**Sin lista de asistencia:** elija **No tengo lista** en el primer apartado. No hace falta crear la reunión: la IA extrae el tema, el responsable, el lugar, la fecha y las horas, y los convocados quedan en blanco. Lo que no aparezca en la transcripción se completa en **Corregir texto**.

El número de acta se propone sumando uno al de la última acta guardada: confírmelo siempre.

El prompt lleva la transcripción (si la cargó en el panel), los datos de la reunión y el nombre y cargo de los asistentes. No lleva documentos, teléfonos, correos ni firmas. Antes de usar una IA externa, confirme que la entidad lo permite y desactive en ella el uso de sus datos para entrenamiento. No la use con información reservada. La IA puede equivocarse: el acta debe leerla quien estuvo en la reunión.

El acta y la transcripción quedan en las hojas *Actas* y *Transcripciones*.

**Si ya había instalado la versión anterior:** reemplace `Codigo.gs`, ejecute `configurar` otra vez (crea las hojas nuevas sin tocar lo existente), publique una **Nueva versión** de la implementación y suba los archivos a GitHub conservando su `js/config.js`.

## Mantenimiento

| Necesito | Qué hacer |
|---|---|
| Cambiar u olvidé la contraseña | Ejecutar `restablecerAcceso` en Apps Script. Cierra todas las sesiones y da otro código. |
| Quitar un bloqueo | Ejecutar `desbloquear`. |
| Editar o eliminar una reunión | En el panel, los tres puntos de la reunión. Eliminar borra también asistentes, firmas y acta. Si fue un error, en la hoja use **Archivo > Historial de versiones** y restaure una versión anterior; se perderá lo registrado después. |
| Corregir o borrar un registro | Editar la hoja *Registros* (y *Firmas*). No cambie los títulos ni las columnas de identificación. |
| Actualizar `Codigo.gs` | Pegar el código y usar **Implementar > Administrar implementaciones > Editar > Nueva versión**. Así no cambia la URL. |
| Ver ingresos, bloqueos y descargas | Hoja *Bitacora*. |

## Seguridad

- La contraseña no se envía ni se guarda: el navegador manda una derivación PBKDF2 y el servidor guarda un HMAC de ella.
- Para exigir además un código al correo, cambie `CODIGO_POR_CORREO` a `true` en `Codigo.gs` y publique una nueva versión. Recomendado si el panel se abre desde equipos compartidos.
- Cinco fallos bloquean 15 minutos, luego 30 y luego 60, con aviso por correo.
- La sesión vence a las 2 horas sin uso y a las 8 horas en total.
- Los enlaces son aleatorios. El horario, la firma y los duplicados los valida el servidor.

Pruebas (requieren Node.js): `node pruebas/seguridad.js`. Demostración sin Google: `node pruebas/servidor-local.js`.

### Riesgos que permanecen
- **Quien entre a la cuenta de Google ve todo**, sin pasar por el panel. Esa cuenta es lo más importante de proteger.
- El sistema **no comprueba la identidad**: alguien con el enlace puede registrar a otra persona. Compare la lista con los presentes.
- El enlace del panel es discreto, no secreto. Lo que protege es la contraseña: use una que no tenga en otros sitios.
- Apps Script no informa la dirección IP, así que un ataque masivo podría agotar la cuota diaria de Google y dejar el servicio lento o fuera de línea. No expondría datos.

## Licencias
`lib/jszip.min.js` (JSZip, MIT), `lib/jspdf.umd.min.js` (jsPDF, MIT) y `lib/qrcode.js` (Kazuhiko Arase, MIT). Fuentes en `fuentes/` con licencia SIL OFL 1.1.
