'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolverBinario } = require('../bin/conversor-imagen.js');

const LANZADOR = path.join(__dirname, '..', 'bin', 'conversor-imagen.js');

test('resuelve el paquete de la plataforma (simulado)', () => {
  const pedidos = [];
  const resolve = (p) => (pedidos.push(p), `/x/${p}`);
  assert.strictEqual(
    resolverBinario({ env: {}, platform: 'linux', arch: 'arm64', resolve }),
    '/x/@conversor-imagen/cli-linux-arm64/bin/conversor-imagen'
  );
  resolverBinario({ env: {}, platform: 'win32', arch: 'x64', resolve });
  assert.strictEqual(pedidos[1], '@conversor-imagen/cli-win32-x64/bin/conversor-imagen.exe');
});

test('CONVERSOR_IMAGEN_BIN tiene prioridad', () => {
  const resolve = () => assert.fail('no debe resolver');
  assert.strictEqual(resolverBinario({ env: { CONVERSOR_IMAGEN_BIN: '/mi/bin' }, platform: 'freebsd', arch: 'x64', resolve }), '/mi/bin');
});

test('plataforma no soportada: error claro', () => {
  assert.throws(() => resolverBinario({ env: {}, platform: 'freebsd', arch: 'x64' }), /Plataforma no soportada: freebsd-x64/);
});

test('falta el paquete: error claro', () => {
  const resolve = () => { throw new Error('MODULE_NOT_FOUND'); };
  assert.throws(() => resolverBinario({ env: {}, platform: 'linux', arch: 'x64', resolve }), /Falta el paquete @conversor-imagen\/cli-linux-x64/);
});

test('el código de salida del binario se propaga y los argumentos llegan', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-'));
  const falso = path.join(dir, 'falso.sh');
  fs.writeFileSync(falso, '#!/bin/sh\necho "args: $@"\nexit 3\n', { mode: 0o755 });
  const r = spawnSync(process.execPath, [LANZADOR, 'info', 'a.jpg'], {
    env: { ...process.env, CONVERSOR_IMAGEN_BIN: falso },
    encoding: 'utf8',
  });
  fs.rmSync(dir, { recursive: true });
  assert.strictEqual(r.status, 3);
  assert.match(r.stdout, /args: info a\.jpg/);
});

test('sin binario instalado, sale con 1 y mensaje en stderr', () => {
  const env = { ...process.env };
  delete env.CONVERSOR_IMAGEN_BIN;
  const r = spawnSync(process.execPath, [LANZADOR], { env, encoding: 'utf8' });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /conversor-imagen: (Falta el paquete|Plataforma no soportada)/);
});
