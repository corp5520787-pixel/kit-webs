// color.mjs — que el texto SIEMPRE se lea, con el color de marca que sea.
//
// El dueño escoge su color (un naranja, un amarillo). Si encima va texto blanco, a veces no se lee: el blanco sobre
// naranja #FF6B3D da 2.9:1, y el mínimo para texto normal es 4.5:1 (WCAG). Aquí se calcula, no se adivina:
//   --sobre-primario   blanco o tinta, el que más se lea sobre el color principal
//   --primario-texto   el color principal oscurecido lo justo para usarlo como texto sobre el fondo
const hexARgb = h => { const x = h.replace('#', ''); return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16), b: parseInt(x.slice(4, 6), 16) }; };
const rgbAHex = ({ r, g, b }) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();

export function luminancia(hex) {
  const { r, g, b } = hexARgb(hex);
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contraste(a, b) {
  const x = luminancia(a), y = luminancia(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function mezcla(a, b, t) {
  const x = hexARgb(a), y = hexARgb(b);
  return rgbAHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}

// Blanco o tinta: el que tenga MÁS contraste con TODOS los colores de fondo dados (por ejemplo, un degradado).
export function textoSobre(fondos, tinta = '#14141A') {
  const peor = c => Math.min(...fondos.map(f => contraste(c, f)));
  return peor('#FFFFFF') >= peor(tinta) ? '#FFFFFF' : tinta;
}

// El color de marca, oscurecido (o aclarado) lo mínimo para llegar a 4.5:1 sobre el fondo.
export function legibleSobre(color, fondo, tinta = '#14141A', minimo = 4.5) {
  if (contraste(color, fondo) >= minimo) return color.toUpperCase();
  const hacia = luminancia(fondo) > 0.5 ? tinta : '#FFFFFF';
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mezcla(color, hacia, t);
    if (contraste(c, fondo) >= minimo) return c;
  }
  return hacia;
}

const distancia = (a, b) => { const x = hexARgb(a), y = hexARgb(b); return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b); };

// El "escenario" (bloque con degradado de la marca) lleva texto encima: se escoge blanco o tinta, y se ajustan los
// colores del degradado lo MÍNIMO para que todo el texto llegue a 4.5:1. Gana la opción que menos cambia la marca.
export function escenario(primario, secundario, tinta = '#14141A') {
  const opciones = ['#FFFFFF', tinta].map(texto => {
    // 5.2 y no 4.5: el brillo que gira encima del degradado lo aclara un poco; así queda margen.
    const a = legibleSobre(primario, texto, tinta, 5.2), b = legibleSobre(secundario, texto, tinta, 5.2);
    return { texto, a, b, cambio: distancia(a, primario) + distancia(b, secundario) };
  });
  return opciones.sort((x, y) => x.cambio - y.cambio)[0];
}

// Regresa { tokens, avisos }. Los avisos dicen cuando un color de la marca se tuvo que ajustar para poder leerse.
export function tokensDeColor(marca) {
  const primario = marca.primario.toUpperCase();
  const secundario = (marca.secundario || primario).toUpperCase();
  const tinta = marca.tinta || '#14141A';
  const fondo = marca.fondo || '#FFFFFF';
  const sobrePrimario = textoSobre([primario], tinta);
  const botonPrimario = legibleSobre(primario, sobrePrimario, tinta);
  const sobreSecundario = textoSobre([secundario], tinta);
  const esc = escenario(primario, secundario, tinta);
  const avisos = [];
  if (botonPrimario !== primario) avisos.push(`El color principal ${primario} no se lee bien con texto encima: en los botones se usa ${botonPrimario} (un poco más ${sobrePrimario === '#FFFFFF' ? 'oscuro' : 'claro'}).`);
  if (esc.a !== primario || esc.b !== secundario) avisos.push(`El degradado de los escenarios se ajustó a ${esc.a} → ${esc.b} para que el texto se lea.`);
  return {
    avisos,
    tokens: {
      '--sobre-primario': sobrePrimario,
      '--primario-boton': botonPrimario,
      '--sobre-secundario': sobreSecundario,
      '--secundario-boton': legibleSobre(secundario, sobreSecundario, tinta),
      '--escenario-a': esc.a,
      '--escenario-b': esc.b,
      '--sobre-escenario': esc.texto,
      '--primario-texto': legibleSobre(primario, fondo, tinta),
      '--secundario-texto': legibleSobre(secundario, fondo, tinta),
    },
  };
}
