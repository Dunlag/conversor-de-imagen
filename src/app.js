import { api, esMock } from './api.js';
import { crearTitular, crearBarra } from './fluido.js';
import { aplicarTema, TEMAS } from './tema.js';
import { huellaTema } from './tema-puro.js';
import { formatearPeso, textoLista, nombreArchivo } from './nucleo/formato.js';
import { porcentajeAhorro, resumenLote, tituloFinal, hayResultado } from './nucleo/ahorro.js';
import { crearEstimador } from './nucleo/progreso.js';
import { parsearCalidad, esCalidadExacta, ajustarCalidad } from './nucleo/calidad.js';
import { puedeSobrescribirOriginales } from './nucleo/sobrescritura.js';
import { crearTira } from './efectos/ascii.js';
import { crearVistaRedim } from './efectos/redim.js';
import { crearMedidor } from './efectos/medidor.js';
import { cargarMiniatura, observarMiniatura } from './miniaturas.js';
import { ajustesPorDefecto, erroresDeAjustes } from './nucleo/ajustes.js';

const $ = (id) => document.getElementById(id);
const estado = { archivos: [], idLote: null, procesando: false };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const radio = (nombre) => document.querySelector(`input[name="${nombre}"]:checked`)?.value;
const marcar = (nombre, v) => { const r = document.querySelector(`input[name="${nombre}"][value="${v}"]`); if (r) r.checked = true; };
const num = (id) => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };

const titular = crearTitular('CONVERSOR DE IMAGEN', { max: 64 });
$('titular').append(titular.el);
titular.el.setAttribute('aria-hidden', 'true'); // la palabra del lienzo es decoración y cambia; el <h1> fijo está en index.html

// ───── Tema ─────
// Omarchy no avisa de sus cambios (sin watcher en v1) y 'focus' no es fiable en WebKitGTK: se sondea cada ~2 s,
// solo con el ajuste 'sistema' y la ventana visible, y se repinta SOLO si la huella cambió.
let ajusteTema = TEMAS.includes(leer('tema')) ? leer('tema') : 'sistema';
let huella = null;
async function pintarTema() {
  let omarchy = null;
  try { omarchy = await api.leerTemaOmarchy(); } catch { /* comando ausente o fallo: sistema sigue prefers-color-scheme */ }
  const h = huellaTema(ajusteTema, omarchy, matchMedia('(prefers-color-scheme: dark)').matches);
  if (h === huella) return;
  huella = h;
  aplicarTema(ajusteTema, omarchy);
}
function sondearTema() {
  const siguiente = () => setTimeout(sondearTema, 2000); // encadenado: nunca se solapan dos lecturas
  if (ajusteTema === 'sistema' && !document.hidden) pintarTema().finally(siguiente); else siguiente();
}
marcar('tema', ajusteTema);
document.querySelectorAll('input[name="tema"]').forEach((r) => r.addEventListener('change', () => { ajusteTema = r.value; guardar('tema', r.value); pintarTema(); }));
addEventListener('focus', pintarTema);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pintarTema(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', pintarTema);
setTimeout(sondearTema, 2000);

// ───── Efectos del panel ─────
const tira = crearTira($('tira-calidad'));
const vistaRedim = crearVistaRedim($('vista-redim'));
const medidor = crearMedidor($('medidor-objetivo'));
// Aviso junto al selector: rojo y rotundo si puede sustituir los originales; con «sobrescribir» siempre hay aviso (en la duda).
function pintarAvisoSobrescribir() {
  const a = $('aviso-sobrescribir'), sobre = radio('existe') === 'sobrescribir';
  a.hidden = !sobre;
  const peligro = sobre && puedeSobrescribirOriginales(leerFormulario(), estado.archivos.map((f) => f.ruta));
  a.classList.toggle('peligro', peligro);
  a.textContent = peligro ? 'Sobrescribe los originales' : 'Sobrescribir puede machacar el original si la salida cae junto a él.';
}
function actualizarEfectos() {
  pintarAvisoSobrescribir();
  tira.poner(Number($('calidad').value), $('sin_perdida').checked);
  const modo = radio('modo'), f = estado.archivos[0];
  $('vista-redim').hidden = modo === 'ninguna';
  if (modo !== 'ninguna') vistaRedim.actualizar(leerFormulario().redimension, f ? { ancho: f.ancho, alto: f.alto } : null);
  medidor.poner(num('objetivo') ?? 0);
  $('rotulo-formato').textContent = (radio('formato') ?? '').toUpperCase();
}
// Rótulo del formato: parpadeo escalonado (CSS) al cambiar.
$('g-formato').addEventListener('change', () => {
  const r = $('rotulo-formato'); r.classList.remove('glitch'); void r.offsetWidth; r.classList.add('glitch');
});
$('rotulo-formato').addEventListener('animationend', (e) => e.target.classList.remove('glitch'));

// ───── Formulario ↔ Ajustes ─────
function leerFormulario() {
  const modo = radio('modo');
  const redimension = { modo };
  if (modo === 'porcentaje' || modo === 'ancho' || modo === 'alto') redimension.valor = num('valor');
  if (modo === 'caja') { redimension.ancho = num('r-ancho'); redimension.alto = num('r-alto'); }
  const kb = num('objetivo');
  return {
    formato: radio('formato'), calidad: Number($('calidad').value), sin_perdida: $('sin_perdida').checked,
    tamano_objetivo: kb === null ? null : Math.round(kb * 1024), redimension,
    conservar_metadatos: $('metadatos').checked,
    salida: { carpeta: $('carpeta').value.trim() || null, sufijo: $('sufijo').value },
    si_existe: radio('existe'),
  };
}
function pintarFormulario(a) {
  marcar('formato', a.formato); $('calidad').value = a.calidad; $('calidad-n').value = a.calidad; $('sin_perdida').checked = a.sin_perdida;
  $('objetivo').value = a.tamano_objetivo ? Math.round(a.tamano_objetivo / 1024) : '';
  const r = a.redimension; marcar('modo', r.modo);
  $('valor').value = r.valor ?? ''; $('r-ancho').value = r.ancho ?? ''; $('r-alto').value = r.alto ?? '';
  $('metadatos').checked = a.conservar_metadatos; $('carpeta').value = a.salida.carpeta ?? ''; $('sufijo').value = a.salida.sufijo;
  marcar('existe', a.si_existe); actualizarFormulario();
}
function actualizarFormulario() {
  $('calidad').disabled = $('calidad-n').disabled = $('sin_perdida').checked;
  const modo = radio('modo');
  const ver = (ids, v) => ids.forEach((id) => { $(id).hidden = !v; });
  ver(['l-valor', 'valor'], ['porcentaje', 'ancho', 'alto'].includes(modo));
  ver(['l-ancho', 'r-ancho', 'l-alto', 'r-alto'], modo === 'caja');
  $('fila-num').hidden = modo === 'ninguna';
  $('l-valor').textContent = modo === 'porcentaje' ? 'Porcentaje (1–100)' : `${modo === 'alto' ? 'Alto' : 'Ancho'} (px)`;
  actualizarEfectos();
}
// Calidad: slider y campo numérico se sincronizan; el slider sigue siendo la fuente de verdad (vacío mientras se teclea no rompe nada).
$('calidad').addEventListener('input', () => { $('calidad-n').value = $('calidad').value; });
$('calidad-n').addEventListener('input', () => { if (esCalidadExacta($('calidad-n').value)) $('calidad').value = $('calidad-n').value; });
const confirmarCalidad = () => { const v = parsearCalidad($('calidad-n').value) ?? Number($('calidad').value); $('calidad').value = $('calidad-n').value = v; $('calidad').dispatchEvent(new Event('input', { bubbles: true })); };
$('calidad-n').addEventListener('change', confirmarCalidad);
$('calidad-n').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); confirmarCalidad(); }
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    $('calidad-n').value = ajustarCalidad(parsearCalidad($('calidad-n').value) ?? Number($('calidad').value), (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    $('calidad-n').dispatchEvent(new Event('input', { bubbles: true }));
  }
});
$('ajustes').addEventListener('input', actualizarFormulario);
$('ajustes').addEventListener('change', actualizarFormulario);
$('elegir-carpeta').addEventListener('click', async () => {
  try { const c = await api.elegirCarpeta(); if (c) $('carpeta').value = c; } catch (e) { mostrarError(e); }
});

// ───── Lista ─────
const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto !== undefined) e.textContent = texto; return e; };

// Foco: pintarLista reconstruye las filas y destruiría el elemento enfocado; se recuerda cuál era (fila + botón) y se vuelve a enfocar.
const focoPerdido = () => { const a = document.activeElement; return !a || a === document.body || a.disabled || !!a.closest('[hidden]'); };
let ultimoN = 0;
// «…» solo se ve; el estado «en curso» no puede depender del color: texto para lectores de pantalla.
function indicador(f, r) {
  const m = el('span', 'mudo', f.enCurso ? '' : r && !r.ok ? '✕ Error' : '');
  if (f.enCurso) { const p = el('span', '', '…'); p.setAttribute('aria-hidden', 'true'); m.append(p, el('span', 'sr', 'En curso')); }
  return m;
}
function pintarLista() {
  const ul = $('lista');
  const act = document.activeElement, filaAct = act?.closest?.('#lista .fila');
  const foco = filaAct ? { ruta: filaAct.dataset.ruta, quitar: act.classList.contains('quitar') } : null;
  let buenas = 0; // las filas con error no consumen color: c1..c6 de las buenas no se desplazan
  ul.replaceChildren(...estado.archivos.map((f) => {
    const r = f.resultado;
    const ya = !!(r?.ok && (r.ya_optimizado || r.omitido)), txtYa = r?.omitido ? 'Omitido · ya existe' : 'Ya optimizado · sin cambios'; // neutra: no consume color de «hecho» ni cuenta como ahorro
    const li = el('li', 'fila' + (f.enCurso ? ' trabajando' : ya ? ' hecho ya-optimizado' : r ? (r.ok ? ` hecho c${1 + (buenas++ % 6)}` : ' fallo') : ''));
    li.dataset.ruta = f.ruta;
    // Animación de un solo uso (entrada o barrido): pintarLista reconstruye todo y no debe repetirla en cada fila.
    if (f.anim) { li.classList.add(f.anim); li.style.setProperty('--i', f.orden ?? 0); f.anim = null; }
    const dims = f.ancho ? `${f.ancho} × ${f.alto}` : '—';
    // Una línea y de altura estable: nombre (ellipsis) y, debajo, SOLO el nombre del archivo de salida; la ruta completa va en title
    // y en la vista previa. Formato y dimensiones también en title (las dimensiones se ocultan en listas estrechas).
    const nombre = el('div', 'nombre', f.nombre); nombre.title = `${f.nombre} · ${f.formato.toUpperCase()} · ${dims}`;
    // Texto, nunca HTML: nombres y errores vienen de Rust.
    if (r?.ok && r.salida && !ya) { const sal = el('small', '', `→ ${nombreArchivo(r.salida)}`); sal.title = r.salida; nombre.append(sal); }
    const peso = r?.ok && !ya ? `${formatearPeso(r.peso_antes)} → ${formatearPeso(r.peso_despues)}` : formatearPeso(f.peso);
    const cola = el('div', 'cola');
    const pct = r?.ok && !ya ? porcentajeAhorro(r.peso_antes, r.peso_despues) : null;
    cola.append(ya ? el('span', 'chip-neutro', txtYa) : pct === null ? indicador(f, r) : el('span', 'chip', pct >= 0 ? `−${pct}%` : `+${-pct}%`));
    const quitar = el('button', 'quitar', '✕');
    quitar.type = 'button'; quitar.setAttribute('aria-label', `Quitar ${f.nombre}`); quitar.disabled = estado.procesando;
    quitar.addEventListener('click', () => {
      const i = estado.archivos.indexOf(f);
      estado.archivos = estado.archivos.filter((x) => x !== f);
      pintarLista();
      // Foco a la miniatura de la fila que ocupa su lugar, o la anterior, o «Añadir».
      const vecina = estado.archivos[i] ?? estado.archivos[i - 1];
      (vecina && [...document.querySelectorAll('.mini')].find((b) => b.dataset.ruta === vecina.ruta) || $('anadir')).focus();
    });
    cola.append(quitar);
    const mini = el('button', 'mini'); mini.type = 'button'; mini.dataset.ruta = f.ruta;
    mini.setAttribute('aria-label', `Vista previa de ${f.nombre}`); mini.addEventListener('click', () => abrirVista(f, mini));
    observarMiniatura(mini);
    li.addEventListener('click', (e) => { if (!e.target.closest('button')) abrirVista(f, mini); });
    const celda = el('div', 'celda-nombre'); celda.append(mini, nombre);
    li.append(celda, el('div', 'dims', dims), el('div', 'peso', peso), cola);
    // El error (viene de Rust) sí se lee entero, en su propia línea bajo la fila; la ruta de salida nunca se despliega.
    if (r && !r.ok) li.append(el('p', 'error-fila', r.error ?? 'Error desconocido.'));
    return li;
  }));
  const hay = estado.archivos.length > 0;
  $('vacio').hidden = hay; $('vaciar').hidden = !hay || estado.procesando;
  $('comprimir').disabled = !hay || estado.procesando;
  actualizarEfectos(); // la primera imagen puede haber cambiado
  if (foco) { // re-enfocar lo que tenía el foco (el botón quitar está deshabilitado durante el lote: entonces, la miniatura)
    const li = [...ul.children].find((x) => x.dataset.ruta === foco.ruta);
    const b = li && (foco.quitar && !estado.procesando ? li.querySelector('.quitar') : li.querySelector('.mini'));
    b?.focus();
  }
  // Añadir/quitar se anuncia (4.1.3); no durante el lote ni si el número no cambió (no pisar el resumen final).
  if (!estado.procesando && estado.archivos.length !== ultimoN) { ultimoN = estado.archivos.length; $('estado').textContent = textoLista(ultimoN); }
}

async function anadir(rutas) {
  if (!rutas?.length || estado.procesando) return;
  ocultarError();
  const nuevas = rutas.filter((r) => !estado.archivos.some((f) => f.ruta === r));
  try {
    const infos = await api.leerInfo(nuevas);
    infos.forEach((i, n) => { if (!estado.archivos.some((f) => f.ruta === i.ruta)) estado.archivos.push({ ...i, resultado: null, enCurso: false, anim: 'entra-fila', orden: n }); });
    if (infos.length) reiniciarResumen();
    const omitidas = nuevas.length - infos.length;
    if (omitidas > 0) mostrarError(`${omitidas} archivo(s) omitidos: no son imágenes compatibles.`);
  } catch (e) { mostrarError(e); }
  pintarLista();
}
$('vaciar').addEventListener('click', () => { estado.archivos = []; pintarLista(); $('estado').textContent = 'Listo.'; nuevaBarra(); $('pct').textContent = '0%'; reiniciarResumen(); });
$('anadir').addEventListener('click', async () => { try { await anadir(await api.elegirArchivos()); } catch (e) { mostrarError(e); } });

// ───── Vista previa (<dialog> modal nativo: foco atrapado, Escape y role=dialog) ─────
const vista = $('vista');
let tokenVista = 0, rutaVista = null;
function columna(titulo, pie, ruta) {
  const c = el('figure', 'vista-col'); const img = el('div', 'vista-img cargando', 'Cargando…');
  c.append(el('figcaption', '', titulo), img, el('p', 'vista-pie', pie), el('p', 'vista-ruta', ruta)); // la ruta completa solo aquí y en title
  return { c, img };
}
function cargarGrande(caja, ruta, token, alt) {
  cargarMiniatura(ruta, 1200, { urgente: true }).then((url) => {
    if (token !== tokenVista) return;
    const i = el('img'); i.alt = alt; i.src = url; caja.replaceChildren(i); caja.classList.remove('cargando');
  }).catch((e) => { if (token === tokenVista) { caja.textContent = typeof e === 'string' ? e : 'No se pudo cargar la imagen.'; caja.classList.remove('cargando'); } });
}
function abrirVista(f, _origen) {
  const token = ++tokenVista, r = f.resultado;
  rutaVista = f.ruta;
  $('vista-titulo').textContent = f.nombre;
  const orig = columna('Original', `${f.ancho ? `${f.ancho} × ${f.alto} · ` : ''}${formatearPeso(r?.ok ? r.peso_antes : f.peso)}`, f.ruta);
  const cols = [orig];
  if (hayResultado(r)) {
    const pct = porcentajeAhorro(r.peso_antes, r.peso_despues);
    const res = columna('Resultado', `${formatearPeso(r.peso_despues)}${pct === null ? '' : ` · ${pct >= 0 ? `−${pct}` : `+${-pct}`}%`}`, r.salida);
    cols.push(res); cargarGrande(res.img, r.salida, token, 'Resultado');
  } else if (r?.ok && (r.ya_optimizado || r.omitido)) orig.c.append(el('p', 'chip-neutro', r.omitido ? 'Omitido · ya existe' : 'Ya optimizado · sin cambios'));
  cargarGrande(orig.img, f.ruta, token, 'Original');
  $('vista-cuerpo').className = `vista-cuerpo${cols.length > 1 ? ' doble' : ''}`;
  $('vista-cuerpo').replaceChildren(...cols.map((x) => x.c));
  if (!vista.open) vista.showModal();
  $('vista-cerrar').focus();
}
// Devuelve el foco a la miniatura de la misma fila (la lista se reconstruye, así que se busca por ruta).
vista.addEventListener('close', () => {
  tokenVista++;
  const m = [...document.querySelectorAll('.mini')].find((b) => b.dataset.ruta === rutaVista);
  (m ?? $('anadir')).focus();
});
$('vista-cerrar').addEventListener('click', () => vista.close());
// Trampa de foco: el único elemento enfocable es «Cerrar»; sin esto, Tab saldría a la interfaz del navegador.
vista.addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); $('vista-cerrar').focus(); } });
vista.addEventListener('click', (e) => { if (e.target === vista) vista.close(); }); // clic en el fondo

// Validación asociada (3.3.1): el campo que falla queda aria-invalid + descrito por #error y recibe el foco; el siguiente input lo limpia.
function marcarInvalidos(errores) {
  const campos = [...new Set(errores.map((x) => x.campo).filter(Boolean))].map($);
  campos.forEach((c) => { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', 'error'); });
  campos[0]?.focus();
}
$('ajustes').addEventListener('input', () => {
  $('ajustes').querySelectorAll('[aria-invalid]').forEach((c) => { c.removeAttribute('aria-invalid'); c.removeAttribute('aria-describedby'); });
});

// ───── Errores y progreso ─────
function mostrarError(e) { const p = $('error'); p.textContent = typeof e === 'string' ? e : (e?.message ?? 'Error desconocido.'); p.hidden = false; }
function ocultarError() { $('error').hidden = true; }
// Barra de metal líquido (WebGL2; si no hay, la propia crearBarra cae a un relleno CSS). Una nueva por lote:
// tras terminar() la barra queda «cerrada» y no se puede reabrir.
let barra = null;
function nuevaBarra() {
  barra?.destruir();
  barra = crearBarra({ alto: 56 });
  barra.el.setAttribute('role', 'progressbar'); barra.el.setAttribute('aria-label', 'Progreso del lote');
  barra.el.setAttribute('aria-valuemin', '0'); barra.el.setAttribute('aria-valuemax', '100'); barra.el.setAttribute('aria-valuenow', '0');
  $('barra').replaceChildren(barra.el);
}
// salpicar=false: avance continuo estimado (sin salpicadura ni aria, que solo cambian con eventos reales).
function setProgreso(pct, fin = false, salpicar = true) {
  if (fin) barra.terminar(); else barra.fijar(pct / 100, salpicar);
  $('pct').textContent = `${Math.round(pct)}%`;
  if (salpicar) barra.el.setAttribute('aria-valuenow', String(Math.round(pct)));
}
const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const PALABRA_INICIO = 'CONVERSOR DE IMAGEN';
function reiniciarResumen() { $('stats').hidden = true; titular.cambiar(PALABRA_INICIO, { rafagas: false }); }
function bloquear(on) {
  estado.procesando = on;
  $('cancelar').hidden = !on; $('comprimir').hidden = on;
  if (on) $('cancelar').disabled = false; // un lote anterior cancelado lo dejó deshabilitado
  $('ajustes').querySelectorAll('input, button').forEach((c) => { c.disabled = on; });
  if (!on) actualizarFormulario();
  pintarLista();
  // El botón pulsado acaba de ocultarse: el foco pasa al siguiente (solo si se perdió; no se roba a otro control).
  if (focoPerdido()) ($(on ? 'cancelar' : 'comprimir').disabled ? $('anadir') : $(on ? 'cancelar' : 'comprimir')).focus();
}

// ───── Confirmación de sobrescritura (<dialog> modal, mismo patrón que la vista previa) ─────
const confirmar = $('confirmar');
function confirmarSobrescritura() {
  return new Promise((resolver) => {
    confirmar.returnValue = ''; // Escape no lo cambia: sin esto quedaría el valor de la vez anterior
    confirmar.addEventListener('close', () => { $('comprimir').focus(); resolver(confirmar.returnValue === 'si'); }, { once: true });
    confirmar.showModal();
    $('confirmar-no').focus(); // Cancelar es lo predeterminado
  });
}
$('confirmar-no').addEventListener('click', () => confirmar.close('no'));
$('confirmar-si').addEventListener('click', () => confirmar.close('si'));
confirmar.addEventListener('click', (e) => { if (e.target === confirmar) confirmar.close('no'); });
// Trampa de foco entre los dos botones (si no, Tab saldría a la interfaz del navegador).
confirmar.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  const b = [$('confirmar-no'), $('confirmar-si')], i = b.indexOf(document.activeElement);
  b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
});

// ───── COMPRIMIR / CANCELAR ─────
let quitarProgreso = null, quitarFin = null;
$('comprimir').addEventListener('click', async () => {
  const ajustes = leerFormulario();
  const errores = erroresDeAjustes(ajustes);
  if (errores.length) { mostrarError(errores.map((x) => x.mensaje).join(' ')); marcarInvalidos(errores); return; }
  ocultarError();
  const rutas = estado.archivos.map((f) => f.ruta);
  // El motor resuelve enlaces simbólicos que la regla de texto no ve; si el comando falla, en la duda se avisa (true).
  if (puedeSobrescribirOriginales(ajustes, rutas) || (ajustes.si_existe === 'sobrescribir' && (await api.puedeSobrescribirOriginales(rutas, ajustes).catch(() => true)))) {
    if (!(await confirmarSobrescritura())) return;
  }
  const lote = estado.archivos;
  lote.forEach((f) => { f.resultado = null; f.enCurso = false; });
  estado.idLote = crypto.randomUUID();
  const id = estado.idLote;
  let cancelado = false;
  nuevaBarra(); $('stats').hidden = true; titular.cambiar('COMPRIMIENDO', { rafagas: true }); bloquear(true); setProgreso(0); $('estado').textContent = `Procesando 0 / ${lote.length}…`;
  // Progreso continuo: el motor solo avisa al terminar cada archivo; entre avisos se estima por tiempo (nucleo/progreso.js).
  const est = crearEstimador({ rutas: lote.map((f) => f.ruta), pesos: lote.map((f) => f.peso), concurrencia: Math.min(lote.length, navigator.hardwareConcurrency || 4), t0: performance.now() });
  const marcarEnCurso = () => { const en = new Set(est.enCurso()); lote.forEach((f) => { f.enCurso = !f.resultado && en.has(f.ruta); }); };
  const fraccion = (hechos) => (reducido() ? hechos / lote.length : est.fraccion(performance.now())); // reduced-motion: pasos reales
  marcarEnCurso(); pintarLista();
  // Sin movimiento reducido: la barra recibe el estimado cada 100 ms mientras dura el lote (sin rAF propio; el de la barra para al terminar).
  let tic = reducido() ? 0 : setInterval(() => setProgreso(100 * est.fraccion(performance.now()), false, false), 100);
  try {
    api.guardarAjustes(ajustes).catch(() => {}); // persistir es secundario: no bloquea el lote
    quitarProgreso = await api.alProgreso((p) => {
      if (p.id_lote !== id) return;
      const f = lote.find((x) => x.ruta === p.resultado.ruta);
      if (f) { f.resultado = p.resultado; f.enCurso = false; f.anim = p.resultado.ok ? 'barriendo' : 'entra-fila'; f.orden = 0; } // el barrido usa --c: el error tiene su propio estilo
      est.terminar(p.resultado.ruta, performance.now()); marcarEnCurso();
      setProgreso(100 * fraccion(p.hechos)); $('estado').textContent = `Procesando ${p.hechos} / ${p.total}…`; pintarLista();
    });
    quitarFin = await api.alFin((f) => { if (f.id_lote === id) cancelado = f.cancelado; });
    const resultados = await api.procesarLote(lote.map((f) => f.ruta), ajustes, id);
    clearInterval(tic); tic = 0; // antes de terminar(): un tic tardío reabriría el modo «lote»
    // Respaldo: si algún evento se perdió, el valor devuelto completa los resultados.
    for (const r of resultados) { const f = lote.find((x) => x.ruta === r.ruta); if (f && !f.resultado) f.resultado = r; }
    const s = resumenLote(resultados);
    // Cancelado: la barra se queda donde iba (no «termina» al 100 %).
    if (cancelado) { setProgreso(100 * resultados.length / lote.length); barra.detener(); } else setProgreso(100, true);
    titular.cambiar(tituloFinal(s, cancelado), { rafagas: false });
    $('s-archivos').textContent = String(s.hechos); $('s-ahorrado').textContent = formatearPeso(s.ahorrados); $('stats').hidden = false;
    $('estado').textContent = `${cancelado ? 'CANCELADO. ' : ''}${s.hechos} comprimidas${s.fallidos ? `, ${s.fallidos} con error` : ''}${s.yaOptimizados ? `, ${s.yaOptimizados} YA OPTIMIZADOS` : ''}${s.omitidos ? `, ${s.omitidos} OMITIDOS` : ''}. Ahorrado: ${formatearPeso(s.ahorrados)}${s.porcentaje === null ? '' : ` (${s.porcentaje}%)`}.`;
  } catch (e) {
    mostrarError(e); $('estado').textContent = 'El lote ha fallado.'; titular.cambiar('FALLÓ', { rafagas: false }); barra.detener();
  } finally {
    clearInterval(tic); quitarProgreso?.(); quitarFin?.();
    lote.forEach((f) => { f.enCurso = false; });
    bloquear(false);
  }
});
$('cancelar').addEventListener('click', async () => {
  $('cancelar').disabled = true; $('estado').textContent = 'Cancelando… los archivos en curso terminan.';
  try { await api.cancelarLote(estado.idLote); } catch (e) { mostrarError(e); }
});

// ───── Arranque ─────
(async () => {
  let a = ajustesPorDefecto();
  try { const g = await api.leerAjustes(); if (g) a = g; } catch { /* usa los de por defecto */ }
  pintarFormulario(a);
  nuevaBarra();
  await pintarTema();
  await api.alSoltar(anadir, (sobre) => $('zona-soltar').classList.toggle('sobre', sobre));
  if (esMock && /demo/.test(location.search)) await anadir(api.demo(Number(/demo=(\d+)/.exec(location.search)?.[1]) || 7));
  pintarLista();
})();
