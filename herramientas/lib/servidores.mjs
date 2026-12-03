// servidores.mjs — la configuración del servidor para los dos caminos de publicación.
//
//   Camino hosting (Hostinger):  .htaccess   (Hostinger usa LiteSpeed, que lee .htaccess como Apache)
//   Camino EasyPanel (tu VPS):   nginx.conf + Dockerfile
//
// Las dos hacen lo mismo:
//   - https siempre;
//   - un solo nombre de dominio;
//   - direcciones limpias (/contacto, no /contacto.html);
//   - la página 404 propia;
//   - caché correcta: el HTML siempre fresco, y lo que lleva huella en el nombre, un año;
//   - encabezados de seguridad.
//
// Cicatriz de la caché: una foto nueva no se veía porque el navegador guardaba la vieja 7 días. Aquí cada archivo
// que cambia cambia de NOMBRE (lleva su huella), así que nunca se sirve uno viejo, y el HTML no se guarda nunca.

const ENCABEZADOS = [
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['X-Frame-Options', 'SAMEORIGIN'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
  ['Content-Security-Policy', "frame-ancestors 'self'; upgrade-insecure-requests"],
  ['Strict-Transport-Security', 'max-age=15552000'],
];
const CON_HUELLA = '\\.[0-9a-f]{8}\\.(css|js|webp|jpg|jpeg|png|svg|gif|avif|woff2)$';
const escapaRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function nombres(dominio) {
  if (!dominio || dominio === 'PENDIENTE') return null;
  const host = new URL(dominio).host.toLowerCase();
  const conWww = host.startsWith('www.');
  const sinWww = conWww ? host.slice(4) : host;
  // Un subdominio (tienda.minegocio.com) no lleva versión con www.
  const esRaiz = sinWww.split('.').length === 2 || /\.(com|org|net|gob|edu)\.[a-z]{2}$/.test(sinWww) && sinWww.split('.').length === 3;
  if (!esRaiz && !conWww) return { canonico: host, otro: null };
  return conWww ? { canonico: host, otro: sinWww } : { canonico: host, otro: 'www.' + host };
}

export function htaccess(dominio) {
  const n = nombres(dominio);
  const unNombre = n && n.otro ? `
  # 2. Un solo nombre: ${n.otro} → ${n.canonico}
  RewriteCond %{HTTP_HOST} ^${escapaRegex(n.otro)}$ [NC]
  RewriteRule ^ https://${n.canonico}%{REQUEST_URI} [R=301,L]
` : `
  # 2. (Sin regla de www: el dominio todavía no está definido o es un subdominio.)
`;
  return `# Lo genera el kit al construir. NO lo edites a mano: se pisa en la siguiente construcción.
# Si algo de aquí tiene que cambiar, se cambia en el kit (herramientas/lib/servidores.mjs).

Options -Indexes
DirectoryIndex index.html
ErrorDocument 404 /404.html
AddDefaultCharset utf-8
AddType application/manifest+json .webmanifest
AddType image/webp .webp
AddType image/avif .avif
AddType font/woff2 .woff2

<IfModule mod_rewrite.c>
  RewriteEngine On

  # 0. El paquete que se sube a Hostinger para publicar (site.zip) nunca se sirve a nadie.
  RewriteRule ^site\\.zip$ - [R=404,L]

  # 1. Siempre https
  RewriteCond %{HTTPS} !=on
  RewriteCond %{HTTP:X-Forwarded-Proto} !=https
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]
${unNombre}
  # 3. /index.html e /index → /   (las redirecciones van completas y con https: nunca regresan a http)
  RewriteCond %{THE_REQUEST} \\s/+((?:[^\\s?]*/)?)index(?:\\.html)?[\\s?] [NC]
  RewriteRule ^ https://%{HTTP_HOST}/%1 [R=301,L,NE]

  # 4. /contacto.html → /contacto
  RewriteCond %{THE_REQUEST} \\s/+([^\\s?]+?)\\.html[\\s?] [NC]
  RewriteRule ^ https://%{HTTP_HOST}/%1 [R=301,L,NE]

  # 5. /contacto → contacto.html (por dentro, sin que se note)
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteCond %{REQUEST_FILENAME}.html -f
  RewriteRule ^(.+?)/?$ $1.html [L]
</IfModule>

<IfModule mod_headers.c>
${ENCABEZADOS.map(([k, v]) => `  Header always set ${k} "${v}"`).join('\n')}

  <FilesMatch "\\.html$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
  <FilesMatch "${CON_HUELLA}">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
  <FilesMatch "^(robots\\.txt|sitemap\\.xml|manifest\\.webmanifest)$">
    Header set Cache-Control "public, max-age=3600"
  </FilesMatch>
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css text/javascript application/javascript application/json application/xml text/plain image/svg+xml application/manifest+json
</IfModule>
`;
}

export function nginxConf(dominio) {
  const n = nombres(dominio);
  const hdrs = ENCABEZADOS.map(([k, v]) => `    add_header ${k} "${v}" always;`).join('\n');
  return `# Lo genera el kit al construir. NO lo edites a mano: se pisa en la siguiente construcción.
# Corre dentro del contenedor de nginx. El https lo pone Traefik (EasyPanel) delante.
server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;
  charset utf-8;
  absolute_redirect off;
  server_tokens off;

  gzip on;
  gzip_types text/css text/javascript application/javascript application/json application/xml text/plain image/svg+xml application/manifest+json;
${n && n.otro ? `
  # Un solo nombre: ${n.otro} → ${n.canonico}
  if ($host = ${n.otro}) { return 301 https://${n.canonico}$request_uri; }
` : ''}
  # /index.html → /   y   /contacto.html → /contacto   (solo lo que pidió la persona, no los saltos internos)
  if ($request_uri ~ "^(.*/)index(\\.html)?(\\?.*)?$") { return 301 $1$3; }
  if ($request_uri ~ "^(/[^?]+)\\.html(\\?.*)?$") { return 301 $1$2; }

  error_page 404 /404.html;

  location = /404.html {
    internal;
    add_header Cache-Control "no-cache" always;
${hdrs}
  }

  location ~ /\\. { return 404; }

  location ~* ${CON_HUELLA} {
    add_header Cache-Control "public, max-age=31536000, immutable" always;
${hdrs}
    try_files $uri =404;
  }

  location / {
    add_header Cache-Control "no-cache" always;
${hdrs}
    try_files $uri $uri.html $uri/ =404;
  }
}
`;
}

export function dockerfile() {
  return `# Lo genera el kit. EasyPanel construye esta imagen y la sirve detrás de su https.
FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY sitio/ /usr/share/nginx/html/
EXPOSE 80
`;
}
