// Tira ASCII de calidad con transición corta (rAF solo durante ~220 ms tras un cambio; en reposo no hay bucle).
import { tiraCalidad } from '../nucleo/ascii.js';
import { suave } from '../animacion.js';

export function crearTira(pre) {
  let nivel = null, clave = '', raf = 0, ancho = 32, sinP = false;
  // Columnas = ancho útil / ancho de un carácter; el resto se reparte como letter-spacing para llegar justo al borde.
  // Solo reacciona a cambios de tamaño (ResizeObserver): sin bucle en reposo.
  const medir = () => {
    const cs = getComputedStyle(pre);
    const util = pre.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const sonda = document.createElement('span'); sonda.className = 'sonda-ch'; pre.append(sonda);
    const cw = sonda.getBoundingClientRect().width; sonda.remove();
    const cols = cw > 0 ? Math.floor(util / cw + 1e-6) : 0;
    if (!cols) return; // oculto o sin medir aún: se queda con lo anterior
    pre.style.setProperty('--tira-ls', `${util / cols - cw}px`);
    ancho = cols;
    if (nivel !== null && !raf) pre.textContent = tiraCalidad(nivel, sinP, ancho);
  };
  new ResizeObserver(medir).observe(pre);
  document.fonts?.ready.then(medir); // la fuente Plex Mono puede llegar después del primer cálculo
  return {
    poner(calidad, sinPerdida) {
      const k = `${calidad}|${sinPerdida}`;
      if (k === clave) return;
      clave = k; cancelAnimationFrame(raf); raf = 0; sinP = sinPerdida;
      if (sinPerdida || nivel === null || matchMedia('(prefers-reduced-motion: reduce)').matches) { nivel = calidad; pre.textContent = tiraCalidad(calidad, sinPerdida, ancho); return; }
      const desde = nivel, t0 = performance.now();
      const paso = (ahora) => {
        const x = Math.min(1, (ahora - t0) / 220);
        nivel = desde + (calidad - desde) * suave(x);
        pre.textContent = tiraCalidad(nivel, false, ancho);
        raf = x < 1 ? requestAnimationFrame(paso) : 0;
      };
      raf = requestAnimationFrame(paso);
    },
  };
}
