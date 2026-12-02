/**
 * ════════════════════════════════════════════════════════════════════
 *  LAS 24 CARTAS PARA DANIELA
 * ════════════════════════════════════════════════════════════════════
 *
 *  Este es el único archivo que necesitas editar para escribir el regalo.
 *
 *  CÓMO ESCRIBIR UNA CARTA
 *  1. Busca el día que quieras (dia: 1 … dia: 24).
 *  2. Cambia `titulo` por una frase corta: es el encabezado de la carta.
 *  3. Escribe la carta dentro de `texto`, entre las comillas invertidas (`).
 *     Deja una línea en blanco para separar párrafos. Un salto de línea
 *     simple se respeta tal cual (útil para versos o listas).
 *  4. Si quieres, añade `posdata: 'P. D. …'`.
 *
 *  Todo lo que todavía empiece por ✎ es un marcador sin escribir: al
 *  compilar (`npm run build`) verás un aviso con los días pendientes.
 *
 *  SALUDO, DESPEDIDA y FIRMA valen para todas las cartas. Si una carta
 *  necesita los suyos, añade `saludo`, `despedida` o `firma` a esa carta.
 *
 *  Ojo: si usas una comilla invertida (`) o los caracteres ${ dentro del
 *  texto, escríbelos como \` y \${ para que no se rompa el archivo.
 */

export interface Carta {
  /** Día de diciembre al que pertenece (1–24). No lo cambies. */
  dia: number;
  /** Encabezado corto de la carta. */
  titulo: string;
  /** Cuerpo de la carta. Línea en blanco = párrafo nuevo. */
  texto: string;
  /** Posdata opcional. */
  posdata?: string;
  /** Solo si esta carta necesita un saludo distinto del general. */
  saludo?: string;
  /** Solo si esta carta necesita una despedida distinta de la general. */
  despedida?: string;
  /** Solo si esta carta se firma distinto. */
  firma?: string;
}

/** Marca que distingue un texto todavía sin escribir. */
export const MARCADOR = '✎';

/** Con qué empieza cada carta. */
export const SALUDO = 'Daniela:';

/** Con qué termina cada carta, justo antes de la firma. */
export const DESPEDIDA = '✎ Tu despedida,';

/** Tu nombre, o como ella te diga. */
export const FIRMA = '✎ Tu firma';

export const CARTAS: Carta[] = [
  {
    dia: 1,
    titulo: '✎ Título de la carta del día 1',
    texto: `
✎ Escribe aquí la carta del día 1.

Deja una línea en blanco para empezar otro párrafo.
`,
  },
  {
    dia: 2,
    titulo: '✎ Título de la carta del día 2',
    texto: `
✎ Escribe aquí la carta del día 2.
`,
  },
  {
    dia: 3,
    titulo: '✎ Título de la carta del día 3',
    texto: `
✎ Escribe aquí la carta del día 3.
`,
  },
  {
    dia: 4,
    titulo: '✎ Título de la carta del día 4',
    texto: `
✎ Escribe aquí la carta del día 4.
`,
  },
  {
    dia: 5,
    titulo: '✎ Título de la carta del día 5',
    texto: `
✎ Escribe aquí la carta del día 5.
`,
  },
  {
    dia: 6,
    titulo: '✎ Título de la carta del día 6',
    texto: `
✎ Escribe aquí la carta del día 6.
`,
  },
  {
    dia: 7,
    titulo: '✎ Título de la carta del día 7',
    texto: `
✎ Escribe aquí la carta del día 7.
`,
  },
  {
    dia: 8,
    titulo: '✎ Título de la carta del día 8',
    texto: `
✎ Escribe aquí la carta del día 8.
`,
  },
  {
    dia: 9,
    titulo: '✎ Título de la carta del día 9',
    texto: `
✎ Escribe aquí la carta del día 9.
`,
  },
  {
    dia: 10,
    titulo: '✎ Título de la carta del día 10',
    texto: `
✎ Escribe aquí la carta del día 10.
`,
  },
  {
    dia: 11,
    titulo: '✎ Título de la carta del día 11',
    texto: `
✎ Escribe aquí la carta del día 11.
`,
  },
  {
    dia: 12,
    titulo: '✎ Título de la carta del día 12',
    texto: `
✎ Escribe aquí la carta del día 12.
`,
  },
  {
    dia: 13,
    titulo: '✎ Título de la carta del día 13',
    texto: `
✎ Escribe aquí la carta del día 13.
`,
  },
  {
    dia: 14,
    titulo: '✎ Título de la carta del día 14',
    texto: `
✎ Escribe aquí la carta del día 14.
`,
  },
  {
    dia: 15,
    titulo: '✎ Título de la carta del día 15',
    texto: `
✎ Escribe aquí la carta del día 15.
`,
  },
  {
    dia: 16,
    titulo: '✎ Título de la carta del día 16',
    texto: `
✎ Escribe aquí la carta del día 16.
`,
  },
  {
    dia: 17,
    titulo: '✎ Título de la carta del día 17',
    texto: `
✎ Escribe aquí la carta del día 17.
`,
  },
  {
    dia: 18,
    titulo: '✎ Título de la carta del día 18',
    texto: `
✎ Escribe aquí la carta del día 18.
`,
  },
  {
    dia: 19,
    titulo: '✎ Título de la carta del día 19',
    texto: `
✎ Escribe aquí la carta del día 19.
`,
  },
  {
    dia: 20,
    titulo: '✎ Título de la carta del día 20',
    texto: `
✎ Escribe aquí la carta del día 20.
`,
  },
  {
    dia: 21,
    titulo: '✎ Título de la carta del día 21',
    texto: `
✎ Escribe aquí la carta del día 21.
`,
  },
  {
    dia: 22,
    titulo: '✎ Título de la carta del día 22',
    texto: `
✎ Escribe aquí la carta del día 22.
`,
  },
  {
    dia: 23,
    titulo: '✎ Título de la carta del día 23',
    texto: `
✎ Escribe aquí la carta del día 23.
`,
  },
  {
    dia: 24,
    titulo: '✎ Título de la carta del día 24',
    texto: `
✎ Escribe aquí la carta del día 24.
`,
  },
];
