import test from 'node:test';
import assert from 'node:assert/strict';
import { limitarConcurrencia } from '../src/nucleo/cola.js';
import { formatearPeso } from '../src/nucleo/formato.js';
import { porcentajeAhorro, resumenLote, tituloFinal, hayResultado, textoEstado } from '../src/nucleo/ahorro.js';
import { ajustesPorDefecto, validarAjustes, erroresDeAjustes } from '../src/nucleo/ajustes.js';
import { resolverTema } from '../src/tema-puro.js';

test('formatearPeso', () => {
  assert.equal(formatearPeso(0), '0 B');
  assert.equal(formatearPeso(1023), '1023 B');
  assert.equal(formatearPeso(1536), '1,5 KB');
  assert.equal(formatearPeso(4123456), '3,9 MB');
  assert.equal(formatearPeso(300 * 1024 * 1024), '300 MB');
  assert.equal(formatearPeso(-1), '—');
  assert.equal(formatearPeso(NaN), '—');
});

test('porcentajeAhorro', () => {
  assert.equal(porcentajeAhorro(1000, 250), 75);
  assert.equal(porcentajeAhorro(1000, 1100), -10);
  assert.equal(porcentajeAhorro(0, 10), null);
  assert.equal(porcentajeAhorro(100, undefined), null);
});

test('resumenLote ignora fallidos en los bytes', () => {
  const r = resumenLote([
    { ok: true, peso_antes: 1000, peso_despues: 400 },
    { ok: true, peso_antes: 500, peso_despues: 100 },
    { ok: false, peso_antes: 9999, peso_despues: 0, error: 'x' },
  ]);
  assert.deepEqual([r.hechos, r.fallidos, r.ahorrados, r.porcentaje], [2, 1, 1000, 67]);
});

test('validarAjustes', () => {
  assert.deepEqual(validarAjustes(ajustesPorDefecto()), []);
  const mal = (cambio) => validarAjustes({ ...ajustesPorDefecto(), ...cambio }).length;
  assert.equal(mal({ calidad: 0 }), 1);
  assert.equal(mal({ calidad: 101 }), 1);
  assert.equal(mal({ calidad: 0, sin_perdida: true }), 0); // sin pérdida ignora calidad
  assert.equal(mal({ formato: 'avif' }), 1);
  assert.equal(mal({ tamano_objetivo: 0 }), 1);
  assert.equal(mal({ redimension: { modo: 'porcentaje', valor: 150 } }), 1);
  assert.equal(mal({ redimension: { modo: 'ancho', valor: 1280 } }), 0);
  assert.equal(mal({ redimension: { modo: 'caja', ancho: 10 } }), 1);
  assert.equal(mal({ salida: { carpeta: null, sufijo: '../x' } }), 1);
  assert.equal(mal({ si_existe: 'borrar' }), 1);
});

test('resolverTema', () => {
  assert.equal(resolverTema('claro', true), 'claro');
  assert.equal(resolverTema('sistema', true), 'oscuro');
  assert.equal(resolverTema('???', false), 'claro');
});

import { huellaTema } from '../src/tema-puro.js';
test('huellaTema: igual si no cambia (aunque cambie el orden de claves) y distinta si cambia algo', () => {
  const o = { nombre: 'x', modo: 'oscuro', colores: { background: '#000', foreground: '#fff' } };
  const reorden = { ...o, colores: { foreground: '#fff', background: '#000' } };
  assert.equal(huellaTema('sistema', o, false), huellaTema('sistema', reorden, true));
  assert.notEqual(huellaTema('sistema', o, false), huellaTema('sistema', { ...o, colores: { ...o.colores, background: '#111' } }, false));
  assert.notEqual(huellaTema('sistema', o, false), huellaTema('sistema', { ...o, modo: 'claro' }, false));
  assert.notEqual(huellaTema('sistema', o, false), huellaTema('claro', o, false));
  assert.notEqual(huellaTema('sistema', null, true), huellaTema('sistema', null, false)); // sin Omarchy manda el SO
  assert.equal(huellaTema('oscuro', o, true), huellaTema('oscuro', null, false)); // fijo: Omarchy no cuenta
});

test('resumenLote: ya_optimizado cuenta 0 bytes y se menciona aparte', () => {
  const r = resumenLote([
    { ok: true, peso_antes: 1000, peso_despues: 400 },
    { ok: true, peso_antes: 700, peso_despues: 700, ya_optimizado: true },
  ]);
  assert.deepEqual([r.hechos, r.yaOptimizados, r.ahorrados, r.porcentaje], [1, 1, 600, 60]);
  const solo = resumenLote([{ ok: true, peso_antes: 700, peso_despues: 700, ya_optimizado: true }]);
  assert.equal(solo.ahorrados, 0);
  assert.equal(tituloFinal(solo, false), 'SIN CAMBIOS');
  assert.equal(tituloFinal(resumenLote([{ ok: false }]), false), 'FALLÓ');
});

test('resumenLote: omitidos aparte, sin bytes ni hechos/fallidos; titular sin FALLÓ', () => {
  const om = { ok: true, omitido: true, salida: '', peso_antes: 500, peso_despues: 500, error: null };
  const r = resumenLote([{ ok: true, peso_antes: 1000, peso_despues: 400 }, om]);
  assert.deepEqual([r.hechos, r.fallidos, r.omitidos, r.ahorrados], [1, 0, 1, 600]);
  const solo = resumenLote([om]);
  assert.deepEqual([solo.hechos, solo.fallidos, solo.omitidos, solo.bytesAntes], [0, 0, 1, 0]);
  assert.equal(tituloFinal(solo, false), 'SIN CAMBIOS');
  assert.equal(tituloFinal(resumenLote([om, { ok: false }]), false), 'FALLÓ');
});

test('textoEstado', () => {
  const normal = { hechos: 2, fallidos: 0, yaOptimizados: 0, omitidos: 0, ahorrados: 600, porcentaje: 60 };
  assert.equal(textoEstado(normal, false), '2 comprimidas. Ahorrado: 600 B (60%).');
  assert.equal(
    textoEstado({ hechos: 3, fallidos: 1, yaOptimizados: 2, omitidos: 4, ahorrados: 100, porcentaje: 10 }, false),
    '3 comprimidas, 1 con error, 2 YA OPTIMIZADOS, 4 OMITIDOS. Ahorrado: 100 B (10%).',
  );
  assert.equal(textoEstado(normal, true), 'CANCELADO. 2 comprimidas. Ahorrado: 600 B (60%).');
  assert.equal(textoEstado({ ...normal, porcentaje: null }, false), '2 comprimidas. Ahorrado: 600 B.');
  assert.equal(
    textoEstado({ hechos: 1, fallidos: 0, yaOptimizados: 0, omitidos: 0, ahorrados: -2048, porcentaje: -10 }, false),
    '1 comprimidas. Ocupa 2,0 KB más (+10%).',
  );
});

test('hayResultado', () => {
  assert.equal(hayResultado({ ok: true, omitido: true, salida: '' }), false);
  assert.equal(hayResultado({ ok: true, salida: '/b/x.webp', ya_optimizado: false }), true);
  assert.equal(hayResultado({ ok: true, salida: '/a/x.png', ya_optimizado: true }), false);
  assert.equal(hayResultado({ ok: false, salida: null }), false);
  assert.equal(hayResultado(null), false);
});

test('limitarConcurrencia nunca pasa del máximo y completa todo', async () => {
  const lim = limitarConcurrencia(4);
  let activas = 0, pico = 0;
  const tarea = (n) => lim(async () => { activas++; pico = Math.max(pico, activas); await new Promise((r) => setTimeout(r, 5)); activas--; return n; });
  const res = await Promise.all(Array.from({ length: 20 }, (_, n) => tarea(n)));
  assert.equal(pico, 4);
  assert.deepEqual(res, Array.from({ length: 20 }, (_, n) => n));
  await assert.rejects(lim(() => { throw new Error('x'); }), /x/);
  assert.equal(await lim(() => 7), 7); // un fallo no bloquea la cola
});

import { crearEstimador, TOPE } from '../src/nucleo/progreso.js';
import { dimensionesResultantes, escalaDibujo } from '../src/nucleo/redimension.js';
import { tiraCalidad } from '../src/nucleo/ascii.js';
import { limitarCalidad, parsearCalidad, esCalidadExacta, ajustarCalidad } from '../src/nucleo/calidad.js';
import { readFileSync } from 'node:fs';
import { contraste, textoSobre, ajustarContraste, tokensDeOmarchy } from '../src/omarchy.js';
import { textoLista, nombreArchivo } from '../src/nucleo/formato.js';
import { puedeSobrescribirOriginales } from '../src/nucleo/sobrescritura.js';
import { segmentosEncendidos } from '../src/nucleo/medidor.js';

test('progreso: monótono, nunca >TOPE por archivo en curso y converge sin llegar a 1', () => {
  const MB = 1048576;
  const e = crearEstimador({ rutas: ['a', 'b'], pesos: [2 * MB, 2 * MB], concurrencia: 2 });
  let ant = 0;
  for (let t = 0; t <= 600000; t += 250) { const f = e.fraccion(t); assert.ok(f >= ant); ant = f; }
  assert.ok(ant <= TOPE + 1e-9 && ant > TOPE - 0.01); // 2 en curso: cada uno ≤ 0,9
  e.terminar('a', 1000); const tras = e.fraccion(1000);
  assert.ok(tras >= ant); // terminar uno no retrocede
  e.terminar('b', 1200);
  assert.ok(e.fraccion(1200) <= 0.99 && e.fraccion(5e6) <= 0.99); // el 1 lo pone lote:fin
});

test('progreso: con N hilos solo N archivos en curso y el siguiente arranca al liberarse', () => {
  const e = crearEstimador({ rutas: ['a', 'b', 'c', 'd'], pesos: [1e6, 1e6, 1e6, 1e6], concurrencia: 2 });
  assert.deepEqual(e.enCurso(), ['a', 'b']);
  e.terminar('b', 300);
  assert.deepEqual(e.enCurso(), ['a', 'c']);
  e.terminar('zzz', 400); // desconocido: se ignora
  assert.deepEqual(e.enCurso(), ['a', 'c']);
});

test('progreso: aprende ms/MB de los terminados (archivos lentos → estimación más lenta)', () => {
  const MB = 1048576;
  const e = crearEstimador({ rutas: ['a', 'b'], pesos: [MB, MB], concurrencia: 1 });
  const antes = e.msPorMb();
  e.terminar('a', 5000);
  assert.ok(e.msPorMb() > antes * 3);
});

test('redimensión: dimensiones resultantes', () => {
  assert.deepEqual(dimensionesResultantes({ modo: 'porcentaje', valor: 50 }, 3000, 2000), { escala: 0.5, ancho: 1500, alto: 1000 });
  assert.equal(dimensionesResultantes({ modo: 'ancho', valor: 600 }, 3000, 2000).alto, 400);
  assert.equal(dimensionesResultantes({ modo: 'alto', valor: 500 }, 3000, 2000).ancho, 750);
  assert.deepEqual(dimensionesResultantes({ modo: 'caja', ancho: 1000, alto: 1000 }, 3000, 2000), { escala: 1 / 3, ancho: 1000, alto: 667 });
  assert.equal(dimensionesResultantes({ modo: 'ancho', valor: null }, 3000, 2000), null);
  assert.equal(dimensionesResultantes({ modo: 'ninguna' }, 10, 10).escala, 1);
  assert.equal(dimensionesResultantes({ modo: 'porcentaje', valor: 50 }, 0, 0), null);
  assert.equal(escalaDibujo(2), 1);
});

test('tira ASCII: ancho fijo, la densidad sube con la calidad y sin pérdida es llena', () => {
  const dens = (s) => [...s].reduce((a, c) => a + ' .:-=+*#%@'.indexOf(c), 0);
  assert.equal(tiraCalidad(50).length, 32);
  assert.ok(dens(tiraCalidad(10)) < dens(tiraCalidad(50)) && dens(tiraCalidad(50)) < dens(tiraCalidad(95)));
  assert.equal(tiraCalidad(0), ' '.repeat(32));
  assert.equal(tiraCalidad(10, true), '@'.repeat(32));
  assert.equal(tiraCalidad(60), tiraCalidad(60)); // determinista
});

test('medidor segmentado', () => {
  assert.equal(segmentosEncendidos(null), 0);
  assert.equal(segmentosEncendidos(1), 1);
  assert.equal(segmentosEncendidos(100), 6);
  assert.equal(segmentosEncendidos(1e9), 12);
});

test('limitarCalidad', () => {
  assert.equal(limitarCalidad(50), 50);
  assert.equal(limitarCalidad(0), 1);
  assert.equal(limitarCalidad(-20), 1);
  assert.equal(limitarCalidad(150), 100);
  assert.equal(limitarCalidad(49.5), 50);
  assert.equal(limitarCalidad(99.4), 99);
});

test('calidad: parseo, clamp, exactitud y flechas', () => {
  assert.equal(parsearCalidad(''), null);
  assert.equal(parsearCalidad('  '), null);
  assert.equal(parsearCalidad('abc'), null);
  assert.equal(parsearCalidad('0'), 1);
  assert.equal(parsearCalidad('150'), 100);
  assert.equal(parsearCalidad('-5'), 1);
  assert.equal(parsearCalidad('72.6'), 73);
  assert.equal(parsearCalidad(' 42 '), 42);
  assert.equal(esCalidadExacta('5'), true);
  assert.equal(esCalidadExacta('0'), false);
  assert.equal(esCalidadExacta('150'), false);
  assert.equal(esCalidadExacta(''), false);
  assert.equal(ajustarCalidad(100, 1), 100);
  assert.equal(ajustarCalidad(5, -10), 1);
  assert.equal(ajustarCalidad(50, 10), 60);
  assert.equal(ajustarCalidad(NaN, 1), 2);
});

test('tira ASCII: longitud exacta con cualquier ancho y q=100 todo denso', () => {
  for (const w of [1, 7, 32, 80, 137, 300]) {
    for (const q of [0, 1, 37, 99, 100]) assert.equal(tiraCalidad(q, false, w).length, w);
    assert.equal(tiraCalidad(100, false, w), '@'.repeat(w));
    assert.equal(tiraCalidad(50, true, w), '@'.repeat(w));
  }
  assert.ok(tiraCalidad(99.5, false, 80).includes('@')); // cerca de 100 casi todo denso, sin salto
});

test('puedeSobrescribirOriginales', () => {
  const a = (si_existe, sufijo, carpeta = null) => ({ si_existe, salida: { sufijo, carpeta } });
  const rutas = ['/fotos/a.jpg', '/fotos/b.png'];
  assert.equal(puedeSobrescribirOriginales(a('sobrescribir', ''), rutas), true);
  assert.equal(puedeSobrescribirOriginales(a('sobrescribir', '_min'), rutas), false);
  assert.equal(puedeSobrescribirOriginales(a('renombrar', ''), rutas), false); // el motor renombra
  assert.equal(puedeSobrescribirOriginales(a('omitir', ''), rutas), false);
  assert.equal(puedeSobrescribirOriginales(a('sobrescribir', '', '/otra'), rutas), false);
  assert.equal(puedeSobrescribirOriginales(a('sobrescribir', '', '/fotos/'), rutas), true); // = carpeta del original
  assert.equal(puedeSobrescribirOriginales(a('sobrescribir', '', '/fotos'), ['/otra/x.jpg', '/fotos/y.jpg']), true); // basta uno
  assert.equal(puedeSobrescribirOriginales(a('sobrescribir', '', '/otra'), []), true); // sin archivos: en la duda
  assert.equal(puedeSobrescribirOriginales(a('sobrescribir', '', '/'), ['/x.jpg']), true);
});

test('textoLista anuncia el número de imágenes', () => {
  assert.equal(textoLista(0), 'La lista está vacía.');
  assert.equal(textoLista(1), '1 imagen en la lista.');
  assert.equal(textoLista(5), '5 imágenes en la lista.');
});

// Contraste WCAG 1.4.3: el texto de cada acento (c0..c6, error y avisos en rojo) sale de estilos.css y debe llegar a 4,5:1.
test('contraste de texto sobre cada acento ≥ 4,5:1 (tema claro y oscuro)', () => {
  const css = readFileSync(new URL('../src/estilos.css', import.meta.url), 'utf8');
  const raiz = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
  const v = (n) => new RegExp(`--${n}: (#[0-9a-fA-F]{3,6})`).exec(raiz)?.[1];
  const normal = (h) => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h);
  const texto = (n) => normal(v(`sobre-${n}`) ?? v(['amarillo', 'menta', 'naranja', 'magenta', 'rojo'].includes(n) ? 'sobre-color-claro' : 'sobre-color-oscuro'));
  const bajos = [];
  for (const n of ['rojo', 'azul', 'amarillo', 'magenta', 'menta', 'naranja', 'verde']) {
    const r = contraste(normal(v(n)), texto(n));
    if (r < 4.5) bajos.push(`${n} ${r.toFixed(2)}`);
  }
  assert.deepEqual(bajos, []);
});

// Suelo de contraste con Omarchy (1.4.3 / 1.4.11): paletas reales de Omarchy con tonos de bajo contraste.
const TEMAS_OMARCHY = {
 "miasma": {
  "accent": "#78824b",
  "background": "#222222",
  "foreground": "#c2c2b0",
  "red": "#685742",
  "yellow": "#b36d43",
  "orange": "#8d6242",
  "green": "#5f875f",
  "cyan": "#c9a554",
  "blue": "#78824b",
  "magenta": "#bb7744"
 },
 "rose-pine": {
  "accent": "#56949f",
  "background": "#faf4ed",
  "foreground": "#575279",
  "red": "#b4637a",
  "yellow": "#ea9d34",
  "orange": "#cf8057",
  "green": "#286983",
  "cyan": "#d7827e",
  "blue": "#56949f",
  "magenta": "#907aa9"
 },
 "catppuccin-latte": {
  "accent": "#1e66f5",
  "background": "#eff1f5",
  "foreground": "#4c4f69",
  "red": "#d20f39",
  "yellow": "#df8e1d",
  "orange": "#d84e2b",
  "green": "#40a02b",
  "cyan": "#179299",
  "blue": "#1e66f5",
  "magenta": "#ea76cb"
 },
 "solitude": {
  "accent": "#798186",
  "background": "#101315",
  "foreground": "#cacccc",
  "red": "#565d60",
  "yellow": "#d9dbdc",
  "green": "#9fa5a9",
  "cyan": "#707070",
  "blue": "#798186",
  "magenta": "#aeaeae"
 }
};
const MODOS_OMARCHY = {"miasma": "oscuro", "rose-pine": "claro", "catppuccin-latte": "claro", "solitude": "oscuro"};
test('textoSobre y ajustarContraste garantizan el mínimo', () => {
  assert.equal(textoSobre('#ffffff', '#0a0a0a', '#f2f1ed'), '#0a0a0a');
  assert.ok(contraste('#808080', textoSobre('#808080', '#777777', '#888888')) >= 4.5); // ningún candidato sirve → negro o blanco
  assert.ok(contraste(ajustarContraste('#444444', '#0b0b0d', 3), '#0b0b0d') >= 3); // aclara hasta cumplir
  assert.equal(ajustarContraste('#ffffff', '#000000', 3), '#ffffff'); // ya cumple: no se toca
  const c = ajustarContraste('#7a7a7a', '#808080', 3); assert.ok(contraste(c, '#808080') >= 3);
});
test('tokensDeOmarchy: rojo ≥3:1, tinta suave ≥4,5:1 y texto sobre cada acento ≥4,5:1', () => {
  for (const [n, colores] of Object.entries(TEMAS_OMARCHY)) {
    const v = tokensDeOmarchy({ modo: MODOS_OMARCHY[n], colores }).variables;
    assert.ok(contraste(v['--rojo'], v['--papel']) >= 3, n + ' rojo');
    assert.ok(contraste(v['--tinta-suave'], v['--papel']) >= 4.5, n + ' tinta suave');
    for (const a of ['rojo', 'azul', 'amarillo', 'magenta', 'menta', 'naranja', 'verde', 'info']) assert.ok(contraste(v['--' + a], v['--sobre-' + a]) >= 4.5, n + ' ' + a);
  }
});

test('erroresDeAjustes devuelve el id del campo que falla', () => {
  const campo = (cambio) => erroresDeAjustes({ ...ajustesPorDefecto(), ...cambio }).map((x) => x.campo);
  assert.deepEqual(campo({}), []);
  assert.deepEqual(campo({ calidad: 0 }), ['calidad-n']);
  assert.deepEqual(campo({ tamano_objetivo: 0 }), ['objetivo']);
  assert.deepEqual(campo({ redimension: { modo: 'porcentaje', valor: 150 } }), ['valor']);
  assert.deepEqual(campo({ redimension: { modo: 'caja', ancho: 10 } }), ['r-alto']);
  assert.deepEqual(campo({ redimension: { modo: 'caja', alto: 10 } }), ['r-ancho']);
  assert.deepEqual(campo({ salida: { carpeta: null, sufijo: '../x' } }), ['sufijo']);
  assert.deepEqual(campo({ si_existe: 'borrar' }), [null]); // grupo de radios: sin campo único
});

test('nombreArchivo deja solo el nombre de la ruta', () => {
  assert.equal(nombreArchivo('/home/dunlag/Projects/Creador de videos/e03_multi_min.png'), 'e03_multi_min.png');
  assert.equal(nombreArchivo('C:\\fotos\\a.jpg'), 'a.jpg');
  assert.equal(nombreArchivo('solo.png'), 'solo.png');
  assert.equal(nombreArchivo('/dir/'), 'dir');
  assert.equal(nombreArchivo(null), '');
});

test('puedeSobrescribirOriginales con rutas de Windows y POSIX', () => {
  const a = (carpeta) => ({ si_existe: 'sobrescribir', salida: { sufijo: '', carpeta } });
  const p = (carpeta, rutas) => puedeSobrescribirOriginales(a(carpeta), rutas);
  // Windows: separadores \ y /, mixtos, barra final, mayúsculas
  assert.equal(p('C:\\Users\\x', ['C:\\Users\\x\\foto.png']), true);
  assert.equal(p('C:/Users/x', ['C:\\Users\\x\\foto.png']), true);
  assert.equal(p('C:\\Users\\x\\', ['C:/Users/x/foto.png']), true);
  assert.equal(p('c:\\users\\X', ['C:\\Users\\x\\foto.png']), true); // Windows no distingue mayúsculas
  assert.equal(p('C:\\Users\\x\\\\fotos', ['C:\\Users\\x\\fotos\\a.png']), true); // barras dobles
  assert.equal(p('D:\\salida', ['C:\\Users\\x\\foto.png']), false); // otra unidad
  assert.equal(p('C:\\Users\\y', ['C:\\Users\\x\\foto.png']), false);
  assert.equal(p('C:\\Users\\x\\sub', ['C:\\Users\\x\\foto.png']), false); // subcarpeta: no es la del original
  assert.equal(p('C:\\', ['C:\\foto.png']), true); // raíz de unidad
  assert.equal(p('C:', ['C:\\foto.png']), true);
  assert.equal(p('C:\\Users\\x\\..\\x', ['C:\\Users\\x\\foto.png']), true); // '..' resuelto
  // UNC
  assert.equal(p('\\\\srv\\share\\fotos', ['\\\\srv\\share\\fotos\\a.png']), true);
  assert.equal(p('\\\\SRV\\Share\\fotos', ['\\\\srv\\share\\fotos\\a.png']), true);
  assert.equal(p('\\\\srv\\otro\\fotos', ['\\\\srv\\share\\fotos\\a.png']), false);
  // POSIX: sensible a mayúsculas y sin tocar la raíz
  assert.equal(p('/Fotos', ['/fotos/a.jpg']), false);
  assert.equal(p('/fotos//', ['/fotos/a.jpg']), true);
  assert.equal(p('/fotos/./x/..', ['/fotos/a.jpg']), true);
  assert.equal(p('/', ['/a.jpg']), true);
  assert.equal(p('/', ['/fotos/a.jpg']), false);
  // en la duda: sin archivos, sí
  assert.equal(p('D:\\salida', []), true);
});
