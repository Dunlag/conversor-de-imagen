// Lógica pura (sin DOM): formato de pesos.
const UNIDADES = ['B', 'KB', 'MB', 'GB'];

export function formatearPeso(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  let valor = bytes, i = 0;
  while (valor >= 1024 && i < UNIDADES.length - 1) { valor /= 1024; i++; }
  const texto = i === 0 ? String(valor) : valor.toFixed(valor >= 100 ? 0 : 1).replace('.', ',');
  return `${texto} ${UNIDADES[i]}`;
}

// Anuncio para el lector de pantalla cuando cambia la lista.
export const textoLista = (n) => (n === 0 ? 'La lista está vacía.' : n === 1 ? '1 imagen en la lista.' : `${n} imágenes en la lista.`);

// Solo el nombre de archivo de una ruta (admite / y \): la ruta completa nunca debe ocupar la fila.
export const nombreArchivo = (ruta) => String(ruta ?? '').split(/[\\/]/).filter(Boolean).pop() ?? '';
