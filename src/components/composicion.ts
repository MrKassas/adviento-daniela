/**
 * Composición de las tiras. Cada fila suma 60 columnas; el orden de lectura
 * siempre es 1 → 24 y cada cambio de fila cae donde termina una tira.
 *
 *  - Escritorio (≥ 1100 px): cuatro tiras de 5, 6, 7 y 6 viñetas, como el boceto.
 *  - Tableta (600–1099 px): seis tiras de 3, 4, 5, 4, 5 y 3.
 *  - Móvil (< 600 px): de a dos, con una viñeta doble a todo el ancho cada tanto.
 */

const ESCRITORIO: readonly (readonly number[])[] = [
  [14, 10, 15, 8, 13],
  [9, 10, 9, 17, 8, 7],
  [8, 9, 13, 6, 8, 8, 8],
  [13, 8, 6, 7, 7, 19],
];

const TABLETA: readonly (readonly number[])[] = [
  [24, 16, 20],
  [13, 17, 12, 18],
  [10, 16, 11, 12, 11],
  [16, 14, 18, 12],
  [12, 11, 14, 10, 13],
  [15, 17, 28],
];

const MOVIL: readonly (readonly number[])[] = [
  [60],
  [34, 26],
  [25, 35],
  [60],
  [27, 33],
  [35, 25],
  [60],
  [32, 28],
  [26, 34],
  [60],
  [34, 26],
  [28, 32],
  [60],
  [33, 27],
  [60],
];

function aplanar(filas: readonly (readonly number[])[], nombre: string): number[] {
  for (const fila of filas) {
    const suma = fila.reduce((a, b) => a + b, 0);
    if (suma !== 60) throw new Error(`Composición ${nombre}: una tira suma ${suma} columnas en vez de 60.`);
  }
  const plano = filas.flat();
  if (plano.length !== 24) throw new Error(`Composición ${nombre}: ${plano.length} viñetas en vez de 24.`);
  return plano;
}

const D = aplanar(ESCRITORIO, 'escritorio');
const T = aplanar(TABLETA, 'tableta');
const M = aplanar(MOVIL, 'móvil');

export interface Tramos {
  d: number;
  t: number;
  m: number;
}

export function tramosDe(dia: number): Tramos {
  return { d: D[dia - 1]!, t: T[dia - 1]!, m: M[dia - 1]! };
}
