// Lógica pura: ahorro por archivo y resumen del lote.
import { formatearPeso } from './formato.js';
// Porcentaje entero ahorrado; negativo si el resultado pesa más. null si no hay datos válidos.
export function porcentajeAhorro(antes, despues) {
  if (!(antes > 0) || !Number.isFinite(despues) || despues < 0) return null;
  return Math.round((1 - despues / antes) * 100);
}

// Suma solo los archivos con ok === true; los fallidos y los ya optimizados (0 bytes ahorrados) se cuentan aparte.
export function resumenLote(resultados) {
  let bytesAntes = 0, bytesDespues = 0, fallidos = 0, hechos = 0, yaOptimizados = 0, omitidos = 0;
  for (const r of resultados) {
    if (r.ok && r.omitido) omitidos++; // si_existe='omitir': no es fallo ni ahorro
    else if (r.ok && r.ya_optimizado) yaOptimizados++;
    else if (r.ok) { bytesAntes += r.peso_antes; bytesDespues += r.peso_despues; hechos++; } else fallidos++;
  }
  return { hechos, fallidos, yaOptimizados, omitidos, bytesAntes, bytesDespues, ahorrados: bytesAntes - bytesDespues,
    porcentaje: porcentajeAhorro(bytesAntes, bytesDespues) };
}

// Palabra del titular al terminar un lote (Anton: sin acentos raros ni minúsculas).
export function tituloFinal(resumen, cancelado) {
  if (cancelado) return 'CANCELADO';
  if (resumen.hechos === 0) return resumen.yaOptimizados > 0 || resumen.omitidos > 0 && !resumen.fallidos ? 'SIN CAMBIOS' : 'FALLÓ';
  return resumen.porcentaje > 0 ? `AHORRADO ${resumen.porcentaje}%` : 'SIN AHORRO';
}

// ¿Hay un resultado distinto del original que comparar? (ok, con archivo nuevo y no «ya optimizado»)
export const hayResultado = (r) => !!(r?.ok && !r.ya_optimizado && !r.omitido && r.salida);

// Texto de estado al cerrar un lote. Si pesa más que el original, no dice «Ahorrado: —».
export function textoEstado(resumen, cancelado) {
  const { hechos, fallidos, yaOptimizados, omitidos, ahorrados, porcentaje } = resumen;
  let texto = `${cancelado ? 'CANCELADO. ' : ''}${hechos} comprimidas`;
  if (fallidos) texto += `, ${fallidos} con error`;
  if (yaOptimizados) texto += `, ${yaOptimizados} YA OPTIMIZADOS`;
  if (omitidos) texto += `, ${omitidos} OMITIDOS`;
  if (ahorrados < 0) {
    texto += `. Ocupa ${formatearPeso(-ahorrados)} más`;
    if (porcentaje !== null) texto += ` (+${-porcentaje}%)`;
  } else {
    texto += `. Ahorrado: ${formatearPeso(ahorrados)}`;
    if (porcentaje !== null) texto += ` (${porcentaje}%)`;
  }
  return `${texto}.`;
}
