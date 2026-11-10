// Genera un SDF (campo de distancia con signo) de un texto, que es lo que lee el shader.
//
// Idea: un SDF guarda en cada píxel «a qué distancia está el borde de la letra». Con eso el
// shader puede mezclar dos palabras (fundir una en otra) y engordar o deformar el trazo sin
// perder nitidez, cosa imposible con una imagen normal.
//
// Convención del shader (fluido.frag.glsl, función word()):
//   v = 0.5  → justo en el borde de la letra
//   v > 0.5  → dentro de la letra     v < 0.5 → fuera
//   distancia en texels = (v - 0.5) * 2 * SPREAD
// Por eso alrededor del texto hace falta un margen («pad») de SPREAD texels: ahí vive la
// información de «fuera». Algoritmo de distancia: Felzenszwalb (el mismo de la librería tiny-sdf).

export const SPREAD = 32;
const INF = 1e20;

// Transformada de distancia euclídea en 1D, in situ sobre `grid` (cuadrados de distancia).
function edt1d(grid, offset, stride, length, f, v, z) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = grid[offset];
  for (let q = 1, k = 0, s = 0; q < length; q++) {
    f[q] = grid[offset + q * stride];
    const q2 = q * q;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < length; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    const qr = q - r;
    grid[offset + q * stride] = f[r] + qr * qr;
  }
}

// En 2D basta aplicar la 1D a todas las columnas y luego a todas las filas.
function edt(grid, w, h) {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const v = new Uint16Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
}

// FUNCIÓN PURA (la que se prueba en test/sdf.test.js): de una imagen de transparencia
// (0..255 por píxel, w×h) a los bytes del SDF con la convención de arriba.
export function alfaASdf(alfa, w, h, spread = SPREAD) {
  const fuera = new Float64Array(w * h);
  const dentro = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = alfa[i] / 255;
    if (a === 1) { fuera[i] = 0; dentro[i] = INF; }
    else if (a === 0) { fuera[i] = INF; dentro[i] = 0; }
    else {
      // Píxel de borde (antialias): la transparencia refina la posición real del borde.
      const d = 0.5 - a;
      fuera[i] = d > 0 ? d * d : 0;
      dentro[i] = d < 0 ? d * d : 0;
    }
  }
  edt(fuera, w, h);
  edt(dentro, w, h);
  const bytes = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const d = Math.sqrt(fuera[i]) - Math.sqrt(dentro[i]); // > 0 fuera, < 0 dentro
    const v = 0.5 - d / (2 * spread);
    bytes[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
  }
  return bytes;
}

// Solo navegador: pinta el texto en un canvas 2D y lo convierte en SDF.
// Admite varias líneas con «\n». Devuelve los bytes y las medidas que necesita el layout.
export function textoASdf(texto, { fontPx = 120, fuente = 'Anton', spread = SPREAD } = {}) {
  const lineas = String(texto).split('\n');
  const pad = spread;
  const medir = document.createElement('canvas').getContext('2d');
  medir.font = `400 ${fontPx}px ${fuente}`;
  const altoMayus = medir.measureText('H').actualBoundingBoxAscent;
  // Interlineado: un hueco base entre líneas MÁS lo que sobresalen las tildes de las líneas de abajo (Á, É…),
  // para que la tilde de una línea no se meta en la letra de la línea de arriba.
  const tildesAbajo = lineas.slice(1).map((l) => Math.max(0, medir.measureText(l).actualBoundingBoxAscent - altoMayus));
  const interlinea = altoMayus * 1.12 + Math.max(0, ...tildesAbajo);
  const ancho = Math.ceil(Math.max(...lineas.map((l) => medir.measureText(l).width)));
  const alto = Math.ceil(altoMayus + (lineas.length - 1) * interlinea + fontPx * 0.02);
  // Las tildes de las mayúsculas (Á, É, Ó…) sobresalen por encima de la altura de las capitales. Si no
  // se reserva ese hueco arriba, se recortan. `alzado` = cuánto sobresale la primera línea (0 si no hay tildes).
  const alzado = Math.ceil(Math.max(0, medir.measureText(lineas[0]).actualBoundingBoxAscent - altoMayus));
  const w = ancho + pad * 2;
  const h = alzado + alto + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `400 ${fontPx}px ${fuente}`;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  lineas.forEach((l, i) => ctx.fillText(l, pad, pad + alzado + altoMayus + i * interlinea));

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const alfa = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alfa[i] = rgba[i * 4 + 3];
  // `alto` es solo el bloque de capitales; la textura mide alzado + alto + 2·pad de alto.
  return { data: alfaASdf(alfa, w, h, spread), w, h, pad, ancho, alto, alzado, fontPx };
}
