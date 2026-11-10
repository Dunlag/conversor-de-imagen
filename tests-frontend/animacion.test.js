import test from 'node:test';
import assert from 'node:assert/strict';
import { faseMorph, faseEntrada, faseRafaga, tamanoPalabra, partirTitular } from '../src/animacion.js';
import { alfaASdf } from '../src/sdf.js';
import { tituloFinal } from '../src/nucleo/ahorro.js';

test('faseMorph: empieza en 0, termina en 1 y agita más en medio', () => {
  assert.deepEqual([faseMorph(0).morph, faseMorph(0).fin], [0, false]);
  assert.deepEqual([faseMorph(1100).morph, faseMorph(1100).fin], [1, true]);
  assert.ok(faseMorph(550).wob > 0.99 && faseMorph(0).wob === 0);
});
test('faseEntrada y faseRafaga terminan asentadas', () => {
  assert.equal(faseEntrada(0).glitch, 1);
  assert.deepEqual([faseEntrada(900).glitch, faseEntrada(900).fin], [0, true]);
  assert.ok(faseRafaga(1000).fin);
});
test('tamanoPalabra respeta el tope propio (titular compacto) y el ancho', () => {
  const m = { anchoEm: 7.5, altoEm: 0.8, grande: false };
  assert.equal(tamanoPalabra(1200, 800, { ...m, max: 88 }), 88);
  assert.ok(tamanoPalabra(300, 800, { ...m, max: 88 }) <= 300 / 7.5 + 1e-9); // en ancho estrecho, encoge
  assert.ok(tamanoPalabra(1200, 800, { ...m, grande: true }) > 88);
});
test('partirTitular no toca textos de una palabra o con salto', () => {
  assert.equal(partirTitular('AUDITANDO', 800), 'AUDITANDO');
  assert.equal(partirTitular('A\nB', 800), 'A\nB');
});
test('alfaASdf: 0.5 en el borde, más dentro que fuera', () => {
  const w = 8, h = 1, alfa = new Uint8Array([0, 0, 0, 0, 255, 255, 255, 255]);
  const sdf = alfaASdf(alfa, w, h, 4);
  assert.ok(sdf[7] > sdf[4] && sdf[4] > 127 && sdf[3] < 128 && sdf[0] < sdf[3]);
});
test('tituloFinal', () => {
  assert.equal(tituloFinal({ hechos: 3, porcentaje: 75 }, false), 'AHORRADO 75%');
  assert.equal(tituloFinal({ hechos: 3, porcentaje: -4 }, false), 'SIN AHORRO');
  assert.equal(tituloFinal({ hechos: 0, porcentaje: null }, false), 'FALLÓ');
  assert.equal(tituloFinal({ hechos: 2, porcentaje: 50 }, true), 'CANCELADO');
});
