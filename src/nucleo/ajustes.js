// Lógica pura: ajustes por defecto y validación (espejo del contrato docs/api.md; el motor revalida).
export const FORMATOS = ['original', 'jpeg', 'png', 'webp'];
export const SI_EXISTE = ['renombrar', 'omitir', 'sobrescribir'];
export const MODOS = ['ninguna', 'porcentaje', 'ancho', 'alto', 'caja'];

export function ajustesPorDefecto() {
  return {
    formato: 'original', calidad: 80, sin_perdida: false, tamano_objetivo: null,
    redimension: { modo: 'ninguna' }, conservar_metadatos: false,
    salida: { carpeta: null, sufijo: '_min' }, si_existe: 'renombrar',
  };
}

const entero = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

// Devuelve una lista de errores en español (vacía = válido).
export function validarAjustes(a) {
  const e = [];
  if (!FORMATOS.includes(a.formato)) e.push('Formato de destino no válido.');
  if (!a.sin_perdida && !entero(a.calidad, 1, 100)) e.push('La calidad debe estar entre 1 y 100.');
  if (a.tamano_objetivo !== null && !entero(a.tamano_objetivo, 1, Number.MAX_SAFE_INTEGER)) e.push('El tamaño objetivo debe ser un número positivo.');
  const r = a.redimension ?? {};
  if (!MODOS.includes(r.modo)) e.push('Modo de redimensión no válido.');
  else if (r.modo === 'porcentaje' && !entero(r.valor, 1, 100)) e.push('El porcentaje debe estar entre 1 y 100.');
  else if ((r.modo === 'ancho' || r.modo === 'alto') && !entero(r.valor, 1, 100000)) e.push(`El ${r.modo} debe ser un número de píxeles positivo.`);
  else if (r.modo === 'caja' && !(entero(r.ancho, 1, 100000) && entero(r.alto, 1, 100000))) e.push('La caja necesita ancho y alto positivos.');
  if (!SI_EXISTE.includes(a.si_existe)) e.push('Opción «si existe» no válida.');
  const s = a.salida ?? {};
  if (typeof s.sufijo !== 'string' || /[\/\\]/.test(s.sufijo)) e.push('El sufijo no puede contener barras.');
  return e;
}
