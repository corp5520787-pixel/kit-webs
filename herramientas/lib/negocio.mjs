// negocio.mjs — lee negocio.json, la ÚNICA fuente de los datos del negocio.
//
// Por qué una sola fuente: un link de calendario estaba en tres lugares de una página y se cambió en uno.
// Aquí el teléfono, el WhatsApp, la dirección y los horarios se escriben UNA vez y el sitio entero los toma de ahí.
import { join } from 'node:path';
import { leeJson } from './util.mjs';

const DIAS = {
  lunes: 'Monday', martes: 'Tuesday', miercoles: 'Wednesday', jueves: 'Thursday',
  viernes: 'Friday', sabado: 'Saturday', domingo: 'Sunday',
};
const ORDEN_DIAS = Object.keys(DIAS);
const BONITO = { lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles', jueves: 'Jueves', viernes: 'Viernes', sabado: 'Sábado', domingo: 'Domingo' };
const sinAcentos = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

function textoDeDias(dias) {
  const idx = dias.map(d => ORDEN_DIAS.indexOf(sinAcentos(d))).sort((a, b) => a - b);
  const seguidos = idx.length > 2 && idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (idx.length === 7) return 'Todos los días';
  if (seguidos) return `${BONITO[ORDEN_DIAS[idx[0]]]} a ${BONITO[ORDEN_DIAS[idx.at(-1)]].toLowerCase()}`;
  return idx.map((v, i) => i === 0 ? BONITO[ORDEN_DIAS[v]] : BONITO[ORDEN_DIAS[v]].toLowerCase()).join(', ').replace(/, ([^,]+)$/, ' y $1');
}

const hora = h => { const [a, b] = String(h).split(':'); return `${Number(a)}:${b}`; };

export function cargaNegocio(carpetaSitio) {
  const ruta = join(carpetaSitio, 'negocio.json');
  const n = leeJson(ruta);
  const errores = [];
  const avisos = [];

  if (!n.nombre) errores.push('negocio.json: falta "nombre".');
  if (!n.dominio) errores.push('negocio.json: falta "dominio" (por ejemplo "https://minegocio.com"; si todavía no hay, "PENDIENTE").');
  else if (n.dominio !== 'PENDIENTE' && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/?$/i.test(n.dominio)) {
    errores.push(`negocio.json: "dominio" tiene que ser solo la dirección con https y sin ruta, por ejemplo "https://minegocio.com". Dice "${n.dominio}".`);
  }
  if (!n.marca?.primario || !/^#[0-9a-f]{6}$/i.test(n.marca.primario)) errores.push('negocio.json: "marca.primario" tiene que ser un color como "#FF6B3D".');
  for (const c of ['secundario', 'tinta', 'fondo']) {
    if (n.marca?.[c] && !/^#[0-9a-f]{6}$/i.test(n.marca[c])) errores.push(`negocio.json: "marca.${c}" tiene que ser un color como "#0E0E12".`);
  }
  if (n.whatsapp && n.whatsapp !== 'PENDIENTE' && !/^\d{10,15}$/.test(String(n.whatsapp))) {
    errores.push(`negocio.json: "whatsapp" van solo números con lada de país, sin + ni espacios (México: 52 y los 10 dígitos, por ejemplo 5215512345678 o 525512345678). Dice "${n.whatsapp}".`);
  }

  const dominio = (n.dominio || 'PENDIENTE').replace(/\/$/, '');
  const base = n.ruta_base || '/';
  const v = { ...n, dominio };
  v.anio = String(new Date().getFullYear());
  v.dominio_host = dominio === 'PENDIENTE' ? 'PENDIENTE' : new URL(dominio).host;
  v.idioma = n.idioma || 'es-MX';
  v.idioma_corto = v.idioma.split('-')[0];
  v.locale_social = v.idioma.replace('-', '_');
  if (n.whatsapp) {
    v.whatsapp_link = `https://wa.me/${n.whatsapp}` + (n.mensaje_whatsapp ? `?text=${encodeURIComponent(n.mensaje_whatsapp)}` : '');
  }
  // La única acción de la página puede ser escribir por WhatsApp: "llamado": { "enlace": "whatsapp" } arma el enlace con
  // el número de "whatsapp" (una sola fuente: el wa.me nunca se escribe a mano en negocio.json ni en las páginas).
  if (n.llamado && String(n.llamado.enlace || '').trim().toLowerCase() === 'whatsapp') {
    v.llamado = { ...n.llamado, enlace: v.whatsapp_link || 'PENDIENTE' };
  }
  if (n.telefono) v.telefono_link = n.telefono === 'PENDIENTE' ? 'tel:PENDIENTE' : 'tel:' + String(n.telefono).replace(/[^\d+]/g, '');
  if (n.correo) v.correo_link = 'mailto:' + n.correo;
  if (n.direccion) {
    const d = n.direccion;
    v.direccion_completa = [d.calle, d.colonia, [d.cp, d.ciudad].filter(Boolean).join(' '), d.estado].filter(Boolean).join(', ');
    v.mapa_link = n.mapa || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(n.nombre + ', ' + v.direccion_completa)}`;
  }
  if (Array.isArray(n.horario) && n.horario.length) {
    for (const h of n.horario) {
      for (const d of h.dias || []) if (!DIAS[sinAcentos(d)]) errores.push(`negocio.json: el día "${d}" de "horario" no lo conozco (usa lunes, martes, miércoles…).`);
      if (!/^\d{1,2}:\d{2}$/.test(h.abre || '') || !/^\d{1,2}:\d{2}$/.test(h.cierra || '')) {
        errores.push('negocio.json: cada horario lleva "abre" y "cierra" como "09:00".');
      }
    }
    if (!errores.length) {
      v.horario_texto = n.horario.map(h => {
        const todoElDia = h.abre === '00:00' && (h.cierra === '23:59' || h.cierra === '24:00');
        return `${textoDeDias(h.dias)} ${todoElDia ? 'abierto las 24 horas' : `de ${hora(h.abre)} a ${hora(h.cierra)}`}`;
      }).join(' · ');
    }
  }
  // Lo que dice el aviso de privacidad sobre medición sale de lo que de verdad tiene el sitio (negocio.json → medicion).
  const herramientas = [n.medicion?.pixel_meta && 'el píxel de Meta (Facebook e Instagram)', n.medicion?.google_analytics && 'Google Analytics'].filter(Boolean);
  v.medicion_texto = herramientas.length
    ? `Este sitio usa ${herramientas.join(' y ')} para medir cuántas personas lo visitan y si nuestros anuncios funcionan. ` +
      'Estas herramientas recaban datos de navegación (las páginas que ves, tu tipo de dispositivo y de dónde llegaste) mediante cookies. ' +
      'Puedes borrarlas o bloquearlas desde la configuración de tu navegador; el sitio seguirá funcionando.'
    : 'Este sitio no usa cookies de publicidad ni herramientas de rastreo de terceros.';
  if (n.legal) v.legal = { ...n.legal, correo_privacidad: n.legal.correo_privacidad || n.correo };
  if (!n.descripcion) avisos.push('negocio.json: falta "descripcion" (la que sale en Google). Se usará la frase.');
  if (!n.legal?.responsable || !n.legal?.domicilio) {
    avisos.push('negocio.json: faltan "legal.responsable" y "legal.domicilio". El aviso de privacidad los necesita para publicarse.');
  }
  return { n, v, dominio, base, errores, avisos, ruta };
}

// Los datos estructurados que Google lee para entender qué es el negocio (schema.org en JSON-LD).
// Google pide el teléfono "con el código del país". Si negocio.json no lo trae, se pone según el país de la dirección.
const LADAS = { MX: '52', US: '1', CA: '1', CO: '57', AR: '54', CL: '56', PE: '51', EC: '593', GT: '502', SV: '503', HN: '504',
  NI: '505', CR: '506', PA: '507', DO: '1', PR: '1', BO: '591', PY: '595', UY: '598', VE: '58', ES: '34' };
export function telefonoInternacional(telefono, pais = 'MX') {
  const t = String(telefono || '').trim();
  if (!t || /PENDIENTE/.test(t)) return '';
  const digitos = t.replace(/\D/g, '');
  if (t.startsWith('+')) return '+' + digitos;
  const lada = LADAS[String(pais || 'MX').toUpperCase()];
  if (!lada) return '+' + digitos;
  // Ya trae la lada aunque sin "+" (por ejemplo "52 55 1234 5678"): no se pone dos veces.
  if (digitos.startsWith(lada) && digitos.length > 10) return '+' + digitos;
  return `+${lada}${digitos}`;
}

export function datosEstructurados(n, v, { imagenSocial, logo }) {
  const dominio = v.dominio;
  const negocio = {
    '@type': n.tipo_schema || 'LocalBusiness',
    '@id': dominio + '/#negocio',
    name: n.nombre,
    url: dominio + '/',
  };
  if (n.descripcion || n.frase) negocio.description = n.descripcion || n.frase;
  if (n.telefono) negocio.telephone = telefonoInternacional(n.telefono, n.direccion?.pais);
  if (n.correo) negocio.email = n.correo;
  if (imagenSocial) negocio.image = [imagenSocial];
  if (logo) negocio.logo = logo;
  if (n.rango_precios) negocio.priceRange = n.rango_precios;
  if (n.direccion) {
    const d = n.direccion;
    negocio.address = {
      '@type': 'PostalAddress',
      streetAddress: [d.calle, d.colonia].filter(Boolean).join(', '),
      addressLocality: d.ciudad, addressRegion: d.estado, postalCode: d.cp, addressCountry: d.pais || 'MX',
    };
  }
  // Coordenadas (Google pide al menos 5 decimales): de "ubicacion": { "lat": 19.432608, "lng": -99.133209 }.
  const lat = Number(n.ubicacion?.lat), lng = Number(n.ubicacion?.lng);
  if (n.ubicacion && Number.isFinite(lat) && Number.isFinite(lng) && n.ubicacion.lat !== '' && n.ubicacion.lng !== '') {
    negocio.geo = { '@type': 'GeoCoordinates', latitude: lat, longitude: lng };
  }
  if (Array.isArray(n.horario)) {
    negocio.openingHoursSpecification = n.horario.map(h => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: (h.dias || []).map(d => DIAS[sinAcentos(d)]).filter(Boolean),
      opens: h.abre, closes: h.cierra === '24:00' ? '23:59' : h.cierra,
    }));
  }
  const redes = Object.values(n.redes || {}).filter(u => /^https:\/\//.test(u));
  if (redes.length) negocio.sameAs = redes;
  const sitio = {
    '@type': 'WebSite', '@id': dominio + '/#sitio', url: dominio + '/', name: n.nombre,
    inLanguage: v.idioma, publisher: { '@id': dominio + '/#negocio' },
  };
  return { '@context': 'https://schema.org', '@graph': [negocio, sitio] };
}
