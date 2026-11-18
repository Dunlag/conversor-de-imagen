#!/usr/bin/env node
// Uso: node npm/scripts/preparar-paquete.mjs --version 1.2.3 [--target <triple> --binario <ruta>]
// Fija la versión en todos los paquetes y, si hay target+binario, copia el binario al paquete de plataforma.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, chmodSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGETS = {
  'x86_64-unknown-linux-gnu': 'linux-x64',
  'aarch64-unknown-linux-gnu': 'linux-arm64',
  'x86_64-pc-windows-msvc': 'win32-x64',
  'aarch64-apple-darwin': 'darwin-arm64',
  'x86_64-apple-darwin': 'darwin-x64',
};

function fallar(msg) {
  console.error(`preparar-paquete: ${msg}`);
  process.exit(2);
}

const { values } = parseArgs({ options: { version: { type: 'string' }, target: { type: 'string' }, binario: { type: 'string' } } });
if (!values.version || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(values.version)) fallar('falta --version con formato semver (p. ej. 1.2.3).');
if (!!values.target !== !!values.binario) fallar('--target y --binario van juntos.');

const dirs = ['cli', ...Object.values(TARGETS).map((d) => `cli-${d}`)];
for (const d of dirs) {
  const ruta = join(RAIZ, d, 'package.json');
  const pkg = JSON.parse(readFileSync(ruta, 'utf8'));
  pkg.version = values.version;
  for (const dep of Object.keys(pkg.optionalDependencies ?? {})) pkg.optionalDependencies[dep] = values.version;
  writeFileSync(ruta, JSON.stringify(pkg, null, 2) + '\n');
}
console.log(`Versión ${values.version} fijada en ${dirs.length} paquetes.`);

if (values.target) {
  const plataforma = TARGETS[values.target];
  if (!plataforma) fallar(`target desconocido: ${values.target}. Válidos: ${Object.keys(TARGETS).join(', ')}.`);
  if (!existsSync(values.binario)) fallar(`no existe el binario: ${values.binario}`);
  const destinoDir = join(RAIZ, `cli-${plataforma}`, 'bin');
  const destino = join(destinoDir, plataforma.startsWith('win32') ? 'conversor-imagen.exe' : 'conversor-imagen');
  mkdirSync(destinoDir, { recursive: true });
  copyFileSync(values.binario, destino);
  chmodSync(destino, 0o755);
  console.log(`Binario copiado a ${destino}`);
}
