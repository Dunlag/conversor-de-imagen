// Medidor plano de barra segmentada para el tamaño objetivo (solo CSS: sin animación ni bucle).
import { segmentosEncendidos } from '../nucleo/medidor.js';
import { formatearPeso } from '../nucleo/formato.js';

export function crearMedidor(raiz, n = 12) {
  const segs = Array.from({ length: n }, () => document.createElement('span'));
  const valor = document.createElement('b');
  raiz.append(...segs, valor);
  return {
    poner(kb) {
      const on = segmentosEncendidos(kb, n);
      raiz.hidden = on === 0;
      segs.forEach((s, i) => s.classList.toggle('on', i < on));
      valor.textContent = on ? formatearPeso(kb * 1024) : '';
    },
  };
}
