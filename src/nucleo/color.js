// Color puro (sin DOM): conversión, mezcla y contraste WCAG. Lo usan el tema de Omarchy y los tests.
export function hexARgb(hex) {
  const completo = hex.length === 4
    ? `#${[...hex.slice(1)].map(canal => canal + canal).join('')}`
    : hex;
  return [1, 3, 5].map(inicio => parseInt(completo.slice(inicio, inicio + 2), 16));
}

export function rgbAHex(canales) {
  return `#${canales.map(canal => Math.round(canal).toString(16).padStart(2, '0')).join('')}`;
}

export function mezclar(hexA, hexB, k) {
  const a = hexARgb(hexA);
  const b = hexARgb(hexB);
  return rgbAHex(a.map((canal, indice) => canal * (1 - k) + b[indice] * k));
}

export function luminosidad(hex) {
  const canales = hexARgb(hex).map(canal => {
    const srgb = canal / 255;
    // WCAG compara luz lineal: los canales sRGB todavía incluyen la curva de la pantalla.
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return canales[0] * 0.2126 + canales[1] * 0.7152 + canales[2] * 0.0722;
}

export function contraste(hexA, hexB) {
  const a = luminosidad(hexA);
  const b = luminosidad(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}


// Texto legible sobre `fondo`: el mejor de dos candidatos; si ni así llega a `min`, negro o blanco puros (uno de los dos
// siempre supera 4,5:1).
export function textoSobre(fondo, textoOscuro, textoClaro, min = 4.5) {
  const mejor = contraste(fondo, textoOscuro) >= contraste(fondo, textoClaro) ? textoOscuro : textoClaro;
  if (contraste(fondo, mejor) >= min) return mejor;
  return contraste(fondo, '#000000') >= contraste(fondo, '#ffffff') ? '#000000' : '#ffffff';
}

// Acerca `color` a negro (fondo claro) o blanco (fondo oscuro) lo mínimo para llegar a `min`:1 contra `fondo`.
export function ajustarContraste(color, fondo, min) {
  if (contraste(color, fondo) >= min) return color;
  const meta = luminosidad(fondo) > 0.179 ? '#000000' : '#ffffff'; // 0,179 ≈ punto en que negro y blanco contrastan igual
  for (let paso = 1; paso <= 20; paso++) {
    const c = mezclar(color, meta, paso / 20);
    if (contraste(c, fondo) >= min) return c;
  }
  return meta;
}
