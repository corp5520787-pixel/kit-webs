# 🦧 Kit Sitios Web · Orangutan

Una carpeta que convierte a **Claude Code** o a **Codex** en quien construye, publica, mide y cuida tus sitios web.
Sitios que venden: rápidos, que se ven perfectos en el celular, con tu marca, que Google entiende y que se publican con
red de seguridad.

Funciona igual en **Claude Code** y en **Codex**, en **Mac** y en **Windows**.

---

## Lo que necesitas (una sola vez)

1. **Claude Code o Codex.**
   - Claude Code: la app de Claude, pestaña **Code**.
   - Codex: la app de ChatGPT, con **Codex** escogido arriba a la izquierda.
2. **Google Chrome** (o Microsoft Edge, que ya viene en Windows).
3. Para publicar, un lugar donde vivirá tu sitio (abajo, "Dónde se publica"). Puedes construir todo antes de
   comprarlo.

**No hay que instalar nada más.** La primera vez, el kit baja solo su motor (el Node oficial, con su huella revisada)
dentro de esta carpeta: menos de un minuto, sin instalador y sin contraseña.

## Cómo se abre

**En Claude Code:**
1. Pestaña **Code** → **Select folder** → escoge esta carpeta.
2. Si te pregunta si confías en la carpeta: **sí**. Es indispensable: sin eso, Claude Code no carga los permisos de las
   herramientas del kit ni el candado.
3. Si te pregunta si apruebas los servidores del proyecto (el conector de Hostinger): **sí**. No llevan llaves.

**En Codex:**
1. Arriba a la izquierda escoge **Codex**.
2. **Seleccionar proyecto → Crear un proyecto → Agregar carpetas** → escoge esta carpeta → **Crear proyecto**.
3. Si te pregunta si confías en el proyecto: **sí**. Es indispensable: así se cargan el conector de Hostinger, el
   candado del kit y la regla que deja correr las herramientas del kit. Después, cierra y vuelve a abrir la app.
4. Si Codex avisa que hay **hooks por revisar**, apruébalo (o escribe `/hooks`). Es el candado del kit: el que impide
   que la IA compre o borre algo en tu cuenta. Codex no lo activa hasta que tú lo apruebas.
5. En permisos, el recomendado es **"Aprobar por mí"**.
6. Cada acción en tu Hostinger pasa por la aprobación de Codex, además del candado. Buscar en Hostinger no se
   pregunta, porque no cambia nada.

## Tu primer mensaje

> Empecemos.

(o la skill: en Claude, `/empezar`; en Codex, `$empezar`)

El asistente:
- prepara el kit (la primera vez baja su motor, solo);
- te enseña el sitio de ejemplo funcionando;
- te pregunta qué quieres lograr;
- arma tu primer sitio contigo.

## Dónde se publica (dos caminos, tú escoges)

| | Camino hosting | Camino EasyPanel |
|---|---|---|
| Para quién | Quien no tiene servidor | Quien ya tiene un VPS con EasyPanel (por ejemplo, el de su n8n) |
| Qué se compra | Hosting web de Hostinger | Nada más: usas tu VPS |
| Cómo se conecta | El conector de Hostinger: entras con tu cuenta en el navegador (sin llaves) | Una llave de EasyPanel que pegas en una página de tu compu (nunca en el chat) |

Los links con descuento y el paso a paso están en **`docs/01_LOS_DOS_CAMINOS.md`**.

## Qué hay adentro

| | Qué es |
|---|---|
| `AGENTS.md` y `CLAUDE.md` | Las instrucciones del asistente (las mismas para Claude Code y Codex) |
| `.claude/skills/` y `.agents/skills/` | Las skills: empezar, nuevo-sitio, cambiar, revisar, publicar, dominio, seo, regresar, medir, formulario, estado y la biblia (iguales en las dos herramientas) |
| `kit.cmd` (y `kit`) | La puerta a las herramientas: el asistente las corre con `./kit.cmd <herramienta>`. Tú no tienes que usarla |
| `sitios/` | **Aquí viven tus sitios** (uno por carpeta) |
| `plantilla/` | El molde de un sitio nuevo |
| `ejemplo/academia-puente/` | Un sitio completo de ejemplo (negocio ficticio), para ver cómo se ve "perfecto" |
| `herramientas/` | Lo que construye, revisa, mide y publica |
| `docs/` | Los dos caminos, cómo te cuida el kit, problemas frecuentes |

## Lo que el kit te promete

- **Páginas que venden, no solo bonitas:** se escriben con el método de la lección de Rod (las 10 secciones y una sola
  acción) y los textos se revisan con sus 9 tips.
- **Nada se publica sin pasar las revisiones:** más de 150 en el ejemplo, en 12 tamaños de pantalla.
- **"Publicado" se comprueba** archivo por archivo contra lo que sirve tu dominio.
- **Siempre puedes regresar** a la versión anterior, exacta.
- **Tus llaves nunca pasan por el chat.**
- **El asistente no puede comprar ni borrar nada** en tu cuenta de Hostinger, ni tocar tu n8n: hay candados técnicos.
- **Tus datos (teléfono, precios, horarios) se escriben una sola vez.**

Versión en `VERSION` · cambios en `CHANGELOG.md`.
