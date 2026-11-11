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

// Errores con el id del campo que falla (null si es un grupo de radios o no hay un único campo): { mensaje, campo }.
export function erroresDeAjustes(a) {
  const e = [];
  const mal = (mensaje, campo = null) => e.push({ mensaje, campo });
  if (!FORMATOS.includes(a.formato)) mal('Formato de destino no válido.');
  if (!a.sin_perdida && !entero(a.calidad, 1, 100)) mal('La calidad debe estar entre 1 y 100.', 'calidad-n');
  if (a.tamano_objetivo !== null && !entero(a.tamano_objetivo, 1, Number.MAX_SAFE_INTEGER)) mal('El tamaño objetivo debe ser un número positivo.', 'objetivo');
  const r = a.redimension ?? {};
  if (!MODOS.includes(r.modo)) mal('Modo de redimensión no válido.');
  else if (r.modo === 'porcentaje' && !entero(r.valor, 1, 100)) mal('El porcentaje debe estar entre 1 y 100.', 'valor');
  else if ((r.modo === 'ancho' || r.modo === 'alto') && !entero(r.valor, 1, 100000)) mal(`El ${r.modo} debe ser un número de píxeles positivo.`, 'valor');
  else if (r.modo === 'caja' && !(entero(r.ancho, 1, 100000) && entero(r.alto, 1, 100000))) mal('La caja necesita ancho y alto positivos.', entero(r.ancho, 1, 100000) ? 'r-alto' : 'r-ancho');
  if (!SI_EXISTE.includes(a.si_existe)) mal('Opción «si existe» no válida.');
  const s = a.salida ?? {};
  if (typeof s.sufijo !== 'string' || /[\/\\]/.test(s.sufijo)) mal('El sufijo no puede contener barras.', 'sufijo');
  return e;
}

// Solo los mensajes (lista vacía = válido).
export const validarAjustes = (a) => erroresDeAjustes(a).map((x) => x.mensaje);
