// Dimensiones resultantes de una redimensión (espejo del contrato: mantiene proporción; «caja» cabe dentro).
// Devuelve { escala, ancho, alto } o null si faltan datos. escala se limita a 0..1 solo para dibujar (`escalaDibujo`).
export function dimensionesResultantes(r, ancho, alto) {
  if (!(ancho > 0 && alto > 0) || !r) return null;
  let escala = 1;
  if (r.modo === 'porcentaje' && r.valor > 0) escala = r.valor / 100;
  else if (r.modo === 'ancho' && r.valor > 0) escala = r.valor / ancho;
  else if (r.modo === 'alto' && r.valor > 0) escala = r.valor / alto;
  else if (r.modo === 'caja' && (r.ancho > 0 || r.alto > 0)) escala = Math.min(r.ancho > 0 ? r.ancho / ancho : Infinity, r.alto > 0 ? r.alto / alto : Infinity);
  else if (r.modo !== 'ninguna') return null;
  return { escala, ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}
export const escalaDibujo = (escala) => Math.min(1, Math.max(0, escala));
