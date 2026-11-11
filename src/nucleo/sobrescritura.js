// ¿Esta configuración puede sustituir los originales? (el contrato lo permite; la interfaz debe avisar). Puro.
// Solo con si_existe='sobrescribir', sufijo vacío y salida junto a algún original. En la duda (sin archivos), sí.
const carpetaDe = (ruta) => { const i = ruta.lastIndexOf('/'); return i <= 0 ? '/' : ruta.slice(0, i); };
const normalizar = (c) => c.trim().replace(/\/+$/, '') || '/';
export function puedeSobrescribirOriginales(ajustes, rutas) {
  if (ajustes.si_existe !== 'sobrescribir') return false;
  if ((ajustes.salida?.sufijo ?? '') !== '') return false;
  const carpeta = ajustes.salida?.carpeta?.trim();
  if (!carpeta) return true;
  return rutas.length === 0 || rutas.some((r) => carpetaDe(r) === normalizar(carpeta));
}
