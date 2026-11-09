// ÚNICA frontera con Rust (contrato: docs/api.md). Con window.__TAURI__ usa invoke/listen reales;
// sin él, un MOCK simula el motor para probar la interfaz en un navegador.
const T = globalThis.__TAURI__;

const real = {
  leerInfo: (rutas) => T.core.invoke('leer_info', { rutas }),
  procesarLote: (rutas, ajustes, idLote) => T.core.invoke('procesar_lote', { rutas, ajustes, idLote }),
  cancelarLote: (idLote) => T.core.invoke('cancelar_lote', { idLote }),
  leerAjustes: () => T.core.invoke('leer_ajustes'),
  guardarAjustes: (ajustes) => T.core.invoke('guardar_ajustes', { ajustes }),
  leerTemaOmarchy: () => T.core.invoke('leer_tema_omarchy'),
  // Devuelve la función para desuscribirse.
  alProgreso: (cb) => T.event.listen('lote:progreso', (e) => cb(e.payload)).then((f) => f),
  alFin: (cb) => T.event.listen('lote:fin', (e) => cb(e.payload)).then((f) => f),
  // shortcut: requiere tauri-plugin-dialog (window.__TAURI__.dialog); no está en el contrato.
  elegirArchivos: async () => {
    const r = await T.dialog.open({ multiple: true, filters: [{ name: 'Imágenes', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'tif', 'tiff'] }] });
    return r ?? [];
  },
  elegirCarpeta: async () => (await T.dialog.open({ directory: true })) ?? null,
  // Soltar archivos: en Tauri llegan como rutas por el evento de la webview, no por el DOM.
  alSoltar: (cb, enSobre) => T.webview.getCurrentWebview().onDragDropEvent((e) => {
    const p = e.payload;
    if (p.type === 'enter' || p.type === 'over') enSobre(true);
    else if (p.type === 'leave') enSobre(false);
    else if (p.type === 'drop') { enSobre(false); cb(p.paths); }
  }),
};

// ───────── MOCK ─────────
const escuchas = { progreso: new Set(), fin: new Set() };
const emitir = (tipo, d) => escuchas[tipo].forEach((f) => f(d));
const pesos = new Map(); // ruta -> InfoImagen simulada
const cancelados = new Set();
let ajustesMock = null;

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
function inventar(nombre, peso, ancho, alto) {
  const ext = (nombre.split('.').pop() || 'png').toLowerCase();
  const formato = ext === 'jpg' ? 'jpeg' : ext;
  return { ruta: `/mock/${nombre}`, nombre, formato, ancho, alto, peso };
}

const mock = {
  leerInfo: async (rutas) => {
    await pausa(120);
    return rutas.filter((r) => pesos.has(r)).map((r) => pesos.get(r));
  },
  procesarLote: async (rutas, ajustes, idLote) => {
    const resultados = [];
    let antes = 0, despues = 0, fallidos = 0;
    for (const [i, ruta] of rutas.entries()) {
      if (cancelados.has(idLote)) break;
      await pausa(450);
      const info = pesos.get(ruta);
      const falla = info.nombre.includes('corrupta');
      const ratio = ajustes.sin_perdida ? 0.8 : 0.15 + (1 - ajustes.calidad / 100) * 0.5;
      const peso_despues = falla ? 0 : Math.round(info.peso * ratio);
      const fmt = ajustes.formato === 'original' ? info.formato : ajustes.formato;
      const r = { ruta, salida: falla ? null : ruta.replace(/\.\w+$/, `${ajustes.salida.sufijo}.${fmt === 'jpeg' ? 'jpg' : fmt}`),
        ok: !falla, peso_antes: info.peso, peso_despues, error: falla ? 'No se pudo decodificar la imagen.' : null };
      if (falla) fallidos++; else { antes += r.peso_antes; despues += peso_despues; }
      resultados.push(r);
      emitir('progreso', { id_lote: idLote, hechos: i + 1, total: rutas.length, resultado: r });
    }
    const cancelado = cancelados.delete(idLote);
    emitir('fin', { id_lote: idLote, ok: resultados.length - fallidos, fallidos, bytes_antes: antes, bytes_despues: despues, cancelado });
    return resultados;
  },
  cancelarLote: async (idLote) => { cancelados.add(idLote); },
  leerAjustes: async () => ajustesMock,
  guardarAjustes: async (a) => { ajustesMock = a; },
  // Tema de ejemplo (Tokyo Night, aprox.) para ver el modo Omarchy: añade ?omarchy a la URL.
  leerTemaOmarchy: async () => !/omarchy/.test(location.search) ? null : {
    nombre: 'ejemplo', modo: 'oscuro',
    colores: { background: '#1a1b26', foreground: '#c0caf5', red: '#f7768e', blue: '#7aa2f7', yellow: '#e0af68',
      magenta: '#bb9af7', cyan: '#7dcfff', green: '#9ece6a', accent: '#7aa2f7' },
  },
  alProgreso: async (cb) => { escuchas.progreso.add(cb); return () => escuchas.progreso.delete(cb); },
  alFin: async (cb) => { escuchas.fin.add(cb); return () => escuchas.fin.delete(cb); },
  elegirArchivos: () => new Promise((resolver) => {
    const i = document.createElement('input');
    i.type = 'file'; i.multiple = true; i.accept = 'image/*';
    i.onchange = async () => resolver(await desdeFiles([...i.files]));
    i.oncancel = () => resolver([]);
    i.click();
  }),
  elegirCarpeta: async () => '/mock/salida',
  alSoltar: async (cb, enSobre) => {
    const z = document.getElementById('zona-soltar');
    const sobre = (e) => { e.preventDefault(); enSobre(true); };
    z.addEventListener('dragover', sobre);
    z.addEventListener('dragleave', () => enSobre(false));
    z.addEventListener('drop', async (e) => { e.preventDefault(); enSobre(false); cb(await desdeFiles([...e.dataTransfer.files])); });
  },
  // Lote de ejemplo para pruebas visuales: añade ?demo a la URL.
  demo: () => [['paisaje.jpg', 4812345, 4032, 3024], ['logo.png', 312450, 1024, 1024], ['captura-pantalla.png', 2204000, 2560, 1440],
    ['retrato.webp', 905000, 3000, 2000], ['icono-pequeno.gif', 18200, 128, 128], ['corrupta.tiff', 1200000, 0, 0]]
    .map(([n, p, a, h]) => { const i = inventar(n, p, a, h); pesos.set(i.ruta, i); return i.ruta; }),
};

// Convierte Files del navegador en "rutas" simuladas, midiendo dimensiones si el navegador puede.
async function desdeFiles(files) {
  const rutas = [];
  for (const f of files) {
    let ancho = 0, alto = 0;
    try { const b = await createImageBitmap(f); ancho = b.width; alto = b.height; b.close(); } catch { /* no es imagen decodificable */ }
    if (!ancho) continue; // el motor real también descarta lo no válido
    const i = inventar(f.name, f.size, ancho, alto);
    pesos.set(i.ruta, i); rutas.push(i.ruta);
  }
  return rutas;
}

export const esMock = !T;
export const api = T ? real : mock;
