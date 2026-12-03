/* sitio.js — el movimiento, el menú y el formulario. Sin librerías.
 *
 * Los datos (WhatsApp, a dónde va el formulario, si hay píxel) llegan en window.SITIO, que el constructor arma desde
 * negocio.json. Aquí no se escribe ningún teléfono ni ninguna dirección: una sola fuente.
 *
 * Reglas que vienen de errores reales:
 *   - El teléfono se valida con manga ancha: un formulario rechazó durante dos meses a 13 de 22 países por una
 *     validación demasiado estricta. Aquí basta con 8 a 15 dígitos (el verificador lo prueba con 22 países).
 *   - Si alguien pidió "menos movimiento", nada se anima.
 *   - Nada se anima de lado: en el celular se sale la página por la derecha.
 *   - El 3D (data-3d) solo inclina, gira y sube: nunca mueve algo de lado, y con "menos movimiento" no corre.
 */
(function () {
  'use strict';
  var S = window.SITIO || {};
  var raiz = document.documentElement;
  window.SITIO_LISTO = true;
  raiz.classList.add('js');
  var quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  function evento(nombre, datos) {
    try { if (S.pixel && window.fbq) window.fbq('track', nombre, datos || {}); } catch (e) { /* la medición nunca rompe la página */ }
  }

  /* ---------- menú del celular ---------- */
  var boton = document.querySelector('[data-menu-boton]');
  var menu = document.getElementById('menu');
  function cierraMenu() {
    if (!boton || !menu) return;
    boton.setAttribute('aria-expanded', 'false');
    boton.setAttribute('aria-label', 'Abrir menú');
    menu.classList.remove('abierto');
    document.body.classList.remove('menu-abierto');
  }
  if (boton && menu) {
    boton.addEventListener('click', function () {
      var abrir = boton.getAttribute('aria-expanded') !== 'true';
      boton.setAttribute('aria-expanded', String(abrir));
      boton.setAttribute('aria-label', abrir ? 'Cerrar menú' : 'Abrir menú');
      menu.classList.toggle('abierto', abrir);
      document.body.classList.toggle('menu-abierto', abrir);
      if (abrir) { var primero = menu.querySelector('a'); if (primero) primero.focus(); }
    });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) cierraMenu(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('abierto')) { cierraMenu(); boton.focus(); } });
    window.addEventListener('resize', function () { if (window.innerWidth >= 900) cierraMenu(); });
  }

  /* ---------- títulos que entran palabra por palabra ---------- */
  $$('[data-palabras]').forEach(function (el) {
    if (quieto) return;
    var i = 0;
    var envuelve = function (nodo) {
      Array.prototype.slice.call(nodo.childNodes).forEach(function (hijo) {
        if (hijo.nodeType === 3) {
          var frag = document.createDocumentFragment();
          hijo.textContent.split(/(\s+)/).forEach(function (pedazo) {
            if (!pedazo) return;
            if (/^\s+$/.test(pedazo)) { frag.appendChild(document.createTextNode(pedazo)); return; }
            var s = document.createElement('span');
            s.className = 'palabra';
            s.style.setProperty('--i', i++);
            s.textContent = pedazo;
            frag.appendChild(s);
          });
          hijo.parentNode.replaceChild(frag, hijo);
        } else if (hijo.nodeType === 1) {
          // Un pedazo con degradado (.resaltado) se anima ENTERO: partirlo en palabras rompe el degradado del texto.
          if (hijo.matches('.resaltado, [data-entero]')) { hijo.classList.add('palabra'); hijo.style.setProperty('--i', i++); }
          else envuelve(hijo);
        }
      });
    };
    envuelve(el);
  });

  /* ---------- aparecer al bajar ---------- */
  var aparecen = $$('[data-aparece], [data-palabras]');
  if (quieto || !('IntersectionObserver' in window)) {
    aparecen.forEach(function (el) { el.classList.add('visible'); });
  } else {
    var observador = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('visible'); observador.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    aparecen.forEach(function (el) { observador.observe(el); });
  }

  /* ---------- números que cuentan (el número real ya está en el HTML: sin JS se ve igual) ---------- */
  if (!quieto && 'IntersectionObserver' in window) {
    var cuenta = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        if (!en.isIntersecting) return;
        cuenta.unobserve(en.target);
        var el = en.target;
        var final = parseFloat(el.getAttribute('data-cuenta'));
        var texto = el.textContent;
        if (!isFinite(final)) return;
        var inicio = null;
        var paso = function (t) {
          if (inicio === null) inicio = t;
          var p = Math.min(1, (t - inicio) / 1400);
          var v = Math.round(final * (1 - Math.pow(1 - p, 3)));
          el.textContent = texto.replace(String(final), v.toLocaleString('es-MX'));
          if (p < 1) requestAnimationFrame(paso); else el.textContent = texto;
        };
        requestAnimationFrame(paso);
      });
    }, { threshold: 0.4 });
    $$('[data-cuenta]').forEach(function (el) { cuenta.observe(el); });
  }

  /* ---------- 3D con medida (data-3d): ver la sección 21 de sitio.css ---------- */
  if (!quieto) {
    var giran = $$('[data-3d="girar"]');
    var capas = $$('[data-3d="capas"]');
    var vueltas = $$('[data-3d="vuelta"]').map(function (el) {
      // Todo lo que tenga data-desde (y los textos de la vuelta) se enciende en su momento: "actual" mientras le toca
      // y "pasado" cuando ya pasó. Se agrupan por su papá: cada grupo lleva su propia cuenta.
      var papas = [], grupos = [];
      $$('.vuelta-textos > *, [data-desde]', el).forEach(function (t) {
        var i = papas.indexOf(t.parentNode);
        if (i < 0) { papas.push(t.parentNode); grupos.push([]); i = grupos.length - 1; }
        grupos[i].push(t);
      });
      // data-hasta="0.6" en .vuelta-fotos: la vuelta de las fotos termina ahí (lo demás de la sección sigue después).
      var caja = el.querySelector('.vuelta-fotos');
      var fin = caja ? parseFloat(caja.getAttribute('data-hasta')) : NaN;
      return { el: el, fotos: $$('.vuelta-fotos img', el), grupos: grupos, fin: fin > 0 && fin <= 1 ? fin : 1, va: -1 };
    });
    if (giran.length || capas.length || vueltas.length) {
      var pendiente = false;
      var pinta = function () {
        pendiente = false;
        var alto = window.innerHeight || 1;
        giran.forEach(function (el) {
          var r = el.getBoundingClientRect();
          // 1 = todavía abajo de la pantalla, 0 = ya a la mitad: se endereza mientras sube.
          var k = Math.max(0, Math.min(1, (r.top + r.height / 2 - alto / 2) / (alto / 2 + r.height / 2)));
          el.style.setProperty('--rx', (k * 18).toFixed(2) + 'deg');
          el.style.setProperty('--ry', (k * -12).toFixed(2) + 'deg');
          el.style.setProperty('--esc', (1 - k * 0.1).toFixed(3));
        });
        vueltas.forEach(function (v) {
          var r = v.el.getBoundingClientRect();
          var recorrido = Math.max(1, r.height - alto);
          var p = Math.max(0, Math.min(1, -r.top / recorrido));      // 0 al llegar, 1 al terminar la sección
          v.el.style.setProperty('--avance', p.toFixed(3));           // para que el diseño acompañe la vuelta
          var i = Math.round(Math.min(1, p / v.fin) * (v.fotos.length - 1));
          if (i !== v.va && v.fotos.length) {
            if (v.va >= 0 && v.fotos[v.va]) v.fotos[v.va].classList.remove('actual');
            v.fotos[i].classList.add('actual');
            v.va = i;
          }
          v.grupos.forEach(function (g) {
            g.forEach(function (t, k) {
              var desde = parseFloat(t.getAttribute('data-desde'));
              if (!isFinite(desde)) desde = k / g.length;
              var hasta = k + 1 < g.length ? parseFloat(g[k + 1].getAttribute('data-desde')) : 1.01;
              if (!isFinite(hasta)) hasta = (k + 1) / g.length;
              t.classList.toggle('actual', p >= desde && p < hasta);
              t.classList.toggle('pasado', p >= hasta);
            });
          });
        });
        capas.forEach(function (bloque) {
          var r = bloque.getBoundingClientRect();
          var p = (r.top + r.height / 2 - alto / 2) / alto;
          Array.prototype.forEach.call(bloque.children, function (hijo, i) {
            var v = parseFloat(hijo.getAttribute('data-profundidad')) || (i + 1) * 0.06;
            hijo.style.setProperty('--py', (p * v * 100).toFixed(1) + 'px');
          });
        });
      };
      // Las fotos de la vuelta se piden antes de llegar (perezosas, una vuelta llegaría con huecos).
      if ('IntersectionObserver' in window && vueltas.length) {
        var antes = new IntersectionObserver(function (entradas) {
          entradas.forEach(function (en) {
            if (!en.isIntersecting) return;
            $$('img[loading="lazy"]', en.target).forEach(function (img) { img.loading = 'eager'; });
            antes.unobserve(en.target);
          });
        }, { rootMargin: '150% 0px' });
        vueltas.forEach(function (v) { antes.observe(v.el); });
      }
      var pide = function () { if (!pendiente) { pendiente = true; requestAnimationFrame(pinta); } };
      window.addEventListener('scroll', pide, { passive: true });
      window.addEventListener('resize', pide);
      pinta();
    }
    if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      $$('[data-3d="inclinar"], [data-3d="profundidad"]').forEach(function (el) {
        var foto = el.getAttribute('data-3d') === 'profundidad';
        var max = foto ? 14 : 10;
        el.addEventListener('pointermove', function (e) {
          var r = el.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
          el.style.setProperty('--iy', ((x - 0.5) * max).toFixed(2) + 'deg');
          el.style.setProperty('--ix', ((y - 0.5) * -max).toFixed(2) + 'deg');
          if (foto) {
            el.style.setProperty('--lx', (x * 100).toFixed(1) + '%');
            el.style.setProperty('--ly', (y * 100).toFixed(1) + '%');
            el.style.setProperty('--brillo', '1');
            el.style.setProperty('--zoom', '1.03');
          }
        });
        el.addEventListener('pointerleave', function () {
          el.style.setProperty('--iy', '0deg'); el.style.setProperty('--ix', '0deg');
          if (foto) { el.style.setProperty('--brillo', '0'); el.style.setProperty('--zoom', '1'); }
        });
      });
    }
  }

  /* ---------- franja que se mueve: botón de pausa ---------- */
  $$('[data-pausa]').forEach(function (b) {
    var franja = b.closest('.franja');
    b.addEventListener('click', function () {
      var pausada = franja.classList.toggle('pausada');
      b.setAttribute('aria-pressed', String(pausada));
      b.textContent = pausada ? 'Reanudar' : 'Pausar';
    });
  });

  /* ---------- clics a WhatsApp (se miden como "Contact" si hay píxel) ---------- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="wa.me/"]');
    if (a) evento('Contact', { content_name: 'WhatsApp' });
  });

  /* ---------- el formulario ---------- */
  var SITIO_FORM = {
    // 8 a 15 dígitos (con lada o sin ella), con espacios, guiones, puntos, paréntesis y + permitidos.
    validaTelefono: function (texto) {
      var t = String(texto || '').trim();
      if (!/^\+?[\d\s().\-]+$/.test(t)) return false;
      var digitos = t.replace(/\D/g, '');
      return digitos.length >= 8 && digitos.length <= 15;
    },
    validaCorreo: function (texto) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(texto || '').trim()); },
  };
  window.SITIO_FORM = SITIO_FORM;
  var abierto = Date.now();

  function marca(campo, mensaje) {
    var caja = campo.closest('.campo');
    var error = caja && caja.querySelector('.error');
    campo.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
    if (error) error.textContent = mensaje || '';
  }

  function mensajeWhatsApp(datos, form) {
    var lineas = [form.getAttribute('data-saludo') || 'Hola, me interesa recibir información.'];
    $$('input, select, textarea', form).forEach(function (c) {
      if (!c.name || c.closest('[data-trampa]') || !datos[c.name]) return;
      var etiqueta = form.querySelector('label[for="' + c.id + '"]');
      lineas.push((etiqueta ? etiqueta.textContent.replace(/\s*\*?\s*$/, '') : c.name) + ': ' + datos[c.name]);
    });
    return lineas.join('\n');
  }

  $$('form[data-formulario]').forEach(function (form) {
    var estado = form.querySelector('.estado-formulario');
    var enviar = form.querySelector('[type="submit"]');
    form.setAttribute('novalidate', '');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var trampa = form.querySelector('[data-trampa] input');
      // Un robot llena el campo escondido o manda en menos de 3 segundos: se le dice "listo" y no se manda nada.
      if ((trampa && trampa.value) || Date.now() - abierto < 3000) { form.reset(); if (estado) estado.textContent = '¡Listo!'; return; }

      var bien = true;
      $$('input, select, textarea', form).forEach(function (c) {
        if (c.closest('[data-trampa]') || c.type === 'hidden') return;
        var valor = (c.value || '').trim();
        var msg = '';
        if (c.required && !valor) msg = 'Este dato hace falta.';
        else if (valor && c.type === 'tel' && !SITIO_FORM.validaTelefono(valor)) msg = 'Revisa el número (con lada, de 8 a 15 dígitos).';
        else if (valor && c.type === 'email' && !SITIO_FORM.validaCorreo(valor)) msg = 'Revisa el correo.';
        marca(c, msg);
        if (msg && bien) { bien = false; c.focus(); }
      });
      if (!bien) { if (estado) { estado.dataset.tipo = 'error'; estado.textContent = 'Falta corregir algo arriba.'; } return; }

      var datos = {};
      new FormData(form).forEach(function (v, k) { if (!(trampa && k === trampa.name)) datos[k] = String(v).trim(); });
      var destino = (S.formulario && S.formulario.destino) || 'whatsapp';
      if (enviar) enviar.disabled = true;
      if (estado) { estado.dataset.tipo = ''; estado.textContent = 'Enviando…'; }

      if (destino === 'webhook' && S.formulario.webhook) {
        datos.pagina = location.href;
        datos.enviado = new Date().toISOString();
        fetch(S.formulario.webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            try { sessionStorage.setItem('formulario_enviado', '1'); } catch (x) {}
            location.href = '/gracias';
          })
          .catch(function () {
            if (enviar) enviar.disabled = false;
            if (estado) {
              estado.dataset.tipo = 'error';
              estado.innerHTML = 'No se pudo enviar. ' + (S.whatsapp ? '<a href="https://wa.me/' + S.whatsapp + '">Escríbenos por WhatsApp</a>.' : 'Inténtalo de nuevo en un momento.');
            }
          });
      } else if (S.whatsapp) {
        evento('Lead', { content_name: 'Formulario a WhatsApp' });
        location.href = 'https://wa.me/' + S.whatsapp + '?text=' + encodeURIComponent(mensajeWhatsApp(datos, form));
        if (enviar) setTimeout(function () { enviar.disabled = false; if (estado) estado.textContent = ''; }, 2500);
      } else {
        if (enviar) enviar.disabled = false;
        if (estado) { estado.dataset.tipo = 'error'; estado.textContent = 'Este formulario todavía no tiene a dónde llegar.'; }
      }
    });
  });

  /* ---------- página de gracias: el "Lead" se cuenta aquí, ya con la página cargada ---------- */
  if (document.body.hasAttribute('data-gracias')) {
    try {
      if (sessionStorage.getItem('formulario_enviado') === '1') {
        sessionStorage.removeItem('formulario_enviado');
        evento('Lead', { content_name: 'Formulario' });
      }
    } catch (x) {}
  }
})();
