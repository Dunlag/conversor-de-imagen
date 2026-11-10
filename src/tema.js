// Tema: claro | oscuro | sistema. 'sistema' usa los colores de Omarchy si la API los da; si no, prefers-color-scheme.
import { tokensDeOmarchy } from './omarchy.js';
import { resolverTema } from './tema-puro.js';
export { TEMAS } from './tema-puro.js';

let puestas = [];

export function aplicarTema(ajuste, omarchy = null) {
  const raiz = document.documentElement;
  for (const n of puestas) raiz.style.removeProperty(n);
  puestas = [];
  let tema;
  // modo null = tema sin modo declarado: no sirve para tokens, cae al del sistema.
  if (ajuste === 'sistema' && omarchy?.colores?.background && omarchy?.colores?.foreground && omarchy.modo) {
    const t = tokensDeOmarchy(omarchy);
    for (const [n, v] of Object.entries(t.variables)) { raiz.style.setProperty(n, v); puestas.push(n); }
    raiz.style.setProperty('color-scheme', t.esquema); puestas.push('color-scheme');
    tema = t.tema;
  } else {
    tema = resolverTema(ajuste, matchMedia('(prefers-color-scheme: dark)').matches);
  }
  raiz.dataset.tema = tema;
  document.dispatchEvent(new Event('tema-cambiado')); // el titular y la barra (WebGL) releen --tinta
  return tema;
}
