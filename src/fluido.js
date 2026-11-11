// Componentes WebGL: el titular que se funde/glitchea y la barra de metal líquido.
// Ambos usan el MISMO shader (fluido.frag.glsl, portado de spotseek): un uniform decide el modo.
//
// Estructura:
//   crearLienzo(canvas)  → compila el shader y sabe dibujar un fotograma (bajo nivel)
//   crearTitular(texto)  → <div> con canvas + <h1> accesible; animaciones de entrada/morph/ráfaga
//   crearBarra()         → barra de progreso de metal líquido
// Si WebGL2 no existe, los dos caen a una versión CSS (nada se rompe).
import { textoASdf } from './sdf.js';
import { faseMorph, faseEntrada, faseRafaga, tamanoPalabra } from './animacion.js';

const FONT_PX = 120; // tamaño con el que se genera el SDF (se escala al dibujar)
let tintaEnCache = null;
function tinta() {
  // El shader recibe sRGB directamente para coincidir con el texto y los bordes de CSS.
  if (!tintaEnCache) {
    const hexadecimal = getComputedStyle(document.documentElement).getPropertyValue('--tinta').trim();
    tintaEnCache = [1, 3, 5].map((i) => parseInt(hexadecimal.slice(i, i + 2), 16) / 255);
    tintaEnCache.push(1);
  }
  return tintaEnCache;
}
const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ───────────────────────── Bajo nivel ─────────────────────────

// Un triángulo gigante que cubre todo el canvas, sin buffers: los vértices salen de gl_VertexID.
// El fragment shader ya descarta lo que queda fuera de su rectángulo (u.rect).
const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

let fragEnCache = null;
const cargarFrag = () => (fragEnCache ??= fetch('fluido.frag.glsl').then((r) => {
  if (!r.ok) throw new Error(`No se pudo cargar el shader (${r.status})`);
  return r.text();
}));

function compilar(gl, tipo, fuente) {
  const sh = gl.createShader(tipo);
  gl.shaderSource(sh, fuente);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader sin compilar');
  return sh;
}

function textura(gl, unidad, sdf) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unidad);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); // filas de 1 byte por píxel: sin relleno
  if (sdf) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, sdf.w, sdf.h, 0, gl.RED, gl.UNSIGNED_BYTE, sdf.data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export async function crearLienzo(canvas) { // exportada para poder medir el coste del shader aparte
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) throw new Error('WebGL2 no disponible');
  const programa = gl.createProgram();
  gl.attachShader(programa, compilar(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(programa, compilar(gl, gl.FRAGMENT_SHADER, await cargarFrag()));
  gl.linkProgram(programa);
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(programa));
  // El shader declara «uniform U u;» (una struct): cada campo se llama «u.rect», «u.view»…
  const loc = {};
  for (const n of ['rect', 'view', 'a_fit', 'b_fit', 'p0', 'p1', 'ink']) loc[n] = gl.getUniformLocation(programa, `u.${n}`);
  const texA = gl.getUniformLocation(programa, 'tex_a');
  const texB = gl.getUniformLocation(programa, 'tex_b');
  let texturas = [textura(gl, 0, null), textura(gl, 1, null)];

  return {
    subir(i, sdf) { // i = 0 → palabra A, 1 → palabra B
      gl.deleteTexture(texturas[i]);
      texturas[i] = textura(gl, i, sdf);
    },
    intercambiar() { // tras un morph, la B pasa a ser la A
      texturas = [texturas[1], texturas[0]];
    },
    dibujar(u) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(programa);
      for (const n of Object.keys(loc)) gl.uniform4fv(loc[n], u[n]);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texturas[0]); gl.uniform1i(texA, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texturas[1]); gl.uniform1i(texB, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    limpiar() { // pastilla vacía: no se dibuja nada (el borde y el fondo los pone CSS)
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    liberar() {
      texturas.forEach((t) => gl.deleteTexture(t));
      gl.deleteProgram(programa);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

// ───────────────────────── Titular ─────────────────────────

const sdfCache = new Map();
const sdfDe = (texto) => {
  if (!sdfCache.has(texto)) sdfCache.set(texto, textoASdf(texto, { fontPx: FONT_PX }));
  return sdfCache.get(texto);
};
// Una «palabra» = el SDF de un texto + su tipo de tamaño. Cada palabra conserva SU tamaño durante un morph.
const palabra = (texto, grande, max) => ({ ...sdfDe(texto), grande, max });

// El titular es UN SOLO elemento para toda la app: cada pantalla lo coloca en su sitio y le pide `cambiar(...)`.
// Así, al cambiar de pantalla el mismo canvas funde la palabra vieja en la nueva (no se crea otro desde cero).
//   grande: true → puede llenar el ancho (inicio y cliente). false → tope bajo (la auditoría necesita sitio).
export function crearTitular(texto, { rafagas = false, grande = false, max = 0 } = {}) {
  const el = document.createElement('div');
  el.className = 'titular-wrap';
  // El <h1> real (para lectores de pantalla y por si falla WebGL); el canvas es solo dibujo.
  const h1 = document.createElement('h1');
  h1.className = 'sr';
  h1.textContent = texto.replace(/\n/g, ' ');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  el.append(h1, canvas);

  const lineas = texto.split('\n').length;
  el.style.minHeight = `${lineas * 0.8 * (max || Math.min(168, innerWidth * 0.13 + 56))}px`; // reserva hueco: sin saltos

  const e = {
    vivo: true, listo: false, lienzo: null, A: null, B: null, anim: null, raf: 0, temporizador: 0,
    ratio: Math.min(window.devicePixelRatio || 1, 2), ancho: 0, ultimoFrame: 0, lentos: 0,
    t0: performance.now(), fase: { morph: 0, wob: 0, glitch: 0 },
    texto, grande, rafagas, max, // el estado «deseado»: lo que debe mostrarse (aunque aún no haya canvas)
  };

  const cambiarTema = () => {
    tintaEnCache = null;
    pintar();
  };
  document.addEventListener('tema-cambiado', cambiarTema);
  let ro = null;
  function respaldoCss(error) {
    canvas.dataset.estado = `css: ${error?.message || error}`;
    canvas.remove();
    h1.className = 'titular'; // vuelve la versión de texto con el glitch de CSS
    el.style.minHeight = '';
  }

  // Medidas. Cada palabra tiene SU tamaño de letra (kA, kB) y el shader lo admite por separado (p1.x y p1.y).
  function disposicion() {
    const medir = (s) => {
      const F = tamanoPalabra(e.ancho, innerHeight, { anchoEm: s.ancho / FONT_PX, altoEm: s.alto / FONT_PX, grande: s.grande, max: s.max });
      return { F, k: (F / FONT_PX) * e.ratio }; // k = píxeles reales por texel
    };
    const a = medir(e.A);
    const b = medir(e.B);
    // Alineamos las dos palabras por la línea base: arriba se reserva el mayor «alzado» (tildes), ya en píxeles.
    const H = Math.max(e.A.alzado * a.k, e.B.alzado * b.k);
    const caja = (s, k) => [-s.pad * k, H - (s.alzado + s.pad) * k, s.w * k, s.h * k];
    const goteo = (F) => F * 0.2; // hueco extra por debajo para el goteo
    return {
      kA: a.k, kB: b.k, aFit: caja(e.A, a.k), bFit: caja(e.B, b.k),
      // El canvas mide lo que la más alta de las dos; el hueco que ocupa en la página, solo lo de la palabra NUEVA:
      // así lo de debajo (formulario, lista) sube o baja con suavidad durante el morph, sin saltos al final.
      altoCanvas: (H + Math.max(e.A.alto * a.k, e.B.alto * b.k)) / e.ratio + goteo(Math.max(a.F, b.F)),
      altoDestino: (e.B.alzado * b.k + e.B.alto * b.k) / e.ratio + goteo(b.F),
    };
  }

  function relayout() {
    if (!e.listo || !el.clientWidth) return;
    e.ancho = el.clientWidth;
    const d = disposicion();
    canvas.width = Math.round(e.ancho * e.ratio);
    canvas.height = Math.round(d.altoCanvas * e.ratio);
    canvas.style.width = `${e.ancho}px`;
    canvas.style.height = `${d.altoCanvas}px`;
    el.style.minHeight = '';
    el.style.height = `${d.altoDestino}px`; // CSS la anima (transition: height)
    pintar();
  }

  function pintar(ahora = performance.now()) {
    if (!e.listo || !canvas.width) return;
    const d = disposicion();
    const f = e.fase;
    e.lienzo.dibujar({
      rect: [0, 0, canvas.width, canvas.height],
      view: [canvas.width, canvas.height, e.ratio, 1],
      a_fit: d.aFit,
      b_fit: d.bFit,
      p0: [(ahora - e.t0) / 1000, f.morph, f.wob, f.glitch],
      p1: [d.kA, d.kB, 0, 0], // modo 0 = titular; p1.x / p1.y = píxeles por texel de la palabra A / B
      ink: tinta(),
    });
  }

  function bucle(ahora) {
    e.raf = 0;
    if (!e.vivo || !e.listo) return;
    const a = e.anim;
    if (a) {
      const f = a.fn(ahora - a.t0);
      if (f.fin) {
        if (a.tipo === 'morph') { terminarMorph(); relayout(); } // el canvas se ajusta a la palabra nueva
        e.anim = null;
        e.fase = { morph: 0, wob: 0, glitch: 0 };
      } else {
        e.fase = f;
      }
      // Calidad adaptativa: si los fotogramas tardan mucho, se baja la resolución de dibujo.
      if (e.ultimoFrame) {
        e.lentos = ahora - e.ultimoFrame > 50 ? e.lentos + 1 : 0;
        if (e.lentos > 8 && e.ratio > 0.55) { e.ratio *= 0.75; e.lentos = 0; relayout(); }
      }
      e.ultimoFrame = e.anim ? ahora : 0;
    }
    pintar(ahora);
    if (e.anim) e.raf = requestAnimationFrame(bucle);
  }
  const pedirFrame = () => { if (!e.raf) e.raf = requestAnimationFrame(bucle); };

  function empezar(tipo, fn) {
    if (e.anim?.tipo === 'morph') terminarMorph();
    e.anim = { tipo, fn, t0: performance.now() };
    pedirFrame();
  }

  function terminarMorph() {
    e.lienzo.intercambiar();
    e.A = e.B;
  }

  // Ráfagas de glitch espaciadas al azar (solo si se pidieron y el usuario no quiere movimiento reducido).
  function programarRafaga() {
    e.temporizador = setTimeout(() => {
      if (!e.vivo || !e.rafagas) return;
      // Sin ventana visible/enfocada o con movimiento reducido no se anima (se sigue reprogramando, es barato).
      if (!e.anim && !document.hidden && document.hasFocus() && !reducido()) empezar('rafaga', faseRafaga);
      programarRafaga();
    }, 1800 + Math.random() * 2800);
  }
  function fijarRafagas() {
    clearTimeout(e.temporizador);
    if (e.rafagas && e.listo && e.vivo && !reducido()) programarRafaga();
  }

  async function iniciar() {
    try {
      await document.fonts.load(`400 ${FONT_PX}px Anton`); // sin la fuente cargada el SDF saldría con otra
      const lienzo = await crearLienzo(canvas);
      if (!e.vivo) { lienzo.liberar(); return; }
      e.lienzo = lienzo;
      e.B = palabra(e.texto, e.grande, e.max); // «texto» y «grande» pueden haber cambiado mientras cargaba
      e.A = e.B;
      lienzo.subir(0, e.A);
      lienzo.subir(1, e.B);
      e.listo = true;
      canvas.dataset.estado = 'ok';
      ro = new ResizeObserver(() => { if (el.clientWidth && el.clientWidth !== e.ancho) relayout(); });
      ro.observe(el);
      relayout();
      if (!reducido()) empezar('entrada', (ms) => faseEntrada(ms));
      fijarRafagas();
    } catch (err) {
      respaldoCss(err);
    }
  }
  iniciar();

  return {
    el,
    // Transforma el titular en otra palabra con un morph líquido (p. ej. «ELIGE UNA PÁGINA.» → «AUDITANDO» → «NOTA C»).
    // Opciones: rafagas (true/false: activa o apaga las ráfagas de glitch) y grande (tipo de tamaño de la palabra nueva).
    cambiar(nuevo, { rafagas: r, grande: g } = {}) {
      if (r !== undefined) e.rafagas = r;
      if (g !== undefined) e.grande = g;
      h1.textContent = nuevo.replace(/\n/g, ' ');
      const igual = nuevo === e.texto && e.listo && e.grande === e.B.grande;
      e.texto = nuevo;
      if (!e.listo) return; // aún no hay canvas: iniciar() leerá e.texto cuando esté listo
      fijarRafagas();
      if (igual) return;
      // Si había un fundido a medias se cierra AQUÍ y se vacía e.anim: `empezar` también cierra el fundido en curso,
      // y hacerlo dos veces intercambiaba las texturas otra vez y el titular acababa en la palabra vieja.
      if (e.anim?.tipo === 'morph') { terminarMorph(); e.anim = null; }
      e.B = palabra(nuevo, e.grande, e.max);
      e.lienzo.subir(1, e.B);
      relayout();
      if (reducido()) { terminarMorph(); e.fase = { morph: 0, wob: 0, glitch: 0 }; relayout(); }
      else empezar('morph', (ms) => faseMorph(ms));
    },
    // Tras mover el elemento a otra pantalla: vuelve a medir y a pintar.
    refrescar() { relayout(); },
    destruir() {
      document.removeEventListener('tema-cambiado', cambiarTema);
      e.vivo = false;
      cancelAnimationFrame(e.raf);
      clearTimeout(e.temporizador);
      ro?.disconnect();
      e.lienzo?.liberar();
    },
  };
}

// ───────────────────────── Barra de metal líquido ─────────────────────────

export function crearBarra({ alto = 64 } = {}) {
  const el = document.createElement('div');
  el.className = 'progreso';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  el.append(canvas);

  const e = {
    vivo: true, listo: false, lienzo: null, raf: 0, ratio: Math.min(window.devicePixelRatio || 1, 1.5),
    t0: performance.now(), ultimo: 0, objetivo: 0, llenado: 0, activo: 0, cierre: 0, splash: 0,
    // 'lote' = anima; 'fin' = termina lleno (cierre 1); 'parado' = quieto donde estaba (cancelar/fallo). Reposo = parado + vacia, SIN bucle.
    modo: 'parado', vacia: true,
  };
  const cambiarTema = () => {
    tintaEnCache = null;
    if (e.lienzo) pintar(performance.now());
  };
  document.addEventListener('tema-cambiado', cambiarTema);
  let ro = null;
  let relleno = null; // respaldo CSS
  const ratioRelleno = () => `${Math.round(e.llenado * 100)}%`;

  function respaldoCss(error) {
    canvas.dataset.estado = `css: ${error?.message || error}`;
    canvas.remove();
    relleno = document.createElement('i');
    el.append(relleno);
  }

  function dimensionar() {
    const w = el.clientWidth;
    if (!w) return;
    canvas.width = Math.round(w * e.ratio);
    canvas.height = Math.round(alto * e.ratio);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${alto}px`;
    pintar(performance.now());
  }

  function pintar(ahora) {
    if (!e.listo || !canvas.width) return;
    // Vacía = nunca arrancó, o se paró sin progreso (cancelar/fallo al 0 %): pastilla sin metal.
    if (e.vacia || (e.modo === 'parado' && e.llenado < 0.005 && e.activo < 0.02)) { e.lienzo.limpiar(); return; }
    const t = (ahora - e.t0) / 1000;
    e.lienzo.dibujar({
      rect: [0, 0, canvas.width, canvas.height],
      view: [canvas.width, canvas.height, e.ratio, 1],
      a_fit: [1, 0, 0, 0], // un «par» que envía datos (la web)
      b_fit: [0, 0, 0, 0],
      p0: [t, e.llenado, (t * 0.45) % 1, e.activo], // tiempo, llenado, fase de gotas, actividad
      p1: [e.splash, e.activo, 1, e.cierre], // el cierre gradual evita un salto al desaparecer la fuente
      ink: tinta(),
    });
  }

  function bucle(ahora) {
    e.raf = 0;
    if (!e.vivo || !e.listo) return;
    const dt = Math.min(0.1, e.ultimo ? (ahora - e.ultimo) / 1000 : 0.016);
    e.ultimo = ahora;
    // Suavizado exponencial independiente de los fps: el llenado persigue al objetivo.
    e.llenado += (e.objetivo - e.llenado) * (1 - Math.exp(-dt * 5));
    e.splash *= Math.exp(-dt * 3);
    const meta = { activo: e.modo === 'lote' ? 1 : 0, cierre: e.modo === 'fin' ? 1 : 0 };
    // Compartir el ritmo hace que la fuente se apague mientras el hueco se llena (fin) o se vacía (parado).
    e.activo += (meta.activo - e.activo) * (1 - Math.exp(-dt * 4));
    e.cierre += (meta.cierre - e.cierre) * (1 - Math.exp(-dt * 4));
    pintar(ahora);
    const quieto = e.modo !== 'lote' && Math.abs(e.cierre - (e.modo === 'fin' ? 1 : 0)) < 0.005 && e.activo < 0.01 && Math.abs(e.objetivo - e.llenado) < 0.002 && e.splash < 0.01;
    if (quieto) { e.activo = 0; e.cierre = e.modo === 'fin' ? 1 : 0; e.llenado = e.objetivo; e.ultimo = 0; pintar(ahora); }
    else e.raf = requestAnimationFrame(bucle);
  }
  const pedirFrame = () => { if (!e.raf && !reducido()) e.raf = requestAnimationFrame(bucle); };

  (async () => {
    try {
      const lienzo = await crearLienzo(canvas);
      if (!e.vivo) { lienzo.liberar(); return; }
      e.lienzo = lienzo;
      e.listo = true;
      canvas.dataset.estado = 'ok';
      ro = new ResizeObserver(dimensionar);
      ro.observe(el);
      dimensionar(); // un solo fotograma: en reposo no hay bucle; empieza con fijar()
    } catch (err) {
      respaldoCss(err);
      if (relleno) relleno.style.width = ratioRelleno();
    }
  })();

  return {
    el,
    // frac: 0..1. Un avance provoca una pequeña salpicadura (salpicar=false para el avance continuo estimado).
    fijar(frac, salpicar = true) {
      e.modo = 'lote'; e.vacia = false; // arranca (o continúa) la animación del lote
      if (salpicar && frac > e.objetivo) e.splash = 1;
      e.objetivo = Math.min(1, Math.max(0, frac));
      if (relleno) { e.llenado = e.objetivo; relleno.style.width = ratioRelleno(); }
      if (reducido()) { e.llenado = e.objetivo; pintar(performance.now()); }
      e.ultimo = 0;
      pedirFrame();
    },
    // Para sin llenar (cancelar o fallo): se apaga la fuente y la barra vuelve a reposo del todo.
    detener() {
      e.modo = 'parado';
      if (relleno) return;
      if (reducido()) { e.llenado = e.objetivo; e.activo = 0; e.cierre = 0; pintar(performance.now()); }
      e.ultimo = 0;
      pedirFrame();
    },
    terminar() {
      e.objetivo = 1;
      e.modo = 'fin'; e.vacia = false;
      if (relleno) { e.llenado = 1; relleno.style.width = '100%'; }
      if (reducido()) { e.llenado = 1; e.activo = 0; e.cierre = 1; pintar(performance.now()); }
      pedirFrame();
    },
    destruir() {
      document.removeEventListener('tema-cambiado', cambiarTema);
      e.vivo = false;
      cancelAnimationFrame(e.raf);
      ro?.disconnect();
      e.lienzo?.liberar();
    },
  };
}
