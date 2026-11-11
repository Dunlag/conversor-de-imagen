// Calidad 1..100 escrita a mano. Puro.
const MIN = 1, MAX = 100;
export const limitarCalidad = (n) => Math.min(MAX, Math.max(MIN, Math.round(n)));
// Texto del campo → entero 1..100 (con clamp), o null si está vacío o no es un número.
export function parsearCalidad(texto) {
  const t = String(texto ?? '').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? limitarCalidad(n) : null;
}
// ¿Lo escrito ya es una calidad válida tal cual (p. ej. «5», no «0» ni «150» ni «5.5»)? Sirve para mover el slider mientras se teclea.
export const esCalidadExacta = (texto) => { const v = parsearCalidad(texto); return v !== null && String(v) === String(texto).trim(); };
// Flechas ↑↓: ±1, con Shift ±10; siempre dentro del rango.
export const ajustarCalidad = (actual, delta) => limitarCalidad((Number.isFinite(actual) ? actual : MIN) + delta);
