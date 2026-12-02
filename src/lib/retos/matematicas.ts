/**
 * Generador de preguntas de matemáticas básicas (cálculo mental).
 * Función pura: toda la aleatoriedad sale de la `FuenteAzar` recibida.
 */
import type { FuenteAzar, Pregunta } from '../tipos';

export const VARIANTES_MATEMATICAS = [
  'suma',
  'resta',
  'multiplicacion',
  'division',
  'porcentaje',
  'secuencia',
  'combinada',
  'faltante',
] as const;

export type VarianteMatematica = (typeof VARIANTES_MATEMATICAS)[number];

const MENOS = '−';
const POR = '×';
const ENTRE = '÷';
const HUECO = '▢';

const ETIQUETAS: Record<VarianteMatematica, string> = {
  suma: 'Suma',
  resta: 'Resta',
  multiplicacion: 'Multiplicación',
  division: 'División',
  porcentaje: 'Porcentajes',
  secuencia: 'Secuencias',
  combinada: 'Operaciones combinadas',
  faltante: 'Número faltante',
};

const SEGUNDOS: Record<VarianteMatematica, number> = {
  suma: 12,
  resta: 12,
  multiplicacion: 12,
  division: 12,
  porcentaje: 14,
  secuencia: 15,
  combinada: 14,
  faltante: 12,
};

// ---------------------------------------------------------------- utilidades

/** Entero uniforme en [min, max], ambos incluidos. */
function ent(azar: FuenteAzar, min: number, max: number): number {
  const r = Math.min(azar(), 0.999999999);
  return min + Math.floor(r * (max - min + 1));
}

function elegir<T>(azar: FuenteAzar, lista: readonly T[]): T {
  return lista[ent(azar, 0, lista.length - 1)];
}

/** Fisher-Yates sobre una copia. */
function barajar<T>(azar: FuenteAzar, lista: readonly T[]): T[] {
  const copia = lista.slice();
  for (let i = copia.length - 1; i > 0; i--) {
    const j = ent(azar, 0, i);
    const tmp = copia[i];
    copia[i] = copia[j];
    copia[j] = tmp;
  }
  return copia;
}

function valido(n: number, correcta: number): boolean {
  return Number.isInteger(n) && n >= 0 && n !== correcta;
}

/**
 * Arma la pregunta: elige tres distractores entre los candidatos (errores
 * humanos plausibles), rellena si faltan, baraja y calcula `correcta`.
 */
function construir(
  azar: FuenteAzar,
  variante: VarianteMatematica,
  enunciado: string,
  correcta: number,
  candidatos: number[],
  formato: (n: number) => string = String,
): Pregunta {
  const elegidos: number[] = [];
  const probar = (n: number) => {
    if (elegidos.length < 3 && valido(n, correcta) && !elegidos.includes(n)) elegidos.push(n);
  };
  for (const n of barajar(azar, Array.from(new Set(candidatos)))) probar(n);
  if (elegidos.length < 3) {
    const relleno = [1, -1, 2, -2, 10, -10, 3, -3, 5, -5, 20, -20, 4, -4, 7, -7, 100];
    for (const d of barajar(azar, relleno)) probar(correcta + d);
  }
  const todas = barajar(azar, [correcta, ...elegidos]);
  const indice = todas.indexOf(correcta);
  return {
    id: `mat:${variante}:${enunciado}`,
    categoria: 'matematicas',
    variante,
    etiqueta: ETIQUETAS[variante],
    enunciado,
    opciones: todas.map(formato) as [string, string, string, string],
    correcta: indice as 0 | 1 | 2 | 3,
    segundos: SEGUNDOS[variante],
  };
}

// ------------------------------------------------------------------ variantes

function suma(azar: FuenteAzar): Pregunta {
  if (azar() < 0.3) {
    const a = ent(azar, 8, 40);
    const b = ent(azar, 8, 40);
    const c = ent(azar, 8, 40);
    const s = a + b + c;
    return construir(azar, 'suma', `¿Cuánto es ${a} + ${b} + ${c}?`, s, [
      s + 1, s - 1, s + 10, s - 10, s + 2, s - 2,
    ]);
  }
  const a = ent(azar, 12, 98);
  const b = ent(azar, 12, 98);
  const s = a + b;
  const llevada = (a % 10) + (b % 10) >= 10;
  const cand = [s + 1, s - 1, s + 10, s - 10, s + 2, s - 2];
  if (llevada) cand.push(s - 10, s - 10);
  return construir(azar, 'suma', `¿Cuánto es ${a} + ${b}?`, s, cand);
}

function resta(azar: FuenteAzar): Pregunta {
  const a = ent(azar, 34, 99);
  const b = ent(azar, 11, a - 9);
  const d = a - b;
  const cand = [d + 1, d - 1, d + 10, d - 10, d + 2, d - 2];
  // Error típico al pedir prestado: restar la cifra menor de la mayor.
  const errPrestamo = (Math.floor(a / 10) - Math.floor(b / 10)) * 10 + Math.abs((a % 10) - (b % 10));
  cand.push(errPrestamo, errPrestamo);
  return construir(azar, 'resta', `¿Cuánto es ${a} ${MENOS} ${b}?`, d, cand);
}

function multiplicacion(azar: FuenteAzar): Pregunta {
  let a: number;
  let b: number;
  if (azar() < 0.5) {
    a = ent(azar, 3, 12);
    b = ent(azar, 3, 12);
  } else {
    a = elegir(azar, [11, 12, 13, 14, 15, 15, 16, 18, 20, 25, 25, 30, 35, 45, 50]);
    b = elegir(azar, [3, 4, 5, 6, 7, 8, 9, 11, 12]);
  }
  const p = a * b;
  return construir(azar, 'multiplicacion', `¿Cuánto es ${a} ${POR} ${b}?`, p, [
    p + a, p - a, p + b, p - b, p + 10, p - 10, p + 1, p - 1,
  ]);
}

function division(azar: FuenteAzar): Pregunta {
  const b = ent(azar, 3, 12);
  const q = ent(azar, 3, 15);
  const a = b * q;
  return construir(azar, 'division', `¿Cuánto es ${a} ${ENTRE} ${b}?`, q, [
    q + 1, q - 1, q + 2, q - 2, q + 10, q - 10, b,
  ]);
}

function porcentaje(azar: FuenteAzar): Pregunta {
  const PASO: Record<number, number> = { 5: 20, 10: 10, 15: 20, 20: 5, 25: 4, 30: 10, 50: 2, 75: 4 };
  const pct =
    azar() < 0.8 ? elegir(azar, [10, 20, 25, 50, 75, 10, 20, 25]) : elegir(azar, [5, 15, 30]);
  const paso = PASO[pct];
  const base = paso * ent(azar, Math.ceil(40 / paso), Math.floor(400 / paso));
  const parte = (base * pct) / 100;
  const otros = [10, 20, 25, 50, 75]
    .filter((p) => p !== pct)
    .map((p) => (base * p) / 100);

  if (pct <= 50 && azar() < 0.35) {
    const articulo = elegir(azar, ['Un regalo', 'Un libro', 'Una blusa', 'Un bolso', 'Un juego']);
    const pago = base - parte;
    return construir(
      azar,
      'porcentaje',
      `${articulo} cuesta $${base} y tiene ${pct} % de descuento. ¿Cuánto pagas?`,
      pago,
      [parte, base + parte, pago + 10, pago - 10, pago + 1, pago - 1, ...otros.map((o) => base - o)],
      (n) => `$${n}`,
    );
  }
  return construir(
    azar,
    'porcentaje',
    `¿Cuánto es el ${pct} % de ${base}?`,
    parte,
    [base - parte, parte + 10, parte - 10, parte + 1, parte - 1, parte * 10, parte / 10, ...otros],
  );
}

interface Serie {
  terminos: number[];
  siguiente: number;
  candidatos: number[];
}

function serieAritmetica(azar: FuenteAzar): Serie {
  const d = ent(azar, 2, 9);
  const baja = azar() < 0.25;
  const inicio = baja ? ent(azar, 5 * d + 6, 5 * d + 40) : ent(azar, 1, 30);
  const paso = baja ? -d : d;
  const t = [0, 1, 2, 3, 4].map((i) => inicio + i * paso);
  const sig = inicio + 5 * paso;
  const ult = t[4];
  return {
    terminos: t,
    siguiente: sig,
    candidatos: [sig + 1, sig - 1, ult + paso + 1, ult + paso - 1, ult + paso * 2, ult + (paso > 0 ? d + 1 : -(d - 1))],
  };
}

function serieGeometrica(azar: FuenteAzar): Serie {
  const r = azar() < 0.75 ? 2 : 3;
  const inicio = r === 2 ? ent(azar, 1, 6) : ent(azar, 1, 4);
  const t = [0, 1, 2, 3].map((i) => inicio * r ** i);
  const sig = inicio * r ** 4;
  const ult = t[3];
  const difUlt = t[3] - t[2];
  return {
    terminos: t,
    siguiente: sig,
    candidatos: [ult + difUlt, ult + r, ult * (r + 1), sig + 1, sig - 1, sig - ult, ult + t[0]],
  };
}

function serieDiferenciasCrecientes(azar: FuenteAzar): Serie {
  const d0 = ent(azar, 1, 4);
  const inicio = ent(azar, 1, 12);
  const t = [inicio];
  for (let i = 0; i < 4; i++) t.push(t[i] + d0 + i);
  const difSig = d0 + 4;
  const sig = t[4] + difSig;
  return {
    terminos: t,
    siguiente: sig,
    candidatos: [t[4] + (d0 + 3), t[4] + difSig + 1, t[4] + difSig - 1, sig + 1, sig - 1, t[4] + difSig + 2],
  };
}

function serieCuadrados(azar: FuenteAzar): Serie {
  const n0 = ent(azar, 1, 7);
  const t = [0, 1, 2, 3].map((i) => (n0 + i) ** 2);
  const sig = (n0 + 4) ** 2;
  const difUlt = t[3] - t[2];
  return {
    terminos: t,
    siguiente: sig,
    candidatos: [t[3] + difUlt, sig + 1, sig - 1, sig - 2, sig + 2, t[3] + difUlt + 1, sig + 10, sig - 10],
  };
}

function serieFibonacci(azar: FuenteAzar): Serie {
  const a = ent(azar, 1, 5);
  const b = ent(azar, 1, 7);
  const t = [a, b];
  for (let i = 2; i < 5; i++) t.push(t[i - 1] + t[i - 2]);
  const sig = t[4] + t[3];
  return {
    terminos: t,
    siguiente: sig,
    candidatos: [t[4] + t[2], t[4] * 2, sig + 1, sig - 1, t[4] + (t[4] - t[3]), sig + 2, sig - 2],
  };
}

function serieAlternada(azar: FuenteAzar): Serie {
  const modo = ent(azar, 0, 2);
  if (modo === 0) {
    // +a, -b, +a, -b, ... (el siguiente paso es +a)
    const a = ent(azar, 4, 9);
    const b = ent(azar, 1, a - 2);
    const inicio = ent(azar, 5, 30);
    const t = [inicio];
    for (let i = 0; i < 4; i++) t.push(t[i] + (i % 2 === 0 ? a : -b));
    const sig = t[4] + a;
    return {
      terminos: t,
      siguiente: sig,
      candidatos: [t[4] - b, t[4] + a + 1, t[4] + a - 1, t[4] + b, sig + 2, sig - 2, t[4] + a * 2],
    };
  }
  if (modo === 1) {
    // +k, ×2, +k, ×2, ... (el siguiente paso es +k)
    const k = ent(azar, 1, 5);
    const inicio = ent(azar, 1, 5);
    const t = [inicio];
    for (let i = 0; i < 4; i++) t.push(i % 2 === 0 ? t[i] + k : t[i] * 2);
    const sig = t[4] + k;
    return {
      terminos: t,
      siguiente: sig,
      candidatos: [t[4] * 2, sig + 1, sig - 1, t[4] + k * 2, t[4] * 2 + k, sig + 2],
    };
  }
  // Dos series intercaladas: p, k·p, p+1, k·(p+1), p+2, ...
  const k = elegir(azar, [5, 10]);
  const p = ent(azar, 1, 6);
  const t = [p, k * p, p + 1, k * (p + 1), p + 2];
  const sig = k * (p + 2);
  return {
    terminos: t,
    siguiente: sig,
    candidatos: [p + 3, sig + k, sig - k, sig + 1, sig - 1, sig + 2, k * (p + 3)],
  };
}

function secuencia(azar: FuenteAzar): Pregunta {
  const generadores = [
    serieAritmetica,
    serieAritmetica,
    serieGeometrica,
    serieDiferenciasCrecientes,
    serieCuadrados,
    serieFibonacci,
    serieAlternada,
    serieAlternada,
  ];
  const serie = elegir(azar, generadores)(azar);
  return construir(
    azar,
    'secuencia',
    `¿Qué número sigue? ${serie.terminos.join(', ')}, …`,
    serie.siguiente,
    serie.candidatos,
  );
}

function combinada(azar: FuenteAzar): Pregunta {
  const forma = ent(azar, 0, 4);
  if (forma === 0) {
    const a = ent(azar, 2, 20);
    const b = ent(azar, 2, 9);
    const c = ent(azar, 2, 9);
    const v = a + b * c;
    return construir(azar, 'combinada', `¿Cuánto es ${a} + ${b} ${POR} ${c}?`, v, [
      (a + b) * c, v + 1, v - 1, v + 10, v - 10, a + b + c,
    ]);
  }
  if (forma === 1) {
    const b = ent(azar, 2, 12);
    const a = b + ent(azar, 2, 12);
    const c = ent(azar, 2, 9);
    const v = (a - b) * c;
    return construir(azar, 'combinada', `¿Cuánto es (${a} ${MENOS} ${b}) ${POR} ${c}?`, v, [
      a - b * c, v + 1, v - 1, v + 10, v - 10, a - b + c,
    ]);
  }
  if (forma === 2) {
    const a = ent(azar, 3, 12);
    const b = ent(azar, 3, 9);
    const c = ent(azar, 2, Math.min(30, a * b - 5));
    const v = a * b - c;
    return construir(azar, 'combinada', `¿Cuánto es ${a} ${POR} ${b} ${MENOS} ${c}?`, v, [
      a * (b - c), a * b + c, v + 1, v - 1, v + 10, v - 10,
    ]);
  }
  if (forma === 3) {
    const a = ent(azar, 2, 9);
    const b = ent(azar, 2, 9);
    const c = ent(azar, 2, 9);
    const d = ent(azar, 2, 9);
    const v = a * b + c * d;
    return construir(azar, 'combinada', `¿Cuánto es ${a} ${POR} ${b} + ${c} ${POR} ${d}?`, v, [
      (a * b + c) * d, a * b + c + d, v + 1, v - 1, v + 10, v - 10,
    ]);
  }
  const c = ent(azar, 2, 9);
  const q = ent(azar, 3, 12);
  const s = c * q;
  const a = ent(azar, 2, s - 2);
  const b = s - a;
  return construir(azar, 'combinada', `¿Cuánto es (${a} + ${b}) ${ENTRE} ${c}?`, q, [
    s, q + 1, q - 1, q + 2, q - 2, a + b / c,
  ]);
}

function faltante(azar: FuenteAzar): Pregunta {
  const forma = ent(azar, 0, 7);
  const enun = (cuerpo: string) => `¿Qué número falta? ${cuerpo}`;
  switch (forma) {
    case 0:
    case 1: {
      const x = ent(azar, 3, 12);
      const o = ent(azar, 3, 12);
      const p = x * o;
      const cuerpo = forma === 0 ? `${HUECO} ${POR} ${o} = ${p}` : `${o} ${POR} ${HUECO} = ${p}`;
      return construir(azar, 'faltante', enun(cuerpo), x, [x + 1, x - 1, x + 2, x - 2, p - o, x + 10, o]);
    }
    case 2:
    case 3: {
      const x = ent(azar, 12, 60);
      const o = ent(azar, 12, 60);
      const s = x + o;
      const cuerpo = forma === 2 ? `${o} + ${HUECO} = ${s}` : `${HUECO} + ${o} = ${s}`;
      return construir(azar, 'faltante', enun(cuerpo), x, [s + o, x + 1, x - 1, x + 10, x - 10, o]);
    }
    case 4: {
      const d = ent(azar, 10, 60);
      const b = ent(azar, 10, 40);
      const x = d + b;
      return construir(azar, 'faltante', enun(`${HUECO} ${MENOS} ${b} = ${d}`), x, [
        d - b, x + 1, x - 1, x + 10, x - 10, b,
      ]);
    }
    case 5: {
      const a = ent(azar, 30, 99);
      const d = ent(azar, 5, a - 10);
      const x = a - d;
      return construir(azar, 'faltante', enun(`${a} ${MENOS} ${HUECO} = ${d}`), x, [
        a + d, d, x + 1, x - 1, x + 10, x - 10,
      ]);
    }
    case 6: {
      const b = ent(azar, 3, 12);
      const q = ent(azar, 3, 12);
      const x = b * q;
      return construir(azar, 'faltante', enun(`${HUECO} ${ENTRE} ${b} = ${q}`), x, [
        x + b, x - b, x + 10, x - 10, q + b, x + 1,
      ]);
    }
    default: {
      const x = ent(azar, 3, 12);
      const q = ent(azar, 3, 12);
      const a = x * q;
      return construir(azar, 'faltante', enun(`${a} ${ENTRE} ${HUECO} = ${q}`), x, [
        q, x + 1, x - 1, x + 2, x - 2, a - q,
      ]);
    }
  }
}

const GENERADORES: Record<VarianteMatematica, (azar: FuenteAzar) => Pregunta> = {
  suma,
  resta,
  multiplicacion,
  division,
  porcentaje,
  secuencia,
  combinada,
  faltante,
};

/** Genera una pregunta nueva. Si se pasa `evitar`, nunca devuelve esa variante. */
export function generarMatematicas(azar: FuenteAzar, evitar?: string): Pregunta {
  const permitidas = VARIANTES_MATEMATICAS.filter((v) => v !== evitar);
  const variante = permitidas[ent(azar, 0, permitidas.length - 1)];
  return GENERADORES[variante](azar);
}
