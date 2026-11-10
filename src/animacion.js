// Curvas de animación del titular, como funciones PURAS: reciben «milisegundos desde el inicio»
// y devuelven los parámetros que el shader espera. Así se pueden probar sin navegador.
//   morph  0..1  cuánto se ha fundido la palabra A en la B
//   wob    0..1  cuánto se agita el líquido (bamboleo del trazo)
//   glitch 0..1  intensidad de las franjas desplazadas y los bordes rojo/azul
//   fin          true cuando la animación ha terminado

const limitar = (x) => Math.min(1, Math.max(0, x));
export const suave = (x) => x * x * (3 - 2 * x); // arranca y frena despacio

// Una palabra se funde en otra: el líquido se agita más en medio (la «campana» sin(π·x)).
export function faseMorph(ms, dur = 1100) {
  const x = limitar(ms / dur);
  const campana = Math.sin(Math.PI * x);
  return { morph: suave(x), wob: campana, glitch: 0.8 * campana, fin: x >= 1 };
}

// Entrada de una palabra nueva: aparece muy sacudida y se va asentando.
export function faseEntrada(ms, dur = 900) {
  const x = limitar(ms / dur);
  const resto = 1 - suave(x);
  return { morph: 0, wob: resto * 0.7, glitch: resto, fin: x >= 1 };
}

// Ráfaga corta de glitch (un «parpadeo» de cinta estropeada) con la palabra ya asentada.
export function faseRafaga(ms, dur = 380) {
  const x = limitar(ms / dur);
  return { morph: 0, wob: 0, glitch: 0.9 * Math.sin(Math.PI * x), fin: x >= 1 };
}

// ¿Una línea o dos? Si el texto cabe en una sola fila con letra de al menos `minPx`, se queda en una;
// si no, se parte antes de la última palabra («ELIGE UNA\nPÁGINA.»). Un texto con «\n» ya viene decidido.
// `emPorCaracter` es el ancho medio de una letra de Anton en «em» (se calibró midiendo el texto real).
export function partirTitular(texto, anchoPx, { minPx = 130, emPorCaracter = 0.41 } = {}) {
  if (texto.includes('\n') || !texto.includes(' ')) return texto;
  const fuenteEnUnaLinea = anchoPx / (texto.length * emPorCaracter);
  return fuenteEnUnaLinea >= minPx ? texto : texto.replace(/ (\S+)$/, '\n$1');
}

// Tamaño de letra de UNA palabra del titular. Cada palabra tiene el suyo (así durante un morph no hay
// «corte» de tamaño: la A conserva el de su pantalla y la B el de la suya).
//   anchoEm / altoEm: medidas del texto en «em» (ancho de la línea más larga y alto del bloque de líneas).
//   grande: titular de inicio/cliente. Puede llenar el ancho, pero el bloque no pasa de la mitad del alto de
//           la ventana (así el formulario de debajo queda visible). No grande: tope bajo (auditoría).
export function tamanoPalabra(anchoContenedor, altoVentana, { anchoEm, altoEm, grande, max }) {
  // `max` (px) fija un tope propio: lo usa el titular compacto de la cabecera.
  const tope = max ? Math.min(max, altoVentana * 0.2) : grande ? Math.min(420, (altoVentana * 0.5) / altoEm) : Math.min(240, altoVentana * 0.26);
  return tamanoFuente(anchoContenedor, anchoEm, { max: tope, proporcion: 10 });
}

// Tamaño de letra: el nominal, o menos si la línea más ancha no cabe en el contenedor.
// `anchoEm` es el ancho de la línea más larga medido en «em» (ancho / tamaño de fuente).
export function tamanoFuente(anchoContenedor, anchoEm, { max = 168, min = 32, proporcion = 0.13 } = {}) {
  const nominal = Math.min(max, anchoContenedor * proporcion + 56);
  return Math.max(min, Math.min(nominal, anchoContenedor / anchoEm));
}
