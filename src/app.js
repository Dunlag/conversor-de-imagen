import { api, esMock } from './api.js';
import { crearTitular, crearBarra } from './fluido.js';
import { aplicarTema, TEMAS } from './tema.js';
import { huellaTema } from './tema-puro.js';
import { formatearPeso } from './nucleo/formato.js';
import { porcentajeAhorro, resumenLote, tituloFinal } from './nucleo/ahorro.js';
import { ajustesPorDefecto, validarAjustes } from './nucleo/ajustes.js';

const $ = (id) => document.getElementById(id);
const estado = { archivos: [], idLote: null, procesando: false };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const radio = (nombre) => document.querySelector(`input[name="${nombre}"]:checked`)?.value;
const marcar = (nombre, v) => { const r = document.querySelector(`input[name="${nombre}"][value="${v}"]`); if (r) r.checked = true; };
const num = (id) => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };

const titular = crearTitular('CONVERSOR DE IMAGEN', { max: 64 });
$('titular').append(titular.el);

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
  marcar('formato', a.formato); $('calidad').value = a.calidad; $('sin_perdida').checked = a.sin_perdida;
  $('objetivo').value = a.tamano_objetivo ? Math.round(a.tamano_objetivo / 1024) : '';
  const r = a.redimension; marcar('modo', r.modo);
  $('valor').value = r.valor ?? ''; $('r-ancho').value = r.ancho ?? ''; $('r-alto').value = r.alto ?? '';
  $('metadatos').checked = a.conservar_metadatos; $('carpeta').value = a.salida.carpeta ?? ''; $('sufijo').value = a.salida.sufijo;
  marcar('existe', a.si_existe); actualizarFormulario();
}
function actualizarFormulario() {
  $('calidad-v').textContent = $('calidad').value;
  $('calidad').disabled = $('sin_perdida').checked;
  const modo = radio('modo');
  const ver = (ids, v) => ids.forEach((id) => { $(id).hidden = !v; });
  ver(['l-valor', 'valor'], ['porcentaje', 'ancho', 'alto'].includes(modo));
  ver(['l-ancho', 'r-ancho', 'l-alto', 'r-alto'], modo === 'caja');
  $('fila-num').hidden = modo === 'ninguna';
  $('l-valor').textContent = modo === 'porcentaje' ? 'Porcentaje (1–100)' : `${modo === 'alto' ? 'Alto' : 'Ancho'} (px)`;
  $('aviso-sobrescribir').hidden = radio('existe') !== 'sobrescribir';
}
$('ajustes').addEventListener('input', actualizarFormulario);
$('ajustes').addEventListener('change', actualizarFormulario);
$('elegir-carpeta').addEventListener('click', async () => {
  try { const c = await api.elegirCarpeta(); if (c) $('carpeta').value = c; } catch (e) { mostrarError(e); }
});

// ───── Lista ─────
const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto !== undefined) e.textContent = texto; return e; };

function pintarLista() {
  const ul = $('lista');
  let buenas = 0; // las filas con error no consumen color: c1..c6 de las buenas no se desplazan
  ul.replaceChildren(...estado.archivos.map((f) => {
    const r = f.resultado;
    const li = el('li', 'fila' + (f.enCurso ? ' trabajando' : r ? (r.ok ? ` hecho c${1 + (buenas++ % 6)}` : ' fallo') : ''));
    // Animación de un solo uso (entrada o barrido): pintarLista reconstruye todo y no debe repetirla en cada fila.
    if (f.anim) { li.classList.add(f.anim); li.style.setProperty('--i', f.orden ?? 0); f.anim = null; }
    const nombre = el('div', 'nombre', f.nombre);
    // Texto, nunca HTML: nombres y errores vienen de Rust.
    if (r && !r.ok) nombre.append(el('small', '', r.error ?? 'Error desconocido.'));
    else if (r?.salida) nombre.append(el('small', '', `→ ${r.salida}`));
    const dims = f.ancho ? `${f.ancho} × ${f.alto}` : '—';
    const peso = r?.ok ? `${formatearPeso(r.peso_antes)} → ${formatearPeso(r.peso_despues)}` : formatearPeso(f.peso);
    const cola = el('div', 'cola');
    const pct = r?.ok ? porcentajeAhorro(r.peso_antes, r.peso_despues) : null;
    cola.append(pct === null ? el('span', 'mudo', f.enCurso ? '…' : r && !r.ok ? '✕ Error' : '') : el('span', 'chip', pct >= 0 ? `−${pct}%` : `+${-pct}%`));
    const quitar = el('button', 'quitar', '✕');
    quitar.type = 'button'; quitar.setAttribute('aria-label', `Quitar ${f.nombre}`); quitar.disabled = estado.procesando;
    quitar.addEventListener('click', () => { estado.archivos = estado.archivos.filter((x) => x !== f); pintarLista(); });
    cola.append(quitar);
    li.append(nombre, el('div', '', f.formato.toUpperCase()), el('div', '', dims), el('div', '', peso), cola);
    return li;
  }));
  const hay = estado.archivos.length > 0;
  $('vacio').hidden = hay; $('vaciar').hidden = !hay || estado.procesando;
  $('comprimir').disabled = !hay || estado.procesando;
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
function setProgreso(pct, fin = false) {
  if (fin) barra.terminar(); else barra.fijar(pct / 100);
  $('pct').textContent = `${Math.round(pct)}%`;
  barra.el.setAttribute('aria-valuenow', String(Math.round(pct)));
}
const PALABRA_INICIO = 'CONVERSOR DE IMAGEN';
function reiniciarResumen() { $('stats').hidden = true; titular.cambiar(PALABRA_INICIO, { rafagas: false }); }
function bloquear(on) {
  estado.procesando = on;
  $('cancelar').hidden = !on; $('comprimir').hidden = on;
  $('ajustes').querySelectorAll('input, button').forEach((c) => { c.disabled = on; });
  if (!on) actualizarFormulario();
  pintarLista();
}

// ───── COMPRIMIR / CANCELAR ─────
let quitarProgreso = null, quitarFin = null;
$('comprimir').addEventListener('click', async () => {
  const ajustes = leerFormulario();
  const errores = validarAjustes(ajustes);
  if (errores.length) { mostrarError(errores.join(' ')); return; }
  ocultarError();
  const lote = estado.archivos;
  lote.forEach((f) => { f.resultado = null; f.enCurso = false; });
  estado.idLote = crypto.randomUUID();
  const id = estado.idLote;
  let cancelado = false;
  nuevaBarra(); $('stats').hidden = true; titular.cambiar('COMPRIMIENDO', { rafagas: true }); bloquear(true); setProgreso(0); $('estado').textContent = `Procesando 0 / ${lote.length}…`;
  if (lote[0]) lote[0].enCurso = true; pintarLista();
  try {
    api.guardarAjustes(ajustes).catch(() => {}); // persistir es secundario: no bloquea el lote
    quitarProgreso = await api.alProgreso((p) => {
      if (p.id_lote !== id) return;
      const f = lote.find((x) => x.ruta === p.resultado.ruta);
      if (f) { f.resultado = p.resultado; f.enCurso = false; f.anim = p.resultado.ok ? 'barriendo' : 'entra-fila'; f.orden = 0; } // el barrido usa --c: el error tiene su propio estilo
      const sig = lote.find((x) => !x.resultado); if (sig) sig.enCurso = true;
      setProgreso(100 * p.hechos / p.total); $('estado').textContent = `Procesando ${p.hechos} / ${p.total}…`; pintarLista();
    });
    quitarFin = await api.alFin((f) => { if (f.id_lote === id) cancelado = f.cancelado; });
    const resultados = await api.procesarLote(lote.map((f) => f.ruta), ajustes, id);
    // Respaldo: si algún evento se perdió, el valor devuelto completa los resultados.
    for (const r of resultados) { const f = lote.find((x) => x.ruta === r.ruta); if (f && !f.resultado) f.resultado = r; }
    const s = resumenLote(resultados);
    // Cancelado: la barra se queda donde iba (no «termina» al 100 %).
    if (cancelado) { setProgreso(100 * resultados.length / lote.length); barra.detener(); } else setProgreso(100, true);
    titular.cambiar(tituloFinal(s, cancelado), { rafagas: false });
    $('s-archivos').textContent = String(s.hechos); $('s-ahorrado').textContent = formatearPeso(s.ahorrados); $('stats').hidden = false;
    $('estado').textContent = `${cancelado ? 'CANCELADO. ' : ''}${s.hechos} comprimidas${s.fallidos ? `, ${s.fallidos} con error` : ''}. Ahorrado: ${formatearPeso(s.ahorrados)}${s.porcentaje === null ? '' : ` (${s.porcentaje}%)`}.`;
  } catch (e) {
    mostrarError(e); $('estado').textContent = 'El lote ha fallado.'; titular.cambiar('FALLÓ', { rafagas: false }); barra.detener();
  } finally {
    quitarProgreso?.(); quitarFin?.();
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
  if (esMock && /demo/.test(location.search)) await anadir(api.demo());
  pintarLista();
})();
