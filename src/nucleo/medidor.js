// Medidor segmentado del tamaño objetivo: escala logarítmica 1 KB … 10 MB en `n` segmentos. 0 si no hay valor.
export function segmentosEncendidos(kb, n = 12) {
  if (!(kb >= 1)) return 0;
  return Math.min(n, Math.max(1, Math.round((n * Math.log10(kb)) / 4)));
}
