export const TEMAS = ['claro', 'oscuro', 'sistema'];
// Pura: tema base de un ajuste. 'sistema' (o un valor raro) sigue prefers-color-scheme.
export function resolverTema(ajuste, sistemaOscuro) {
  if (ajuste === 'claro' || ajuste === 'oscuro') return ajuste;
  return sistemaOscuro ? 'oscuro' : 'claro';
}

// Pura: huella de lo que determina el tema pintado. Si no cambia, no se repinta (ni se relanza 'tema-cambiado').
// Las claves de colores se ordenan: el orden en que Rust las devuelva no debe contar como cambio.
export function huellaTema(ajuste, omarchy, sistemaOscuro) {
  const usaOmarchy = ajuste === 'sistema' && omarchy?.colores;
  if (!usaOmarchy) return `${ajuste}|${ajuste === 'sistema' ? sistemaOscuro : ''}`;
  const colores = Object.entries(omarchy.colores).sort(([a], [b]) => (a < b ? -1 : 1));
  return `${ajuste}|${omarchy.nombre}|${omarchy.modo}|${JSON.stringify(colores)}`;
}
