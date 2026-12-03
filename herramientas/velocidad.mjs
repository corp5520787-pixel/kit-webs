#!/usr/bin/env node
// velocidad.mjs — qué tan rápido carga el sitio en un celular, medido con Lighthouse (la herramienta de Google).
//
//   ./kit.cmd velocidad <sitio>            lo construido, servido en tu compu
//   ./kit.cmd velocidad <sitio> --vivo     lo publicado (además pide a Google los datos de visitas reales)
//
// La primera vez baja Lighthouse (unos segundos). Usa tu propio Chrome, sin ventana.
//
// Dos trampas que ya nos mordieron, resueltas aquí:
//   1. Medir ensucia el píxel: cada medición cuenta como una visita en Meta. Por eso se bloquea Facebook, Google
//      Analytics y Tag Manager DOS veces (en Lighthouse y en el propio Chrome), y al final se revisa que de verdad no
//      haya salido nada. ("*www.facebook.com*" con asteriscos NO bloqueaba: se usa sin asteriscos.)
//   2. Una sola corrida engaña: el puntaje varía de una vez a otra (una dio 4.1 s, tres bien hechas daban 2 s).
//      Por eso se corre 3 veces y se da la mediana.
import { spawn } from 'node:child_process';

// Se espera a Lighthouse SIN bloquear: el servidor local de este mismo programa tiene que poder contestarle.
// (Con spawnSync se trababan los dos: Lighthouse pedía la página y el servidor no podía responder.)
function corre(cmd, args, opciones) {
  return new Promise(si => {
    const p = spawn(cmd, args, opciones);
    let stdout = '', stderr = '';
    p.stdout?.on('data', d => { stdout += d; });
    p.stderr?.on('data', d => { stderr += d; });
    const reloj = setTimeout(() => { p.kill(); stderr += '\n(se tardó más de 4 minutos)'; }, 240000);
    p.on('close', status => { clearTimeout(reloj); si({ status, stdout, stderr }); });
    p.on('error', e => { clearTimeout(reloj); si({ status: 1, stdout, stderr: String(e.message) }); });
  });
}
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buscarNavegador } from './lib/navegador.mjs';
import { servir } from './lib/servidor.mjs';
import { argumentos, carpetaDelSitio, leeJson } from './lib/util.mjs';

const LIGHTHOUSE = 'lighthouse@13.5.0';
const BLOQUEADOS = ['facebook.com', 'facebook.net', 'googletagmanager.com', 'google-analytics.com', 'doubleclick.net'];
const { opciones, sueltos } = argumentos();
const veces = Math.max(1, Math.min(5, Number(opciones.veces) || 3));
const mediana = xs => { const o = [...xs].sort((a, b) => a - b); return o[Math.floor(o.length / 2)]; };

let carpeta;
try { carpeta = carpetaDelSitio(sueltos[0]); } catch (e) { console.error('❌ ' + e.message); process.exit(2); }
const negocio = leeJson(join(carpeta, 'negocio.json'));
const chrome = buscarNavegador();
if (!chrome) { console.error('❌ No encontré Chrome ni Edge.'); process.exit(2); }

let srv = null, url;
if (opciones.vivo) url = negocio.dominio.replace(/\/$/, '') + '/';
else { srv = await servir(join(carpeta, 'salida')); url = srv.url + '/'; }

const reglas = BLOQUEADOS.map(d => `MAP *.${d} ~NOTFOUND,MAP ${d} ~NOTFOUND`).join(',');
const corridas = [];
const ensuciaron = new Set();
const tmp = mkdtempSync(join(tmpdir(), 'velocidad-'));
try {
  console.log(`\nMidiendo ${url} en celular, ${veces} veces (Lighthouse ${LIGHTHOUSE.split('@')[1]})…`);
  for (let i = 1; i <= veces; i++) {
    const salida = join(tmp, `lh-${i}.json`);
    const args = ['-y', LIGHTHOUSE, url,
      '--quiet', '--output=json', `--output-path=${salida}`,
      '--only-categories=performance,accessibility,best-practices,seo',
      ...BLOQUEADOS.map(d => `--blocked-url-patterns=${d}`),
      // Las comillas simples de adentro son necesarias: sin ellas, Chrome parte las reglas en los espacios.
      `--chrome-flags=--headless=new --host-resolver-rules='${reglas}'`,
    ];
    const opcionesRun = { env: { ...process.env, CHROME_PATH: chrome } };
    // En Windows, npx es un .cmd y Node exige shell para correrlo: hay que entrecomillar a mano.
    const r = process.platform === 'win32'
      ? await corre('npx.cmd', args.map(x => /[\s"]/.test(x) ? `"${x.replace(/"/g, '\\"')}"` : x), { ...opcionesRun, shell: true })
      : await corre('npx', args, opcionesRun);
    if (r.status !== 0) { console.error(`❌ Lighthouse falló en la corrida ${i}:\n${(r.stderr || r.stdout || '').slice(-600)}`); process.exit(1); }
    const lh = JSON.parse(readFileSync(salida, 'utf8'));
    const a = lh.audits;
    corridas.push({
      rendimiento: Math.round(lh.categories.performance.score * 100),
      accesibilidad: Math.round(lh.categories.accessibility.score * 100),
      practicas: Math.round(lh.categories['best-practices'].score * 100),
      seo: Math.round(lh.categories.seo.score * 100),
      lcp: a['largest-contentful-paint'].numericValue / 1000,
      cls: a['cumulative-layout-shift'].numericValue,
      tbt: a['total-blocking-time'].numericValue,
    });
    for (const req of a['network-requests']?.details?.items || []) {
      if (BLOQUEADOS.some(d => req.url.includes(d)) && req.statusCode > 0) ensuciaron.add(new URL(req.url).host);
    }
    process.stdout.write(`   corrida ${i}: rendimiento ${corridas.at(-1).rendimiento}\n`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
  if (srv) await srv.cerrar();
}

const m = k => mediana(corridas.map(c => c[k]));
const juicio = (v, bueno, malo) => v <= bueno ? '✅' : v <= malo ? '⚠️ ' : '❌';
console.log(`\nResultado (mediana de ${veces}), celular simulado:`);
console.log(`   Rendimiento ${m('rendimiento')} · Accesibilidad ${m('accesibilidad')} · Buenas prácticas ${m('practicas')} · SEO ${m('seo')}`);
console.log(`   ${juicio(m('lcp'), 2.5, 4)} Lo principal aparece en ${m('lcp').toFixed(1)} s   (bueno: 2.5 s o menos)`);
console.log(`   ${juicio(m('cls'), 0.1, 0.25)} Saltos de la página: ${m('cls').toFixed(3)}   (bueno: 0.1 o menos)`);
console.log(`   ${juicio(m('tbt'), 200, 600)} Tiempo bloqueado: ${Math.round(m('tbt'))} ms   (bueno: 200 ms o menos)`);
if (!opciones.vivo) console.log('   (En tu compu no hay compresión ni CDN: lo publicado suele salir igual o mejor.)');
if (m('seo') < 90 && (negocio.indexar === false || !negocio.dominio || negocio.dominio === 'PENDIENTE')) {
  console.log('   (El SEO sale bajo porque el sitio todavía le pide a Google que NO entre: sin dominio definitivo o con\n' +
    '    "indexar": false. Es lo correcto en un borrador o en un subdominio de prueba; sube solo al poner el dominio.)');
}
if (ensuciaron.size) console.log(`\n⚠️  Salieron peticiones a ${[...ensuciaron].join(', ')} a pesar del bloqueo: revisa la medición de ese día.`);
else console.log('\n✅ Ninguna medición salió hacia Meta ni Google (el píxel quedó limpio).');

if (opciones.vivo) {
  try {
    const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?strategy=mobile&url=${encodeURIComponent(url)}`);
    const d = await r.json();
    const real = d.loadingExperience?.metrics;
    if (r.status === 429) console.log('\nDatos de visitas reales: Google no dio cuota por ahora (inténtalo más tarde).');
    else if (real && Object.keys(real).length) {
      const v = k => real[k]?.percentile;
      console.log('\nDatos de visitas REALES de Chrome (últimos 28 días, percentil 75):');
      if (v('LARGEST_CONTENTFUL_PAINT_MS')) console.log(`   LCP ${(v('LARGEST_CONTENTFUL_PAINT_MS') / 1000).toFixed(1)} s`);
      if (v('INTERACTION_TO_NEXT_PAINT')) console.log(`   INP ${v('INTERACTION_TO_NEXT_PAINT')} ms`);
      if (v('CUMULATIVE_LAYOUT_SHIFT_SCORE') != null) console.log(`   CLS ${(v('CUMULATIVE_LAYOUT_SHIFT_SCORE') / 100).toFixed(2)}`);
    } else console.log('\nDatos de visitas reales: todavía no hay suficientes visitas para que Google los tenga.');
  } catch { console.log('\nDatos de visitas reales: no pude preguntarle a Google.'); }
}
