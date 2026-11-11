// Limita cuántas tareas asíncronas corren a la vez; el resto espera en orden de llegada.
export function limitarConcurrencia(max) {
  let activas = 0;
  const espera = [];
  const siguiente = () => { while (activas < max && espera.length) espera.shift()(); };
  return (tarea) => new Promise((resolver, rechazar) => {
    espera.push(() => {
      activas++;
      Promise.resolve().then(tarea).then(resolver, rechazar).finally(() => { activas--; siguiente(); });
    });
    siguiente();
  });
}
