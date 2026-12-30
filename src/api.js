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
  miniatura: (ruta, lado) => T.core.invoke('miniatura', { ruta, lado }),
  puedeSobrescribirOriginales: (rutas, ajustes) => T.core.invoke('puede_sobrescribir_originales', { rutas, ajustes }),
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

// ?larga: rutas de más de 100 caracteres y un error largo, para probar que la fila no se estira.
const LARGA = /larga/.test(location.search);
const DIR_MOCK = LARGA ? '/home/dunlag/Projects/Creador de videos/curiosidades/videos/curiosidades-opos-nieve/salida_trabajo/copos-nieve/fotos' : '/mock';
const ERROR_MOCK = LARGA ? 'No se pudo decodificar la imagen: el archivo está truncado o dañado (marcador JPEG inesperado en el desplazamiento 40213), vuelve a exportarlo desde el programa original e inténtalo de nuevo.' : 'No se pudo decodificar la imagen.';
const hash = (t) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
function inventar(nombre, peso, ancho, alto) {
  const ext = (nombre.split('.').pop() || 'png').toLowerCase();
  const formato = ext === 'jpg' ? 'jpeg' : ext;
  return { ruta: `${DIR_MOCK}/${nombre}`, nombre, formato, ancho, alto, peso };
}

const mock = {
  leerInfo: async (rutas) => {
    await pausa(120);
    return rutas.filter((r) => pesos.has(r)).map((r) => pesos.get(r));
  },
  // Simula rayon: hasta `hilos` archivos a la vez, cada uno tarda según su peso y los eventos llegan al terminar.
  procesarLote: async (rutas, ajustes, idLote) => {
    const hilos = navigator.hardwareConcurrency || 4;
    const resultados = [];
    let antes = 0, despues = 0, fallidos = 0, siguiente = 0;
    const hilo = async () => {
      while (siguiente < rutas.length && !cancelados.has(idLote)) {
        const ruta = rutas[siguiente++], info = pesos.get(ruta);
        await pausa(250 + (350 * info.peso / 1048576) * (0.8 + Math.random() * 0.4));
        const falla = info.nombre.includes('corrupta');
        const omitido = !falla && ajustes.si_existe === 'omitir' && info.nombre.includes('existente'); // el mock no mira el disco
        const ya = !falla && !omitido && info.nombre.includes('degradado'); // como el motor: pesaría más → no se escribe nada
        const ratio = ajustes.sin_perdida ? 0.8 : 0.15 + (1 - ajustes.calidad / 100) * 0.5;
        const peso_despues = falla ? 0 : ya || omitido ? info.peso : Math.round(info.peso * ratio);
        const fmt = ajustes.formato === 'original' ? info.formato : ajustes.formato;
        const r = { ruta, salida: falla ? null : omitido ? '' : ya ? ruta : ruta.replace(/\.\w+$/, `${ajustes.salida.sufijo}.${fmt === 'jpeg' ? 'jpg' : fmt}`),
          ok: !falla, peso_antes: info.peso, peso_despues, ya_optimizado: ya, omitido, error: falla ? ERROR_MOCK : null };
        if (falla) fallidos++; else { antes += r.peso_antes; despues += peso_despues; }
        resultados.push(r);
        emitir('progreso', { id_lote: idLote, hechos: resultados.length, total: rutas.length, resultado: r });
      }
    };
    await Promise.all(Array.from({ length: Math.min(hilos, rutas.length) }, hilo));
    const cancelado = cancelados.delete(idLote);
    emitir('fin', { id_lote: idLote, ok: resultados.length - fallidos, fallidos, bytes_antes: antes, bytes_despues: despues, cancelado });
    return resultados;
  },
  cancelarLote: async (idLote) => { cancelados.add(idLote); },
  // SVG de color según la ruta (como el motor: data URL, rechaza si no es imagen).
  miniatura: async (ruta, lado) => {
    await pausa(150 + (hash(ruta) % 250));
    if (ruta.includes('corrupta')) throw 'No se pudo decodificar la imagen.';
    const base = ruta.replace(/_min(?=\.)/, '').replace(/\.\w+$/, '');
    const i = [...pesos.values()].find((x) => x.ruta.replace(/\.\w+$/, '') === base); // el resultado comparte dimensiones con el original (mock)
    const h = hash(base) % 360, w = i?.ancho || 4, a = i?.alto || 3;
    const k = Math.min(1, lado / Math.max(w, a));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, Math.round(w * k))}" height="${Math.max(1, Math.round(a * k))}" viewBox="0 0 ${w} ${a}"><rect width="100%" height="100%" fill="hsl(${h} 70% 55%)"/><circle cx="${w * .7}" cy="${a * .35}" r="${Math.min(w, a) * .18}" fill="hsl(${(h + 60) % 360} 80% 80%)"/><path d="M0 ${a} L${w * .4} ${a * .5} L${w * .65} ${a * .8} L${w * .8} ${a * .6} L${w} ${a} Z" fill="hsl(${h} 60% 30%)"/></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  },
  // El mock no tiene sistema de archivos: la regla de texto de app.js sigue valiendo en el navegador.
  puedeSobrescribirOriginales: async () => false,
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
  // Lote de ejemplo para pruebas visuales: ?demo (7 archivos) o ?demo=N (N archivos; pasa de 7 repitiendo nombres).
  demo: (n = 7) => {
    const base = [['paisaje.jpg', 4812345, 4032, 3024], ['logo.png', 312450, 1024, 1024], ['captura-pantalla.png', 2204000, 2560, 1440],
      ['retrato.webp', 905000, 3000, 2000], ['icono-pequeno.gif', 18200, 128, 128], ['degradado.jpg', 640000, 1920, 1080], ['corrupta.tiff', 1200000, 0, 0]];
    return Array.from({ length: n }, (_, k) => { const [nom, p, a, h] = base[k % base.length]; return [k < base.length ? nom : `${k}-${nom}`, p, a, h]; })
      .map(([nom, p, a, h]) => { const i = inventar(nom, p, a, h); pesos.set(i.ruta, i); return i.ruta; });
  },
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
