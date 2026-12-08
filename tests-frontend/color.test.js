import test from 'node:test';
import assert from 'node:assert/strict';
import { hexARgb, rgbAHex, mezclar, luminosidad } from '../src/nucleo/color.js';

test('hexARgb', () => {
  assert.deepEqual(hexARgb('#ff8000'), [255, 128, 0]);
  assert.deepEqual(hexARgb('#f80'), [255, 136, 0]);
  assert.deepEqual(hexARgb('#FFFFFF'), [255, 255, 255]);
});

test('rgbAHex', () => {
  assert.equal(rgbAHex([0, 15.6, 255]), '#0010ff');
  assert.deepEqual(rgbAHex([255, 128, 0]), '#ff8000');
  assert.deepEqual(hexARgb(rgbAHex([255, 128, 0])), [255, 128, 0]);
});

test('mezclar', () => {
  assert.equal(mezclar('#ff0000', '#00ff00', 0), '#ff0000');
  assert.equal(mezclar('#ff0000', '#00ff00', 1), '#00ff00');
  assert.equal(mezclar('#ffffff', '#000000', 0.5), '#808080');
});

test('luminosidad', () => {
  assert.ok(Math.abs(luminosidad('#000000') - 0) < 1e-9);
  assert.ok(Math.abs(luminosidad('#ffffff') - 1) < 1e-9);
  assert.ok(luminosidad('#00ff00') > luminosidad('#ff0000'));
});
