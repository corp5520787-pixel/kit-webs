# Problemas frecuentes (y qué hacer)

| Lo que pasa | Qué hacer |
|---|---|
| "Preparando el kit por primera vez…" | Es normal: la primera vez el kit baja su motor (Node oficial), menos de un minuto. Solo pasa una vez |
| "No pude bajar el motor del kit" | Casi siempre es el internet. Vuelve a intentar con "Empecemos" |
| "La descarga no es el archivo oficial de Node" | El kit no usa nada que no sea el archivo original. Vuelve a intentar; si se repite, cambia de red (por ejemplo, del wifi al celular) |
| En Mac: "permission denied" al correr `./kit.cmd` | El zip perdió los permisos al descomprimirse. El asistente lo arregla con `chmod +x kit kit.cmd` |
| "No encontré Google Chrome ni Microsoft Edge" | Instala Google Chrome |
| Claude me pide permiso para cada orden del kit | La carpeta no quedó de confianza. Vuelve a abrirla y acepta confiar en ella: sin eso tampoco corre el candado |
| Codex me pide aprobar cada paso en Hostinger | Es normal y es a propósito: lee qué va a hacer y aprueba. Buscar no se pregunta, porque no cambia nada |
| Las tipografías no se bajaron | Fue el internet al construir: vuelve a construir con internet. Mientras, se usan las del sistema |
| No aparece el conector de Hostinger (Claude Code) | Aprueba los servidores del proyecto cuando la app lo pregunte, y conéctalo: `/mcp` → **hostinger** → **Authenticate** |
| No aparece el conector de Hostinger (Codex) | El proyecto tiene que ser de confianza; reinicia la app y conéctalo en el menú de **servidores MCP** → **hostinger** → **Authenticate** |
| No se abre el navegador para entrar a Hostinger | En el mismo menú (`/mcp` en Claude, servidores MCP en Codex) vuelve a darle a **Authenticate**; si no se abre, copia el enlace que muestra en tu navegador |
| Codex avisa que hay "hooks" por revisar | Apruébalo (o escribe `/hooks`): es el candado del kit. Sin aprobarlo, no protege tu cuenta |
| "El navegador no arrancó" (en Codex) | El proyecto no es de confianza: márcalo como de confianza y reinicia la app |
| "Candado del kit: el kit todavía no está preparado" | Escribe "Empecemos": el kit se prepara y el candado vuelve a funcionar |
| "Candado del kit: …" | Es a propósito: esa operación no se puede desde el kit. Si de verdad hace falta, hazla tú en hPanel |
| `subir` dice que Hostinger no aceptó la subida | Las claves de subida duran poco: que el asistente pida otras (`hosting_files_generate-upload-url`) y vuelva a subir |
| `comprobar` dice "el servidor tiene OTRA versión" | Casi siempre es caché: que el asistente la limpie, espera un minuto y vuelve a comprobar |
| El certificado (https) no sale (EasyPanel) | El DNS todavía no apunta a tu servidor, hay un registro AAAA que apunta a otro lado, o Cloudflare tiene el proxy naranja prendido |
| "Tu panel está sin https" (EasyPanel) | Ponle un dominio con https al panel y vuelve a guardar la llave |
| El formulario no llega a n8n | Usa la URL de producción del webhook (no la de prueba), con el flujo activo y CORS con tu dominio |
| La página "no cambió" después de publicar | Recarga sin caché. Si `comprobar` dice ✅, lo publicado es lo nuevo |
| Quiero regresar a como estaba | Skill regresar |
