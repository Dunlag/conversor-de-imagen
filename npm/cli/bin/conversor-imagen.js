#!/usr/bin/env node
'use strict';
const { spawnSync } = require('node:child_process');

const SOPORTADAS = ['linux-x64', 'linux-arm64', 'win32-x64', 'darwin-arm64', 'darwin-x64'];

// Devuelve la ruta del binario o lanza Error con un mensaje en español.
function resolverBinario({ env = process.env, platform = process.platform, arch = process.arch, resolve = require.resolve } = {}) {
  if (env.CONVERSOR_IMAGEN_BIN) return env.CONVERSOR_IMAGEN_BIN;
  const destino = `${platform}-${arch}`;
  if (!SOPORTADAS.includes(destino)) {
    throw new Error(`Plataforma no soportada: ${destino}. Soportadas: ${SOPORTADAS.join(', ')}.`);
  }
  const exe = platform === 'win32' ? 'conversor-imagen.exe' : 'conversor-imagen';
  try {
    return resolve(`@conversor-imagen/cli-${destino}/bin/${exe}`);
  } catch {
    throw new Error(
      `Falta el paquete @conversor-imagen/cli-${destino}. Reinstala sin --no-optional ` +
        `(o sin --omit=optional), o define CONVERSOR_IMAGEN_BIN con la ruta del binario.`
    );
  }
}

function main() {
  let bin;
  try {
    bin = resolverBinario();
  } catch (e) {
    console.error(`conversor-imagen: ${e.message}`);
    process.exit(1);
  }
  const r = spawnSync(bin, process.argv.slice(2), { stdio: 'inherit' });
  if (r.error) {
    console.error(`conversor-imagen: no se pudo ejecutar ${bin}: ${r.error.message}`);
    process.exit(1);
  }
  // shortcut: una señal se devuelve como 1, no se reenvía; mejorar si hace falta.
  process.exit(r.status ?? 1);
}

if (require.main === module) main();
module.exports = { resolverBinario, SOPORTADAS };
