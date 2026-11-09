export const TEMAS = ['claro', 'oscuro', 'sistema'];
// Pura: tema base de un ajuste. 'sistema' (o un valor raro) sigue prefers-color-scheme.
export function resolverTema(ajuste, sistemaOscuro) {
  if (ajuste === 'claro' || ajuste === 'oscuro') return ajuste;
  return sistemaOscuro ? 'oscuro' : 'claro';
}
