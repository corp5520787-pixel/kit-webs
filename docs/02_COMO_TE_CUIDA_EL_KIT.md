# Cómo te cuida el kit

## Antes de publicar: revisiones que sí revisan

- **`./kit.cmd revisar`** abre cada página en Chrome, como celular, y hace 43 comprobaciones. Entre ellas:
  - que el texto se lea (contraste, también sobre degradados);
  - que con el teclado se vea dónde estás;
  - que lo que se toca sea de buen tamaño;
  - que tus datos sean los mismos en todos lados;
  - que el teléfono del formulario acepte 22 países;
  - que no haya enlaces rotos;
  - que Google entienda tu negocio;
  - que no pese de más;
  - y te avisa si algo tiene "cara de IA" (emojis como íconos, frases genéricas).
- **`./kit.cmd ancho`** recorre la página en 12 tamaños de pantalla, de un celular chico a una pantalla grande, con las
  animaciones corriendo y con el menú abierto. Revisa que nada se salga por los lados, que nada se corte y que ningún
  botón se parta en dos líneas.
- **`./kit.cmd velocidad`** mide con la herramienta de Google (Lighthouse) tres veces y toma la mediana.
- **`./kit.cmd rompe`** comprueba que las revisiones funcionen: rompe el sitio de ejemplo 54 veces, una cosa a la vez, y
  cada revisión tiene que cazar la suya. Una revisión que solo dice "todo bien" no sirve.

## Al publicar: red de seguridad

1. **Preparar:** se construye sin pendientes, se revisa todo y se arma un paquete con la huella de cada archivo. El
   paquete se guarda.
2. **Subir:** al sitio que diste de alta, y a ningún otro (lo cuida un candado).
3. **Comprobar:** se descarga lo que sirve tu dominio y se compara archivo por archivo contra el paquete. También se
   revisan https, el certificado, la página de error y la caché. **Hasta que esto sale bien, no está publicado.**
4. **Regresar:** si algo sale mal, se vuelve a subir el paquete anterior, exacto, y se comprueba.

## Candados técnicos (no solo advertencias)

- **Hostinger:** el asistente NO puede:
  - comprar (dominios, servidores, planes) ni tocar tus métodos de pago;
  - borrar sitios, bases de datos ni registros del DNS;
  - reinstalar o apagar tu servidor;
  - cambiar los nameservers de tu dominio;
  - publicar en un sitio que no sea el tuyo del kit.

  Si de verdad hace falta algo así, lo haces tú en hPanel.
- **EasyPanel:** el asistente solo entra por una puerta que:
  - solo toca proyectos que se llamen `sitio-…`;
  - se niega con cualquier cosa que suene a n8n o a una base de datos;
  - no sabe borrar nada.
- **Tus llaves:** la de EasyPanel se pega en una página que solo existe en tu computadora y se guarda en `.llaves/`
  (que nunca se comparte). El asistente tiene prohibido leerla. Hostinger ni siquiera necesita llave.

## Tus datos, en un solo lugar

Teléfono, WhatsApp, correo, dirección, horarios, precios y colores viven en `negocio.json`. Si cambias tu WhatsApp, se
cambia en un lugar y queda bien en todo el sitio.

## Lo que el kit NO hace por ti

- Inventar testimonios, cifras o precios: eso lo das tú.
- Comprar o renovar tu dominio o tu hosting.
- Revisar el aviso de privacidad como abogado: la plantilla trae lo que pide la ley mexicana de 2025, pero que la vea
  un abogado.
