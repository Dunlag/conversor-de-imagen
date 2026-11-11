// Vista del panel REDIMENSIONAR: mini barra de metal líquido (% del lado) + marco con la proporción de la imagen que se encoge.
// La barra solo se anima ~0,5 s tras cada cambio y vuelve a reposo (sin rAF).
import { crearBarra } from '../fluido.js';
import { dimensionesResultantes, escalaDibujo } from '../nucleo/redimension.js';

const MARCO = [72, 54]; // px del marco = tamaño al 100 %
const el = (tag, clase) => { const e = document.createElement(tag); e.className = clase; return e; };

export function crearVistaRedim(raiz) {
  const barra = crearBarra({ alto: 22 });
  const marco = el('div', 'marco-prop'), rect = el('div', 'rect-prop'), texto = el('p', 'dims-redim');
  marco.append(rect); marco.setAttribute('aria-hidden', 'true'); barra.el.setAttribute('aria-hidden', 'true');
  const col = el('div', 'redim-col'); col.append(barra.el, texto);
  raiz.append(marco, col);
  let clave = '', parar = 0;
  return {
    // imagen: { ancho, alto } de la primera de la lista, o null (se dibuja 4:3 y no hay texto de dimensiones).
    actualizar(redim, imagen) {
      const k = JSON.stringify([redim, imagen]);
      if (k === clave) return;
      clave = k;
      const base = imagen?.ancho > 0 ? imagen : { ancho: 4, alto: 3 };
      const d = dimensionesResultantes(redim, base.ancho, base.alto);
      const frac = d ? escalaDibujo(d.escala) : 1;
      const ajuste = Math.min(MARCO[0] / base.ancho, MARCO[1] / base.alto);
      rect.style.setProperty('--w', String(Math.max(2, base.ancho * ajuste * frac)));
      rect.style.setProperty('--h', String(Math.max(2, base.alto * ajuste * frac)));
      texto.textContent = imagen?.ancho > 0 && d ? `${imagen.ancho}×${imagen.alto} → ${d.ancho}×${d.alto}` : 'Añade una imagen para ver las dimensiones';
      barra.fijar(frac); // ondulación al cambiar
      clearTimeout(parar); parar = setTimeout(() => barra.detener(), 500);
    },
  };
}
