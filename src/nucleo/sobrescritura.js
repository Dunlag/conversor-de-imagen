// ¿Esta configuración puede sustituir los originales? (el contrato lo permite; la interfaz debe avisar). Puro.
// Solo con si_existe='sobrescribir', sufijo vacío y salida junto a algún original. En la duda (sin archivos), sí.
// Rutas POSIX y Windows (C:\x, C:/x, \\servidor\recurso): separadores / y \, raíz conservada, '.' y '..' resueltos.
const t = (r) => String(r ?? '').trim();
const pareceWindows = (r) => /^[a-zA-Z]:/.test(t(r)) || /^\\\\/.test(t(r)); // letra de unidad o UNC
function canonica(ruta) {
  const s = t(ruta), unc = /^\\\\/.test(s);
  const c = s.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  const m = /^(?:[a-zA-Z]:)?\/?/.exec(c)[0]; // raíz tal cual: 'C:/', '/', 'C:' o ''
  const raiz = unc ? '//' : /^[a-zA-Z]:$/.test(m) ? `${m}/` : m;
  const trozos = [];
  for (const p of c.slice(m.length).split('/')) { if (p === '..') trozos.pop(); else if (p && p !== '.') trozos.push(p); }
  return raiz + trozos.join('/');
}
const carpetaDe = (ruta) => canonica(`${t(ruta)}/..`); // «subir» un nivel respeta raíces ('/', 'C:/', '//srv/share')
// Mayúsculas/minúsculas no cuentan solo en Windows; en POSIX sí.
// Ambas ya canónicas (no se vuelve a canonizar: '//srv' perdería su carácter UNC).
const mismaCarpeta = (a, b, win) => (win ? a.toLowerCase() === b.toLowerCase() : a === b);

export function puedeSobrescribirOriginales(ajustes, rutas) {
  if (ajustes.si_existe !== 'sobrescribir') return false;
  if ((ajustes.salida?.sufijo ?? '') !== '') return false;
  const carpeta = t(ajustes.salida?.carpeta);
  if (!carpeta) return true;
  const destino = canonica(carpeta);
  return rutas.length === 0 || rutas.some((r) => mismaCarpeta(carpetaDe(r), destino, pareceWindows(r) || pareceWindows(carpeta)));
}
