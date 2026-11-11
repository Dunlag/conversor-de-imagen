// Tira ASCII de calidad con transición corta (rAF solo durante ~220 ms tras un cambio; en reposo no hay bucle).
import { tiraCalidad } from '../nucleo/ascii.js';
import { suave } from '../animacion.js';

export function crearTira(pre) {
  let nivel = null, clave = '', raf = 0;
  return {
    poner(calidad, sinPerdida) {
      const k = `${calidad}|${sinPerdida}`;
      if (k === clave) return;
      clave = k; cancelAnimationFrame(raf);
      if (sinPerdida || nivel === null || matchMedia('(prefers-reduced-motion: reduce)').matches) { nivel = calidad; pre.textContent = tiraCalidad(calidad, sinPerdida); return; }
      const desde = nivel, t0 = performance.now();
      const paso = (ahora) => {
        const x = Math.min(1, (ahora - t0) / 220);
        nivel = desde + (calidad - desde) * suave(x);
        pre.textContent = tiraCalidad(nivel);
        if (x < 1) raf = requestAnimationFrame(paso);
      };
      raf = requestAnimationFrame(paso);
    },
  };
}
