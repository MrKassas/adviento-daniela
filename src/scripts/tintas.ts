/**
 * Tintas de la plana: cómo se imprime cada viñeta cuando ya se leyó.
 *
 * Solo existen tres planchas de color de proceso (amarillo, rojo, cian) y la
 * negra. Los demás colores son sobreimpresiones: una plancha plana con la
 * trama de puntos de otra encima. Este módulo no toca el DOM: lo usan tanto
 * los componentes al compilar como la animación de imprenta en el navegador.
 */

export type Material =
  | 'cian'
  | 'amarillo'
  | 'rojo'
  | 'naranja' // amarillo plano + trama roja
  | 'verde' // amarillo plano + trama cian
  | 'azul' // cian plano + trama negra
  | 'rosa' // trama roja sobre papel
  | 'celeste' // trama cian sobre papel
  | 'limon' // trama amarilla sobre papel
  | 'papel';

export type IdPlancha = 'y' | 'r' | 'c' | 'k';

/** Orden de impresión: amarillo, rojo, cian; la trama negra viaja con la cian. */
export const PASADAS: readonly (readonly IdPlancha[])[] = [['y'], ['r'], ['c', 'k']];

export interface Paleta {
  /** Material del fondo de la viñeta. */
  fondo: Material;
  /** Materiales de --g1, --g2 y --g3 del garabato. */
  g: readonly [Material, Material, Material];
}

/** Relleno SVG compuesto (estado leído). Los `url(#…)` son patrones de Tramas.astro. */
export const RELLENO: Record<Material, string> = {
  cian: 'var(--cian)',
  amarillo: 'var(--amarillo)',
  rojo: 'var(--rojo)',
  naranja: 'url(#t-naranja)',
  verde: 'url(#t-verde)',
  azul: 'url(#t-azul)',
  rosa: 'url(#t-rosa)',
  celeste: 'url(#t-celeste)',
  limon: 'url(#t-limon)',
  papel: 'var(--papel)',
};

/** Separación de cada material por plancha, para imprimirlo pasada a pasada. */
export const SEPARACION: Record<Material, Partial<Record<IdPlancha, string>>> = {
  cian: { c: 'var(--cian)' },
  amarillo: { y: 'var(--amarillo)' },
  rojo: { r: 'var(--rojo)' },
  naranja: { y: 'var(--amarillo)', r: 'url(#t-r-densa)' },
  verde: { y: 'var(--amarillo)', c: 'url(#t-c-densa)' },
  azul: { c: 'var(--cian)', k: 'url(#t-k)' },
  rosa: { r: 'url(#t-rosa)' },
  celeste: { c: 'url(#t-celeste)' },
  limon: { y: 'url(#t-limon)' },
  papel: {},
};

/** Fondo de la viñeta: una capa CSS por plancha (las variables viven en tokens.css). */
export const FONDO: Record<Material, Partial<Record<IdPlancha, string>>> = {
  cian: { c: 'var(--plano-c)' },
  amarillo: { y: 'var(--plano-y)' },
  rojo: { r: 'var(--plano-r)' },
  naranja: { y: 'var(--plano-y)', r: 'var(--trama-r-densa)' },
  verde: { y: 'var(--plano-y)', c: 'var(--trama-c-densa)' },
  azul: { c: 'var(--plano-c)', k: 'var(--trama-k)' },
  rosa: { r: 'var(--trama-r)' },
  celeste: { c: 'var(--trama-c)' },
  limon: { y: 'var(--trama-y)' },
  papel: {},
};

/**
 * Dirección de arte, día por día, a partir de los colores que el dibujante
 * dio a cada garabato (g1 principal, g2 secundario, g3 detalle) y ajustada
 * para que el color principal destaque sobre su fondo. Ninguna tira repite
 * fondo seguido en escritorio, tableta ni móvil, y no hay parejas rojo-verde.
 */
export const PALETAS: readonly Paleta[] = [
  { fondo: 'cian', g: ['amarillo', 'rojo', 'rosa'] }, // 1 estrella fugaz
  { fondo: 'rosa', g: ['cian', 'amarillo', 'rojo'] }, // 2 taza de chocolate
  { fondo: 'limon', g: ['rojo', 'cian', 'naranja'] }, // 3 cometa
  { fondo: 'azul', g: ['amarillo', 'celeste', 'rojo'] }, // 4 luna creciente
  { fondo: 'rojo', g: ['amarillo', 'cian', 'celeste'] }, // 5 sobre con estampilla
  { fondo: 'naranja', g: ['cian', 'amarillo', 'azul'] }, // 6 vela
  { fondo: 'celeste', g: ['rojo', 'amarillo', 'azul'] }, // 7 paraguas
  { fondo: 'amarillo', g: ['cian', 'rojo', 'naranja'] }, // 8 máquina de escribir
  { fondo: 'cian', g: ['rojo', 'amarillo', 'azul'] }, // 9 bufanda
  { fondo: 'rosa', g: ['amarillo', 'cian', 'rojo'] }, // 10 lechuza
  { fondo: 'limon', g: ['cian', 'rojo', 'azul'] }, // 11 patines
  { fondo: 'celeste', g: ['rojo', 'azul', 'amarillo'] }, // 12 tren de vapor
  { fondo: 'naranja', g: ['cian', 'amarillo', 'azul'] }, // 13 gafas
  { fondo: 'azul', g: ['rojo', 'amarillo', 'cian'] }, // 14 libro abierto
  { fondo: 'amarillo', g: ['rojo', 'amarillo', 'cian'] }, // 15 farol de papel
  { fondo: 'cian', g: ['rojo', 'amarillo', 'azul'] }, // 16 guante y pelota
  { fondo: 'limon', g: ['cian', 'rojo', 'amarillo'] }, // 17 piano
  { fondo: 'rojo', g: ['amarillo', 'cian', 'azul'] }, // 18 escoba
  { fondo: 'verde', g: ['azul', 'naranja', 'amarillo'] }, // 19 caldero
  { fondo: 'cian', g: ['amarillo', 'rojo', 'celeste'] }, // 20 llave antigua
  { fondo: 'rosa', g: ['cian', 'rojo', 'amarillo'] }, // 21 sombrero puntiagudo
  { fondo: 'celeste', g: ['naranja', 'azul', 'rojo'] }, // 22 plato de galletas
  { fondo: 'amarillo', g: ['azul', 'rojo', 'cian'] }, // 23 tintero
  { fondo: 'azul', g: ['celeste', 'amarillo', 'rojo'] }, // 24 casa de noche
];

export function paletaDe(dia: number): Paleta {
  return PALETAS[(dia - 1 + PALETAS.length) % PALETAS.length]!;
}

/** Variables CSS en línea de una viñeta (estado leído). */
export function variablesGarabato(p: Paleta): string {
  return `--g1:${RELLENO[p.g[0]]};--g2:${RELLENO[p.g[1]]};--g3:${RELLENO[p.g[2]]};`;
}

/** Relleno de --g1/--g2/--g3 de una sola plancha ('none' si esa plancha no lleva tinta ahí). */
export function variablesPlancha(p: Paleta, plancha: IdPlancha): Record<'--g1' | '--g2' | '--g3', string> {
  const de = (m: Material): string => SEPARACION[m][plancha] ?? 'none';
  return { '--g1': de(p.g[0]), '--g2': de(p.g[1]), '--g3': de(p.g[2]) };
}
