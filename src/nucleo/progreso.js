// Progreso continuo de un lote. El motor solo avisa al TERMINAR cada archivo, así que el de los archivos «en curso»
// se estima por tiempo con una curva asintótica (nunca pasa de TOPE) y se aprende de los ya terminados (ms por MB).
// Puro: el tiempo `t` (ms) lo pasa quien llama.
export const TOPE = 0.9;            // fracción máxima de un archivo en curso
const MS_POR_MB_INICIAL = 500, PESO_PRIOR_MB = 0.5, MIN_MB = 0.1, BASE_MS = 400;

// rutas/pesos en el orden del lote; `concurrencia` = hilos del motor (rayon): esos archivos corren a la vez.
export function crearEstimador({ rutas, pesos, concurrencia = 1, t0 = 0 }) {
  const total = rutas.length, mb = new Map(rutas.map((r, i) => [r, (pesos[i] || 0) / 1048576]));
  const hechas = new Set(), inicio = new Map();
  let sumaMs = 0, sumaMb = 0, maximo = 0;
  const msPorMb = () => (MS_POR_MB_INICIAL * PESO_PRIOR_MB + sumaMs) / (PESO_PRIOR_MB + sumaMb);
  const llenar = (t) => { // los primeros N pendientes están «en curso»; los que se incorporan arrancan ahora
    for (const r of rutas) {
      if (inicio.size >= concurrencia) break;
      if (!hechas.has(r) && !inicio.has(r)) inicio.set(r, t);
    }
  };
  llenar(t0);
  return {
    // Un archivo terminó (evento lote:progreso): aprende su velocidad y libera hueco al siguiente.
    terminar(ruta, t) {
      if (hechas.has(ruta) || !mb.has(ruta)) return;
      const ini = inicio.get(ruta);
      if (ini !== undefined) { sumaMs += Math.max(1, t - ini); sumaMb += Math.max(MIN_MB, mb.get(ruta)); }
      inicio.delete(ruta); hechas.add(ruta); llenar(t);
    },
    // 0..0.99, monótona. 1 solo lo pone lote:fin (barra.terminar()).
    fraccion(t) {
      let s = hechas.size;
      for (const [r, ini] of inicio) {
        const duracion = BASE_MS + msPorMb() * Math.max(MIN_MB, mb.get(r));
        s += TOPE * (1 - Math.exp(-Math.max(0, t - ini) / (duracion / 2)));
      }
      maximo = Math.max(maximo, Math.min(0.99, total ? s / total : 0));
      return maximo;
    },
    enCurso: () => [...inicio.keys()],
    msPorMb,
  };
}
