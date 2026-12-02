/**
 * Minijuego «Memoria de viñetas».
 *
 * Cuatro viñetas entintadas se imprimen a color, una tras otra, en una secuencia de cinco
 * pasos; después hay que repetirla contra reloj (puntero, teclas 1–4, o flechas y Enter).
 * - Fase 1 (mirar): sin entrada y sin cronómetro.
 * - Fase 2 (repetir): corre el cronómetro de la página; un error o el tiempo terminan el reto.
 * Todo se temporiza con el dt acumulado del bucle: no hay setTimeout ni lecturas del reloj.
 */
import type { ContextoReto, FuenteAzar, ResultadoReto, RetoMontado, TemaLienzo } from '../../tipos';
import type { Rect } from '../lienzo';
import {
  acotar,
  bucle,
  dentro,
  escucharPuntero,
  escucharTeclado,
  fuente,
  movimientoReducido,
  prepararSuperficie,
  salidaExpo,
} from '../lienzo';
import type { Figura } from '../tinta';
import {
  FIGURAS,
  cartela,
  estallido,
  figura,
  lineasCineticas,
  marcaFallo,
  pintarPapel,
  rotulo,
  tramaPuntos,
  vineta,
} from '../tinta';

/** Lo que la página muestra en la antesala del reto. */
export const FICHA: { nombre: string; segundos: number; regla: string } = {
  nombre: 'Memoria de viñetas',
  segundos: 10,
  regla: 'Mira en qué orden se encienden las viñetas y repítelo.',
};

// ───────────────────────── Ritmo (segundos) ─────────────────────────

export const LARGO_SECUENCIA = 5;
export const NUM_VINETAS = 4;
export const PAUSA_INICIAL = 0.6;
export const ENCENDIDO = 0.52;
export const APAGADO = 0.18;
/** Duración total de la fase de mirar. */
export const DURACION_MIRAR = PAUSA_INICIAL + LARGO_SECUENCIA * (ENCENDIDO + APAGADO);
/** Destello de una pulsación correcta. */
const DESTELLO = 0.3;
const ESPERA_FALLO = 0.9;
const ESPERA_VICTORIA = 0.8;
const ESPERA_TIEMPO = 0.9;

// ───────────────────────── Lógica pura ─────────────────────────

/** Entero en [0, n) a partir de la fuente de azar (tolera valores fuera de rango). */
function indiceAzar(azar: FuenteAzar, n: number): number {
  const v = azar();
  return acotar(Math.floor((Number.isFinite(v) ? v : 0) * n), 0, Math.max(0, n - 1));
}

/** ¿Los últimos `tope` valores de `sec` son todos `v`? */
function cierraRacha(sec: readonly number[], v: number, tope: number): boolean {
  if (sec.length < tope) return false;
  for (let i = sec.length - tope; i < sec.length; i++) if (sec[i] !== v) return false;
  return true;
}

/**
 * Secuencia de `largo` viñetas (0 … opciones-1) en la que ninguna se repite más de
 * `maxSeguidas` veces seguidas. Si el sorteo cerraría una racha, se sortea entre las demás.
 */
export function generarSecuencia(
  azar: FuenteAzar,
  largo = LARGO_SECUENCIA,
  opciones = NUM_VINETAS,
  maxSeguidas = 2,
): number[] {
  const n = Math.max(1, Math.floor(opciones));
  const tope = Math.max(1, Math.floor(maxSeguidas));
  const sec: number[] = [];
  for (let i = 0; i < largo; i++) {
    let v = indiceAzar(azar, n);
    if (n > 1 && cierraRacha(sec, v, tope)) v = (v + 1 + indiceAzar(azar, n - 1)) % n;
    sec.push(v);
  }
  return sec;
}

export type Veredicto = 'acierto' | 'completa' | 'fallo';

/** Juzga la pulsación de `vineta` cuando ya se acertaron `posicion` pasos de `secuencia`. */
export function comprobarPulsacion(secuencia: readonly number[], posicion: number, vineta: number): Veredicto {
  if (!Number.isInteger(posicion) || posicion < 0 || posicion >= secuencia.length) return 'fallo';
  if (secuencia[posicion] !== vineta) return 'fallo';
  return posicion === secuencia.length - 1 ? 'completa' : 'acierto';
}

/** Copia barajada (Fisher–Yates). */
export function barajar<T>(azar: FuenteAzar, lista: readonly T[]): T[] {
  const r = lista.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = indiceAzar(azar, i + 1);
    const t = r[i] as T;
    r[i] = r[j] as T;
    r[j] = t;
  }
  return r;
}

export interface Partida {
  /** Figura de cada viñeta, en orden de lectura. */
  figuras: Figura[];
  /** Esquema de color (0 cian, 1 amarillo, 2 rojo en trama, 3 naranja) de cada viñeta. */
  colores: number[];
  secuencia: number[];
}

/** Sorteo completo de una partida. Consume el azar siempre en el mismo orden. */
export function prepararPartida(azar: FuenteAzar): Partida {
  const figuras = barajar(azar, FIGURAS).slice(0, NUM_VINETAS);
  const colores = barajar(azar, [0, 1, 2, 3]);
  const secuencia = generarSecuencia(azar);
  return { figuras, colores, secuencia };
}

export interface MomentoMirar {
  /** Último paso que ya empezó a mostrarse (-1 durante la pausa inicial). */
  paso: number;
  /** Viñeta encendida ahora mismo, o -1. */
  encendida: number;
  /** Segundos que lleva encendida. */
  edad: number;
  fin: boolean;
}

/** Qué se ve a los `t` segundos de la fase de mirar. */
export function momentoMirar(t: number, secuencia: readonly number[]): MomentoMirar {
  const n = secuencia.length;
  const ciclo = ENCENDIDO + APAGADO;
  if (!(t < PAUSA_INICIAL + n * ciclo)) return { paso: n - 1, encendida: -1, edad: 0, fin: true };
  if (t < PAUSA_INICIAL) return { paso: -1, encendida: -1, edad: 0, fin: false };
  const u = t - PAUSA_INICIAL;
  const paso = Math.min(n - 1, Math.floor(u / ciclo));
  const enPaso = u - paso * ciclo;
  const on = enPaso < ENCENDIDO;
  return { paso, encendida: on ? (secuencia[paso] ?? -1) : -1, edad: on ? enPaso : 0, fin: false };
}

/** Tecla '1'–'4' a viñeta 0–3 (orden de lectura); -1 si no es una de ellas. */
export function teclaAVineta(tecla: string): number {
  return tecla.length === 1 ? '1234'.indexOf(tecla) : -1;
}

/** Mueve el resaltado por la rejilla 2 × 2 con las flechas (sin dar la vuelta). */
export function moverFoco(indice: number, tecla: string): number {
  const i = acotar(Math.floor(indice) || 0, 0, 3);
  const fila = i >> 1;
  const col = i & 1;
  switch (tecla) {
    case 'ArrowLeft':
      return fila * 2;
    case 'ArrowRight':
      return fila * 2 + 1;
    case 'ArrowUp':
      return col;
    case 'ArrowDown':
      return 2 + col;
    default:
      return i;
  }
}

// ───────────────────────── Composición ─────────────────────────

export interface Composicion {
  ancho: number;
  alto: number;
  /** Dónde va el marcador respecto a la rejilla. */
  lado: 'arriba' | 'izquierda';
  /** Cuadrado que ocupa la rejilla 2 × 2. */
  rejilla: Rect;
  /** Las cuatro viñetas, en orden de lectura. */
  vinetas: Rect[];
  /** Áreas de toque: los cuatro cuadrantes de la rejilla. */
  zonas: Rect[];
  /** Franja (o columna) del marcador de progreso. */
  marcador: Rect;
  /** Las cinco casillas del marcador. */
  casillas: Rect[];
  /** Centro y cuerpo del rótulo de fase. */
  etiqueta: { x: number; y: number; tamano: number };
  /** Desplazamiento de la sombra impresa de las viñetas activas. */
  sombra: number;
  /** Separación del marco de foco respecto a la viñeta. */
  foco: number;
}

/** Reparte el lienzo: la rejilla ocupa el mayor cuadrado posible y el marcador va arriba o a la izquierda. */
export function componer(anchoCss: number, altoCss: number): Composicion {
  const ancho = Number.isFinite(anchoCss) && anchoCss > 0 ? anchoCss : 320;
  const alto = Number.isFinite(altoCss) && altoCss > 0 ? altoCss : 400;
  const menor = Math.min(ancho, alto);
  const m = acotar(menor * 0.03, 8, 16);
  const calle = acotar(menor * 0.02, 6, 14);
  const franjaMin = acotar(menor * 0.17, 56, 84);
  const columnaMin = acotar(menor * 0.22, 88, 130);
  const sArriba = Math.min(ancho - 2 * m, alto - 2 * m - franjaMin - calle);
  const sLado = Math.min(alto - 2 * m, ancho - 2 * m - columnaMin - calle);
  const lado: Composicion['lado'] = sLado > sArriba ? 'izquierda' : 'arriba';
  const s = Math.max(40, lado === 'arriba' ? sArriba : sLado);

  let rejilla: Rect;
  let marcador: Rect;
  if (lado === 'arriba') {
    const franja = acotar(alto - 2 * m - s - calle, franjaMin, Math.max(franjaMin, 130));
    const y0 = (alto - (franja + calle + s)) / 2;
    const x0 = (ancho - s) / 2;
    marcador = { x: x0, y: y0, w: s, h: franja };
    rejilla = { x: x0, y: y0 + franja + calle, w: s, h: s };
  } else {
    const columna = acotar(ancho - 2 * m - s - calle, columnaMin, Math.max(columnaMin, 180));
    const x0 = (ancho - (columna + calle + s)) / 2;
    const y0 = (alto - s) / 2;
    marcador = { x: x0, y: y0, w: columna, h: s };
    rejilla = { x: x0 + columna + calle, y: y0, w: s, h: s };
  }

  // Rejilla: margen interior para el marco de foco y calle entre viñetas.
  const borde = 6;
  const medianil = acotar(s * 0.06, 16, 28);
  const p = (s - 2 * borde - medianil) / 2;
  const vinetas: Rect[] = [];
  const zonas: Rect[] = [];
  for (let i = 0; i < NUM_VINETAS; i++) {
    const fila = i >> 1;
    const col = i & 1;
    vinetas.push({ x: rejilla.x + borde + col * (p + medianil), y: rejilla.y + borde + fila * (p + medianil), w: p, h: p });
    zonas.push({ x: rejilla.x + (col * s) / 2, y: rejilla.y + (fila * s) / 2, w: s / 2, h: s / 2 });
  }

  // Marcador: rótulo de fase y cinco casillas (en fila arriba, en columna a la izquierda).
  const casillas: Rect[] = [];
  let etiqueta: Composicion['etiqueta'];
  if (lado === 'arriba') {
    const tam = acotar(marcador.h * 0.22, 14, 22);
    const altoEtq = tam * 1.2;
    const sep = acotar(marcador.h * 0.08, 4, 10);
    const c = Math.max(12, Math.min(40, (marcador.w * 0.9) / (5 + 4 * 0.4), marcador.h - altoEtq - sep - 10));
    const hueco = c * 0.4;
    const fila = 5 * c + 4 * hueco;
    const y0 = marcador.y + (marcador.h - (altoEtq + sep + c)) / 2;
    etiqueta = { x: marcador.x + marcador.w / 2, y: y0 + altoEtq / 2, tamano: tam };
    for (let k = 0; k < LARGO_SECUENCIA; k++) {
      casillas.push({ x: marcador.x + (marcador.w - fila) / 2 + k * (c + hueco), y: y0 + altoEtq + sep, w: c, h: c });
    }
  } else {
    const tam = acotar(marcador.w * 0.14, 14, 22);
    const altoEtq = tam * 1.2;
    const sep = acotar(marcador.w * 0.08, 6, 14);
    const c = Math.max(12, Math.min(44, marcador.w * 0.38, (marcador.h - altoEtq - sep - 10) / (5 + 4 * 0.35)));
    const hueco = c * 0.35;
    const columna = 5 * c + 4 * hueco;
    const y0 = marcador.y + (marcador.h - (altoEtq + sep + columna)) / 2;
    etiqueta = { x: marcador.x + marcador.w / 2, y: y0 + altoEtq / 2, tamano: tam };
    for (let k = 0; k < LARGO_SECUENCIA; k++) {
      casillas.push({ x: marcador.x + (marcador.w - c) / 2, y: y0 + altoEtq + sep + k * (c + hueco), w: c, h: c });
    }
  }

  return {
    ancho,
    alto,
    lado,
    rejilla,
    vinetas,
    zonas,
    marcador,
    casillas,
    etiqueta,
    sombra: acotar(p * 0.035, 3, 6),
    foco: acotar(medianil * 0.36, 6, 9),
  };
}

/** Viñeta bajo el punto (x, y), o -1. */
export function vinetaEn(comp: Composicion, x: number, y: number): number {
  for (let i = 0; i < comp.zonas.length; i++) if (dentro(comp.zonas[i] as Rect, x, y)) return i;
  return -1;
}

// ───────────────────────── Dibujo ─────────────────────────

type Fase = 'mirar' | 'repetir' | 'victoria' | 'fallo' | 'tiempo';

const ETIQUETAS: Record<Fase, string> = {
  mirar: 'Mira bien',
  repetir: 'Tu turno',
  victoria: '¡Hecho!',
  fallo: 'Esa no era',
  tiempo: 'Sin tiempo',
};

interface Impresion {
  relleno: string;
  trama: string | CanvasPattern | null;
  /** Color de la figura sobre ese fondo. */
  figura: string;
}

/** Color de proceso de cada esquema (`menuda` afina la trama para casillas pequeñas). */
function impresion(ctx: CanvasRenderingContext2D, tema: TemaLienzo, esquema: number, menuda: boolean): Impresion {
  const p = tema.paleta;
  const cian = p[0] ?? '#1ba3dc';
  const amarillo = p[1] ?? '#f5d223';
  const rojo = p[2] ?? tema.acento;
  switch (esquema) {
    case 0:
      return { relleno: cian, trama: null, figura: amarillo };
    case 1:
      return { relleno: amarillo, trama: null, figura: rojo };
    case 2:
      return { relleno: tema.superficie, trama: tramaPuntos(ctx, rojo, menuda ? 4 : 6, 0.84), figura: amarillo };
    default:
      return { relleno: amarillo, trama: tramaPuntos(ctx, rojo, menuda ? 4 : 7, 0.6), figura: cian };
  }
}

interface VistaVineta {
  encendida: boolean;
  /** Segundos desde que se encendió (para el golpe de imprenta). */
  edad: number;
  lineas: boolean;
  /** Admite pulsaciones (lleva sombra impresa). */
  activa: boolean;
  hover: boolean;
  pulsada: boolean;
  /** Desplazamiento horizontal de la sacudida. */
  temblor: number;
}

/** Casilla del marcador: a lápiz, entintada o impresa con un esquema de color. */
type EstadoCasilla = 'lapiz' | 'tinta' | number;

interface Vista {
  fase: Fase;
  vinetas: VistaVineta[];
  casillas: EstadoCasilla[];
  /** Viñeta con el resaltado de teclado, o -1. */
  foco: number;
  fallida: number;
  /** Segundos desde que terminó el juego. */
  edadFinal: number;
  reducido: boolean;
}

/** Rectángulo de una viñeta ya desplazado por su estado (alzada, hundida, sacudida). */
function rectVisible(comp: Composicion, i: number, v: VistaVineta): { r: Rect; sombra: { dx: number; dy: number } | null } {
  const r0 = comp.vinetas[i] as Rect;
  const sb = comp.sombra;
  let d = 0;
  let sombra: { dx: number; dy: number } | null = null;
  if (v.activa) {
    if (v.pulsada) {
      d = sb * 0.75;
      sombra = { dx: sb * 0.25, dy: sb * 0.25 };
    } else if (v.hover) {
      d = -1.5;
      sombra = { dx: sb + 1.5, dy: sb + 1.5 };
    } else {
      sombra = { dx: sb, dy: sb };
    }
  }
  return { r: { x: r0.x + d + v.temblor, y: r0.y + d, w: r0.w, h: r0.h }, sombra };
}

function pintarVineta(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  comp: Composicion,
  partida: Partida,
  i: number,
  v: VistaVineta,
  reducido: boolean,
): void {
  const { r, sombra } = rectVisible(comp, i, v);
  const semilla = 11 + i * 3;
  const imp = v.encendida ? impresion(ctx, tema, partida.colores[i] ?? i, false) : null;
  if (imp) {
    vineta(ctx, tema, r, { relleno: imp.relleno, trama: imp.trama, registro: { dx: 3, dy: 3 }, semilla, sombra });
  } else {
    vineta(ctx, tema, r, { semilla, sombra });
  }
  const cx = r.x + r.w * 0.53;
  const cy = r.y + r.h * 0.55;
  // Golpe de imprenta: la figura entra algo grande y se asienta.
  const golpe = imp && !reducido ? 1 + 0.16 * (1 - salidaExpo(acotar(v.edad / 0.22, 0, 1))) : 1;
  const lado = r.w * 0.6 * golpe;
  if (imp && v.lineas && !reducido) {
    ctx.save();
    const recorte = new Path2D();
    recorte.rect(r.x + 5, r.y + 5, r.w - 10, r.h - 10);
    ctx.clip(recorte);
    lineasCineticas(ctx, tema, cx, cy, lado * 0.5 + 4, Math.hypot(r.w, r.h) * 0.62, 22, 60 + i, {
      grosor: acotar(r.w * 0.014, 1.2, 3.2),
    });
    ctx.restore();
  }
  figura(ctx, tema, partida.figuras[i] ?? 'estrella', cx, cy, lado, { color: imp ? imp.figura : null, semilla: 2 + i });
  const tn = acotar(r.w * 0.17, 16, 34);
  rotulo(ctx, tema, String(i + 1), r.x + 6 + tn * 0.45, r.y + 6 + tn * 0.62, tn, {
    registro: null,
    contorno: imp ? tema.fondo : null,
    grosorContorno: tn * 0.16,
    temblor: 0.6,
    semilla: i,
  });
}

function pintarMarcador(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  comp: Composicion,
  vista: Vista,
): void {
  vista.casillas.forEach((estado, k) => {
    const r = comp.casillas[k] as Rect;
    const semilla = 31 + k;
    const grosor = acotar(r.w * 0.07, 1.8, 3);
    if (estado === 'lapiz') {
      cartela(ctx, tema, r, { lapiz: true, semilla, grosor });
    } else if (estado === 'tinta') {
      cartela(ctx, tema, r, { semilla, grosor });
    } else {
      const imp = impresion(ctx, tema, estado, true);
      cartela(ctx, tema, r, { relleno: imp.relleno, trama: imp.trama, registro: { dx: 1.5, dy: 1.5 }, semilla, grosor });
    }
  });
  // Rótulo de fase, encogido si no cabe.
  const texto = ETIQUETAS[vista.fase];
  const e = comp.etiqueta;
  ctx.save();
  let tam = e.tamano;
  ctx.font = fuente(400, tam, tema.fuenteMarca);
  const ancho = ctx.measureText(texto).width;
  if (ancho > comp.marcador.w * 0.96 && ancho > 0) {
    tam = Math.max(10, (tam * comp.marcador.w * 0.96) / ancho);
    ctx.font = fuente(400, tam, tema.fuenteMarca);
  }
  ctx.fillStyle = tema.tinta;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, e.x, e.y);
  ctx.restore();
}

/** Sacudida del fallo: corta y amortiguada. */
function sacudida(t: number): number {
  return t < 0.35 ? Math.sin(t * 55) * 5 * (1 - t / 0.35) : 0;
}

/** Estallido con onomatopeya en el centro de la rejilla, dimensionado para que quepa el texto. */
function pintarOnomatopeya(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  comp: Composicion,
  vista: Vista,
): void {
  const s = comp.rejilla.w;
  const cx = comp.rejilla.x + s / 2;
  const cy = comp.rejilla.y + s / 2;
  const p = tema.paleta;
  const cian = p[0] ?? '#1ba3dc';
  const amarillo = p[1] ?? '#f5d223';
  const rojo = p[2] ?? tema.acento;
  const texto = vista.fase === 'victoria' ? '¡BIEN!' : vista.fase === 'fallo' ? '¡UY!' : '¡TIEMPO!';

  let tam = acotar(s * 0.11, 22, 50);
  ctx.save();
  ctx.font = fuente(400, tam, tema.fuenteTitulo);
  let tw = ctx.measureText(texto).width;
  ctx.restore();
  // El texto cabe en el óvalo interior del estallido (≈ 0.6 del radio).
  let radio = Math.max(s * 0.17, tw / 1.7 / 0.6);
  const tope = s * 0.44;
  if (radio > tope) {
    tam *= tope / radio;
    tw *= tope / radio;
    radio = tope;
  }
  const aspecto = acotar((tam * 0.8 * 0.95) / 0.6 / radio, 0.55, 1);
  const k = vista.reducido ? 1 : 0.55 + 0.45 * salidaExpo(acotar(vista.edadFinal / 0.18, 0, 1));

  if (vista.fase === 'victoria') {
    if (!vista.reducido) lineasCineticas(ctx, tema, cx, cy, radio * k * 1.02, radio * k * 1.3, 26, 7);
    estallido(ctx, tema, cx, cy, radio * k, { puntas: 14, relleno: amarillo, aspecto, giro: -0.05, semilla: 51, registro: { dx: 3, dy: 3 } });
    rotulo(ctx, tema, texto, cx, cy, tam * k, { giro: -0.06, semilla: 1 });
  } else if (vista.fase === 'fallo') {
    estallido(ctx, tema, cx, cy, radio * k, { puntas: 10, relleno: rojo, aspecto, giro: 0.08, semilla: 52, profundidad: 0.36, registro: { dx: 3, dy: 3 } });
    rotulo(ctx, tema, texto, cx, cy, tam * k, { color: tema.fondo, registro: null, contorno: tema.tinta, grosorContorno: tam * 0.16, giro: 0.07, semilla: 2 });
  } else {
    estallido(ctx, tema, cx, cy, radio * k, {
      puntas: 16,
      relleno: tema.superficie,
      trama: tramaPuntos(ctx, cian, 6, 0.5),
      aspecto,
      giro: -0.03,
      semilla: 53,
      registro: { dx: 3, dy: 3 },
    });
    rotulo(ctx, tema, texto, cx, cy, tam * k, { giro: -0.05, semilla: 3 });
  }
}

function pintarEscena(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  comp: Composicion,
  partida: Partida,
  vista: Vista,
): void {
  pintarPapel(ctx, tema, comp.ancho, comp.alto);
  pintarMarcador(ctx, tema, comp, vista);
  vista.vinetas.forEach((v, i) => pintarVineta(ctx, tema, comp, partida, i, v, vista.reducido));
  if (vista.foco >= 0) {
    const v = vista.vinetas[vista.foco] as VistaVineta;
    const { r } = rectVisible(comp, vista.foco, v);
    const f = comp.foco;
    cartela(ctx, tema, { x: r.x - f, y: r.y - f, w: r.w + 2 * f, h: r.h + 2 * f }, { relleno: null, grosor: 4.5, semilla: 77 });
  }
  if (vista.fase === 'fallo' && vista.fallida >= 0) {
    const v = vista.vinetas[vista.fallida] as VistaVineta;
    const { r } = rectVisible(comp, vista.fallida, v);
    const avance = vista.reducido ? 1 : acotar(vista.edadFinal / 0.22, 0, 1);
    marcaFallo(ctx, tema, r.x + r.w * 0.53, r.y + r.h * 0.55, r.w * 0.62, avance);
  }
  if (vista.fase === 'victoria' || vista.fase === 'fallo' || vista.fase === 'tiempo') {
    pintarOnomatopeya(ctx, tema, comp, vista);
  }
}

// ───────────────────────── Montaje ─────────────────────────

export function montarMemoria(contexto: ContextoReto): RetoMontado {
  const { lienzo, tema, cronometro } = contexto;
  const partida = prepararPartida(contexto.azar);
  const secuencia = partida.secuencia;
  const reducido = movimientoReducido();

  let fase: Fase = 'mirar';
  /** Segundos en la fase actual. */
  let reloj = 0;
  /** Pasos ya acertados. */
  let posicion = 0;
  /** Edad del destello de cada viñeta (-1: apagada). */
  const destellos = [-1, -1, -1, -1];
  let fallida = -1;
  /** Viñeta bajo el puntero (aunque no esté activa). */
  let bajoPuntero = -1;
  let pulsada = -1;
  let punteroPulsado: number | null = null;
  let tipoPuntero = 'mouse';
  let foco = 0;
  let focoVisible = false;
  let cursor = '';
  let cronoEnMarcha = false;
  let terminado = false;
  let destruido = false;
  let listo = false;
  let comp = componer(320, 400);

  const superficie = prepararSuperficie(lienzo, (s) => {
    comp = componer(s.ancho, s.alto);
    if (listo && !destruido) pintar();
  });

  function vista(): Vista {
    const activa = fase === 'repetir';
    const mirar = fase === 'mirar' ? momentoMirar(reloj, secuencia) : null;
    const vinetas: VistaVineta[] = [];
    for (let i = 0; i < NUM_VINETAS; i++) {
      const destello = destellos[i] ?? -1;
      let encendida = false;
      let edad = 0;
      let lineas = true;
      if (mirar) {
        encendida = mirar.encendida === i;
        edad = mirar.edad;
      } else if (destello >= 0) {
        encendida = true;
        edad = destello;
      }
      if (fase === 'victoria') {
        encendida = true;
        edad = destello >= 0 ? destello : 1;
        lineas = false;
      }
      const hover = activa && bajoPuntero === i && (pulsada < 0 || pulsada === i);
      vinetas.push({
        encendida,
        edad,
        lineas,
        activa,
        hover,
        pulsada: activa && pulsada === i && bajoPuntero === i,
        temblor: fase === 'fallo' && i === fallida && !reducido ? sacudida(reloj) : 0,
      });
    }
    const casillas: EstadoCasilla[] = [];
    for (let k = 0; k < secuencia.length; k++) {
      if (mirar) casillas.push(k <= mirar.paso ? 'tinta' : 'lapiz');
      else casillas.push(k < posicion ? (partida.colores[secuencia[k] ?? 0] ?? 0) : 'tinta');
    }
    return {
      fase,
      vinetas,
      casillas,
      foco: activa && focoVisible ? foco : -1,
      fallida,
      edadFinal: reloj,
      reducido,
    };
  }

  function pintar(): void {
    pintarEscena(superficie.ctx, tema, comp, partida, vista());
  }

  function actualizarCursor(): void {
    const c = fase === 'repetir' && bajoPuntero >= 0 ? 'pointer' : 'default';
    if (c !== cursor) {
      cursor = c;
      lienzo.style.cursor = c;
    }
  }

  function pararCronometro(): void {
    if (!cronoEnMarcha) return;
    cronoEnMarcha = false;
    cronometro.detener();
  }

  function cambiarFase(nueva: Fase): void {
    fase = nueva;
    reloj = 0;
    pulsada = -1;
    punteroPulsado = null;
    actualizarCursor();
  }

  function empezarTurno(): void {
    cambiarFase('repetir');
    contexto.anunciar('Tu turno: repite la secuencia');
    cronoEnMarcha = true;
    cronometro.iniciar(FICHA.segundos, () => {
      cronoEnMarcha = false;
      if (destruido || terminado || fase !== 'repetir') return;
      cambiarFase('tiempo');
    });
  }

  function pulsar(i: number): void {
    if (destruido || fase !== 'repetir' || i < 0 || i >= NUM_VINETAS) return;
    foco = i;
    const veredicto = comprobarPulsacion(secuencia, posicion, i);
    if (veredicto === 'fallo') {
      fallida = i;
      pararCronometro();
      cambiarFase('fallo');
      return;
    }
    posicion++;
    destellos[i] = 0;
    if (veredicto === 'completa') {
      pararCronometro();
      cambiarFase('victoria');
    }
  }

  function terminar(resultado: ResultadoReto): void {
    if (terminado || destruido) return;
    terminado = true;
    // El último cuadro queda pintado; no hace falta seguir animando.
    animacion.detener();
    contexto.alTerminar(resultado);
  }

  function avanzar(dt: number): void {
    reloj += dt;
    for (let i = 0; i < NUM_VINETAS; i++) {
      const d = destellos[i] ?? -1;
      if (d >= 0) destellos[i] = d + dt > DESTELLO ? -1 : d + dt;
    }
    if (fase === 'mirar' && momentoMirar(reloj, secuencia).fin) empezarTurno();
    else if (fase === 'victoria' && reloj >= ESPERA_VICTORIA) terminar({ superado: true });
    else if (fase === 'fallo' && reloj >= ESPERA_FALLO) terminar({ superado: false, motivo: 'fallo' });
    else if (fase === 'tiempo' && reloj >= ESPERA_TIEMPO) terminar({ superado: false, motivo: 'tiempo' });
  }

  // Escuchas propias (tipo de puntero, salida del lienzo, foco); se registran antes que las de
  // escucharPuntero para conocer el tipo de puntero al procesar cada evento.
  const extras = new AbortController();
  const senal = { signal: extras.signal };
  const anotarTipo = (e: PointerEvent): void => {
    tipoPuntero = e.pointerType || 'mouse';
  };
  lienzo.addEventListener('pointerdown', anotarTipo, senal);
  lienzo.addEventListener('pointermove', anotarTipo, senal);
  lienzo.addEventListener('pointerleave', () => {
    if (punteroPulsado !== null) return;
    bajoPuntero = -1;
    actualizarCursor();
  }, senal);
  lienzo.addEventListener('blur', () => {
    focoVisible = false;
  }, senal);

  const puntero = escucharPuntero(lienzo, {
    abajo(p) {
      if (destruido) return;
      focoVisible = false;
      bajoPuntero = vinetaEn(comp, p.x, p.y);
      if (fase === 'repetir' && punteroPulsado === null && bajoPuntero >= 0) {
        pulsada = bajoPuntero;
        punteroPulsado = p.id;
      }
      actualizarCursor();
    },
    mover(p) {
      if (destruido) return;
      bajoPuntero = vinetaEn(comp, p.x, p.y);
      actualizarCursor();
    },
    arriba(p) {
      if (destruido) return;
      bajoPuntero = vinetaEn(comp, p.x, p.y);
      if (punteroPulsado === p.id) {
        const era = pulsada;
        pulsada = -1;
        punteroPulsado = null;
        if (era >= 0 && era === bajoPuntero) pulsar(era);
      }
      if (tipoPuntero !== 'mouse') bajoPuntero = -1;
      actualizarCursor();
    },
    cancelar() {
      pulsada = -1;
      punteroPulsado = null;
      bajoPuntero = -1;
      actualizarCursor();
    },
  });

  const teclado = escucharTeclado(lienzo, (e) => {
    if (destruido || e.altKey || e.ctrlKey || e.metaKey) return false;
    const tecla = e.key;
    const numero = teclaAVineta(tecla);
    const flecha = tecla === 'ArrowLeft' || tecla === 'ArrowRight' || tecla === 'ArrowUp' || tecla === 'ArrowDown';
    const accion = tecla === 'Enter' || tecla === ' ' || tecla === 'Spacebar';
    if (numero < 0 && !flecha && !accion) return false;
    // Fuera del turno la tecla se consume (sin desplazar la página) pero no hace nada.
    if (fase !== 'repetir') return true;
    if (flecha) {
      if (focoVisible) foco = moverFoco(foco, tecla);
      focoVisible = true;
      return true;
    }
    if (e.repeat) return true;
    if (numero >= 0) {
      pulsar(numero);
    } else if (!focoVisible) {
      focoVisible = true; // el primer Enter solo enseña dónde está el resaltado
    } else {
      pulsar(foco);
    }
    return true;
  });

  contexto.anunciar('Mira la secuencia');
  actualizarCursor();
  listo = true;
  pintar(); // precalienta tramas y papel antes del primer cuadro

  const animacion = bucle((dt) => {
    if (destruido) return;
    avanzar(dt);
    if (destruido) return; // alTerminar pudo desmontarnos
    pintar();
  });

  return {
    destruir() {
      if (destruido) return;
      destruido = true;
      animacion.detener();
      puntero.liberar();
      teclado.liberar();
      extras.abort();
      superficie.liberar();
      pararCronometro();
      lienzo.style.cursor = '';
    },
  };
}
