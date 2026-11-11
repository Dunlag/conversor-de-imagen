// Tira ASCII de calidad: más calidad = glifos más densos y más detalle. Puro y determinista.
export const RAMPA = ' .:-=+*#%@';
// Ruido fijo por columna (0..1): la tira siempre «es la misma imagen», solo cambia su nivel.
const ruido = (i) => { const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453; return x - Math.floor(x); };
// nivel: 0..100 (puede ser fraccionario durante la transición). sinPerdida: tira llena y fija.
export function tiraCalidad(nivel, sinPerdida = false, ancho = 32) {
  const max = RAMPA.length - 1;
  if (sinPerdida) return RAMPA[max].repeat(ancho);
  const q = Math.min(100, Math.max(0, nivel)) / 100;
  let s = '';
  for (let i = 0; i < ancho; i++) {
    // el detalle (variación entre columnas) crece con q (a q=0 todo es espacio) y se apaga al acercarse a q=100: ahí, todo denso
    const v = q * max + (ruido(i) - 0.5) * 2 * max * 0.35 * Math.min(1, q * 2) * Math.min(1, (1 - q) * 10);
    s += RAMPA[Math.min(max, Math.max(0, Math.round(v)))];
  }
  return s;
}
