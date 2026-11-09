// Lógica pura (sin DOM): formato de pesos.
const UNIDADES = ['B', 'KB', 'MB', 'GB'];

export function formatearPeso(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  let valor = bytes, i = 0;
  while (valor >= 1024 && i < UNIDADES.length - 1) { valor /= 1024; i++; }
  const texto = i === 0 ? String(valor) : valor.toFixed(valor >= 100 ? 0 : 1).replace('.', ',');
  return `${texto} ${UNIDADES[i]}`;
}
