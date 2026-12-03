# Herramientas

Todas se corren desde la carpeta del kit con **`./kit.cmd <herramienta>`**: la misma orden en Mac y en Windows.
- La primera vez, `./kit.cmd` baja el motor del kit (Node oficial de nodejs.org, versión fija, con su huella SHA-256
  revisada) dentro de `.node/`. No hay que instalar nada.
- Solo hace falta Chrome (o Edge).
- `./kit.cmd listo` dice si todo está preparado.

| Herramienta | Para qué |
|---|---|
| Orden | Para qué |
|---|---|
| `./kit.cmd listo` | ¿Está preparado el kit? (motor, navegador, versión) |
| `./kit.cmd nuevo <nombre>` | Crea un sitio nuevo desde la plantilla |
| `./kit.cmd construir <sitio> [--borrador]` | Genera el sitio listo para publicar en `salida/` |
| `./kit.cmd vista <sitio>` | Lo abre en tu compu |
| `./kit.cmd revisar <sitio> [--vivo]` | 43 comprobaciones por página, en Chrome |
| `./kit.cmd ancho <sitio> [--vivo]` | 12 pantallas: nada se sale, nada se corta, menú abierto y "menos movimiento" |
| `./kit.cmd capturar <sitio> [--vivo]` | Fotos para mirar |
| `./kit.cmd velocidad <sitio> [--vivo]` | Lighthouse 3 veces (mediana), con el píxel bloqueado |
| `./kit.cmd publicar preparar\|subir\|comprobar\|historial\|regresar <sitio>` | Publicar con red de seguridad |
| `./kit.cmd easypanel quien\|preparar\|desplegar\|dominio\|estado <sitio>` | La puerta (con candados) a EasyPanel |
| `./kit.cmd poner-llave easypanel` · `./kit.cmd poner-llave revisar easypanel` | Guardar y probar la llave sin chat |
| `./kit.cmd rompe` | Prueba de que los verificadores cazan lo que dicen cazar |
| `./kit.cmd candado` | El candado que Claude Code y Codex corren antes de cada llamada a Hostinger (no es para el dueño) |
| `lib/` | Piezas compartidas (la puerta `kit.mjs`, el motor `trae_node.ps1`, navegador, servidor local, imágenes, tipografías, colores, zip) |
