@AGENTS.md

## Solo en Claude Code

- Las skills se llaman con `/` (por ejemplo `/publicar`), y también se activan solas cuando el dueño pide algo que
  cubren.
- `.mcp.json` trae el **conector en línea de Hostinger** (`hostinger`, en `mcp.hostinger.com`), **sin llaves**. Si la
  app pregunta si apruebas los servidores del proyecto, di que sí. El kit solo trae `hostinger`: si sale otro que no
  conoces, no lo apruebes y dile al dueño. Para conectarlo: `/mcp` → **hostinger** → **Authenticate** (se abre el
  navegador y el dueño entra con su cuenta).
- `.claude/settings.json` solo cuenta si la carpeta es **de confianza**. Si el dueño dice que cada orden le pide
  permiso, que vuelva a abrir la carpeta y acepte confiar en ella. Trae dos cosas que no se quitan:
  - los permisos de las herramientas del kit;
  - el candado de Hostinger (un hook que bloquea comprar, borrar y reinstalar).
- Para comandos que se quedan abiertos (por ejemplo `./kit.cmd vista`), córrelos en segundo plano.
- **La terminal regresa sola a la carpeta del kit** después de cada orden (así lo pide `.claude/settings.json`). Si el
  candado dice que no encuentra `./kit.cmd`, quedaste en otra carpeta: regresa con `cd "$CLAUDE_PROJECT_DIR"` y sigue.
