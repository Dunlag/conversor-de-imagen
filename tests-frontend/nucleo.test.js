import test from 'node:test';
import assert from 'node:assert/strict';
import { limitarConcurrencia } from '../src/nucleo/cola.js';
import { formatearPeso } from '../src/nucleo/formato.js';
import { porcentajeAhorro, resumenLote, tituloFinal, hayResultado } from '../src/nucleo/ahorro.js';
import { ajustesPorDefecto, validarAjustes } from '../src/nucleo/ajustes.js';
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

test('hayResultado', () => {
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
