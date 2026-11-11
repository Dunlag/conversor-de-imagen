// Miniaturas perezosas: caché por ruta+lado, máx. 4 peticiones a la vez, y solo cuando la fila es visible.
import { api } from './api.js';
import { limitarConcurrencia } from './nucleo/cola.js';

const cola = limitarConcurrencia(4);
const cache = new Map(); // "ruta|lado" -> Promise<dataURL> (los fallos no se cachean)

export function cargarMiniatura(ruta, lado, { urgente = false } = {}) {
  const k = `${ruta}|${lado}`;
  if (!cache.has(k)) {
    const p = (urgente ? api.miniatura(ruta, lado) : cola(() => api.miniatura(ruta, lado)));
    p.catch(() => cache.delete(k));
    cache.set(k, p);
  }
  return cache.get(k);
}
const listas = new Map(); // "ruta|lado" -> dataURL ya resuelta (para pintar sin parpadeo al reconstruir la lista)

// Rellena `caja` con <img> cuando entra en pantalla; si falla deja el marcador «?».
const visor = new IntersectionObserver((entradas) => {
  for (const e of entradas) {
    if (!e.isIntersecting) continue;
    visor.unobserve(e.target);
    ponerImagen(e.target, e.target.dataset.ruta, 96);
  }
}, { rootMargin: '120px' });

function ponerImagen(caja, ruta, lado) {
  const k = `${ruta}|${lado}`;
  const poner = (url) => { const i = document.createElement('img'); i.alt = ''; i.src = url; caja.replaceChildren(i); caja.classList.remove('cargando'); };
  if (listas.has(k)) return poner(listas.get(k));
  cargarMiniatura(ruta, lado).then((url) => { listas.set(k, url); if (caja.isConnected) poner(url); })
    .catch(() => { caja.textContent = '?'; caja.classList.remove('cargando'); caja.classList.add('sin-miniatura'); });
}

export function observarMiniatura(caja) {
  caja.classList.add('cargando');
  visor.observe(caja);
}
