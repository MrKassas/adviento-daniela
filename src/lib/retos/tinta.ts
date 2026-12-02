/**
 * Tinta: el trazo común de «La página dominical».
 *
 * Caja de herramientas de dibujo en canvas 2D para que todos los retos compartan un mismo
 * mundo: papel periódico con grano, tinta de pincel con pulso de mano, tramas Ben-Day y
 * color impreso un poco fuera de registro.
 *
 * Reglas de la casa:
 * - Determinista: nada usa Math.random ni el reloj. Misma semilla, mismo dibujo (no «hierve»).
 * - Se dibuja en píxeles CSS con el contexto ya escalado por devicePixelRatio.
 * - Cada función deja el contexto como lo encontró y nunca toca su trazado actual (usa Path2D).
 * - Lienzos y patrones se crean una sola vez y se reutilizan (caché por contexto).
 * - Los colores salen del TemaLienzo; los hexadecimales de aquí solo son respaldo.
 */
import type { FuenteAzar, TemaLienzo } from '../tipos';
import type { Rect } from './lienzo';
import { acotar, fuente } from './lienzo';

const TAU = Math.PI * 2;
const RAIZ2 = Math.SQRT2;
/** Azul de boceto, solo si el tema no trae uno propio en `linea`. */
const LAPIZ_RESPALDO = '#9dc3ee';

type Punto = [number, number];

// ───────────────────────── Azar determinista ─────────────────────────

/** Mezcla una semilla cualquiera (también decimal o negativa) en 32 bits. */
function mezclar32(semilla: number): number {
  let h = (Number.isFinite(semilla) ? Math.round(semilla * 1000) : 0) | 0;
  h ^= 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Azar determinista a partir de una semilla: el pulso de un trazo debe ser idéntico en cada cuadro (que no "hierva"). */
export function pulso(semilla: number): FuenteAzar {
  let a = mezclar32(semilla);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash FNV-1a de un texto (para sembrar rótulos). */
function hashTexto(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 100000;
}

/** Número en [-1, 1). */
const signo = (az: FuenteAzar): number => az() * 2 - 1;
/** Número en [min, max). */
const entre = (az: FuenteAzar, min: number, max: number): number => min + (max - min) * az();
/** Escalón suave de Hermite entre e0 y e1 (admite e0 > e1). */
function suave(e0: number, e1: number, x: number): number {
  const t = acotar((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ───────────────────────── Lienzos y colores ─────────────────────────

type Lienzo = HTMLCanvasElement | OffscreenCanvas;
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Lienzo auxiliar (DOM u OffscreenCanvas). Null si el entorno no tiene ninguno. */
function crearLienzo(ancho: number, alto: number, lectura = false): { lienzo: Lienzo; c: Ctx2D } | null {
  const w = Math.max(1, Math.ceil(ancho));
  const h = Math.max(1, Math.ceil(alto));
  try {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const l = document.createElement('canvas');
      l.width = w;
      l.height = h;
      const c = l.getContext('2d', { willReadFrequently: lectura });
      if (c) return { lienzo: l, c };
    }
  } catch {
    /* sin DOM */
  }
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const l = new OffscreenCanvas(w, h);
      const c = l.getContext('2d', { willReadFrequently: lectura });
      if (c) return { lienzo: l, c };
    }
  } catch {
    /* sin lienzo fuera de pantalla */
  }
  return null;
}

const rgbCache = new Map<string, [number, number, number]>();
let muestreador: Ctx2D | null | undefined;

/** Convierte cualquier color CSS en [r, g, b] 0–255 (pintándolo en un píxel). */
function rgbDe(color: string): [number, number, number] {
  const hit = rgbCache.get(color);
  if (hit) return [hit[0], hit[1], hit[2]];
  let rgb: [number, number, number] = [128, 128, 128];
  if (muestreador === undefined) {
    const m = crearLienzo(1, 1, true);
    muestreador = m ? m.c : null;
  }
  if (muestreador) {
    try {
      const c = muestreador;
      c.clearRect(0, 0, 1, 1);
      c.fillStyle = '#000';
      c.fillStyle = color;
      c.fillRect(0, 0, 1, 1);
      const d = c.getImageData(0, 0, 1, 1).data;
      rgb = [d[0] ?? 128, d[1] ?? 128, d[2] ?? 128];
    } catch {
      /* color ilegible: gris neutro */
    }
  }
  if (rgbCache.size > 256) rgbCache.clear();
  rgbCache.set(color, rgb);
  return rgb;
}

/**
 * Color resultante de sobreimprimir dos tintas (multiplicar): naranja = amarillo + rojo,
 * verde = cian + amarillo. Devuelve `rgb(...)`.
 */
export function sobreimprimir(a: string, b: string): string {
  const [r1, g1, b1] = rgbDe(a);
  const [r2, g2, b2] = rgbDe(b);
  return `rgb(${Math.round((r1 * r2) / 255)}, ${Math.round((g1 * g2) / 255)}, ${Math.round((b1 * b2) / 255)})`;
}

/** Azul de boceto del tema: `tema.linea` si se distingue de la tinta; si no, el azul de respaldo. */
export function colorLapiz(tema: TemaLienzo): string {
  return tema.linea && tema.linea !== tema.tinta ? tema.linea : LAPIZ_RESPALDO;
}

/** ¿Es un color de papel del tema? (se imprime opaco y con grano, no se sobreimprime). */
function esPapel(tema: TemaLienzo, c: string): boolean {
  return c === tema.superficie || c === tema.fondo || c === tema.superficieAlta;
}

// ───────────────────────── Cachés de patrones ─────────────────────────

const teselas = new Map<string, Lienzo | null>();
const patronesPorCtx = new WeakMap<object, Map<string, CanvasPattern | null>>();

function patronCacheado(
  ctx: CanvasRenderingContext2D,
  clave: string,
  fabricar: () => CanvasPattern | null,
): CanvasPattern | null {
  let mapa = patronesPorCtx.get(ctx);
  if (!mapa) {
    mapa = new Map();
    patronesPorCtx.set(ctx, mapa);
  }
  if (mapa.has(clave)) return mapa.get(clave) ?? null;
  let p: CanvasPattern | null = null;
  try {
    p = fabricar();
  } catch {
    p = null;
  }
  if (mapa.size >= 128) mapa.clear();
  mapa.set(clave, p);
  return p;
}

let escalaPatronOk: boolean | undefined;
function puedeEscalarPatron(): boolean {
  if (escalaPatronOk === undefined) {
    escalaPatronOk =
      typeof CanvasPattern !== 'undefined' &&
      typeof CanvasPattern.prototype.setTransform === 'function' &&
      typeof DOMMatrix !== 'undefined';
  }
  return escalaPatronOk;
}

/** Resolución de las teselas: píxeles de dispositivo por píxel CSS (1–4), según la escala del contexto. */
function resolucion(ctx: CanvasRenderingContext2D): number {
  if (!puedeEscalarPatron()) return 1;
  let s = 1;
  try {
    const m = ctx.getTransform();
    s = Math.hypot(m.a, m.b);
  } catch {
    s = 1;
  }
  if (!Number.isFinite(s) || s <= 0) s = 1;
  return acotar(Math.ceil(s - 0.15), 1, 4);
}

function escalarPatron(p: CanvasPattern, k: number): void {
  if (k === 1) return;
  try {
    p.setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
  } catch {
    /* sin setTransform: se verá algo más grueso */
  }
}

// ───────────────────────── Papel ─────────────────────────

const LADO_GRANO = 160; // px CSS de la tesela de grano

/** Rejilla periódica de ruido de valor. */
function rejilla(az: FuenteAzar, n: number): Float32Array {
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = az();
  return g;
}
/** Muestra bilineal suavizada de una rejilla periódica n×n. */
function muestra(g: Float32Array, n: number, u: number, v: number): number {
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  let fx = u - x0;
  let fy = v - y0;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const xa = ((x0 % n) + n) % n;
  const ya = ((y0 % n) + n) % n;
  const xb = (xa + 1) % n;
  const yb = (ya + 1) % n;
  const a = g[ya * n + xa] ?? 0;
  const b = g[ya * n + xb] ?? 0;
  const c = g[yb * n + xa] ?? 0;
  const d = g[yb * n + xb] ?? 0;
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * Tesela opaca de papel a k píxeles de dispositivo por px CSS: el color base salpicado de una
 * fibra fina y pareja (ruido de valor de ~1 px CSS umbralizado), del mismo tono pero más oscura.
 */
function teselaGrano(color: string, k: number): Lienzo | null {
  const clave = `g|${color}|${k}`;
  if (teselas.has(clave)) return teselas.get(clave) ?? null;
  const n = LADO_GRANO * k;
  const t = crearLienzo(n, n);
  let res: Lienzo | null = null;
  if (t) {
    try {
      const img = t.c.createImageData(n, n);
      const d = img.data;
      const [r, g, b] = rgbDe(color);
      // fibra: el tono del papel, oscurecido y algo más cálido
      const or = r * 0.4;
      const og = g * 0.35;
      const ob = b * 0.27;
      const az = pulso(1207);
      const fino = rejilla(az, LADO_GRANO * 2); // celdas de 0.5 px CSS
      const medio = rejilla(az, LADO_GRANO); // 1 px CSS
      const grueso = rejilla(az, LADO_GRANO / 2); // 2 px CSS
      let i = 0;
      for (let py = 0; py < n; py++) {
        const v = (py + 0.5) / k;
        for (let px = 0; px < n; px++) {
          const u = (px + 0.5) / k;
          const val =
            0.5 * muestra(medio, LADO_GRANO, u, v) +
            0.3 * muestra(fino, LADO_GRANO * 2, u * 2, v * 2) +
            0.2 * muestra(grueso, LADO_GRANO / 2, u / 2, v / 2);
          // casi todo el papel lleva algo de fibra; solo algunas motas llegan a ~0.3
          const a = Math.min(0.42, 0.1 * Math.exp(5.2 * (val - 0.5)));
          d[i] = r + (or - r) * a;
          d[i + 1] = g + (og - g) * a;
          d[i + 2] = b + (ob - b) * a;
          d[i + 3] = 255;
          i += 4;
        }
      }
      t.c.putImageData(img, 0, 0);
      res = t.lienzo;
    } catch {
      res = null;
    }
  }
  teselas.set(clave, res);
  return res;
}

const LADO_MANCHA = 64; // px de la tesela de manchas (se amplía ×9)

/** Tesela translúcida de manchas grandes y muy suaves (el papel no absorbe igual en todas partes). */
function teselaMancha(color: string): Lienzo | null {
  const clave = `m|${color}`;
  if (teselas.has(clave)) return teselas.get(clave) ?? null;
  const n = LADO_MANCHA;
  const t = crearLienzo(n, n);
  let res: Lienzo | null = null;
  if (t) {
    try {
      const img = t.c.createImageData(n, n);
      const d = img.data;
      const [r, g, b] = rgbDe(color);
      const az = pulso(4411);
      const g1 = rejilla(az, 6);
      const g2 = rejilla(az, 16);
      let i = 0;
      for (let py = 0; py < n; py++) {
        for (let px = 0; px < n; px++) {
          const val =
            0.7 * muestra(g1, 6, (px * 6) / n, (py * 6) / n) + 0.3 * muestra(g2, 16, (px * 16) / n, (py * 16) / n);
          d[i] = r * 0.55;
          d[i + 1] = g * 0.5;
          d[i + 2] = b * 0.4;
          d[i + 3] = suave(0.42, 0.8, val) * 16;
          i += 4;
        }
      }
      t.c.putImageData(img, 0, 0);
      res = t.lienzo;
    } catch {
      res = null;
    }
  }
  teselas.set(clave, res);
  return res;
}

/**
 * Patrón de papel con grano del color dado (cacheado). Úsalo como `fillStyle` para pintar
 * zonas de papel que deban verse como el fondo. Si no hay lienzos, devuelve el color plano.
 */
export function texturaPapel(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | string {
  const k = resolucion(ctx);
  const p = patronCacheado(ctx, `p|${color}|${k}`, () => {
    const t = teselaGrano(color, k);
    if (!t) return null;
    const pat = ctx.createPattern(t, 'repeat');
    if (pat) escalarPatron(pat, k);
    return pat;
  });
  return p ?? color;
}

function patronMancha(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | null {
  if (!puedeEscalarPatron()) return null;
  return patronCacheado(ctx, `m|${color}`, () => {
    const t = teselaMancha(color);
    if (!t) return null;
    const pat = ctx.createPattern(t, 'repeat');
    if (pat) escalarPatron(pat, 1 / 9);
    return pat;
  });
}

/** Rellena `forma` con papel del color dado (grano y manchas). */
function rellenarPapel(ctx: CanvasRenderingContext2D, color: string, forma: Path2D): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.fillStyle = texturaPapel(ctx, color);
  ctx.fill(forma);
  const m = patronMancha(ctx, color);
  if (m) {
    ctx.fillStyle = m;
    ctx.fill(forma);
  }
  ctx.restore();
}

/** Fondo de papel periódico con grano sutil. Cachea el grano en un lienzo fuera de pantalla. */
export function pintarPapel(ctx: CanvasRenderingContext2D, tema: TemaLienzo, ancho: number, alto: number): void {
  if (!(ancho > 0 && alto > 0)) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.fillStyle = texturaPapel(ctx, tema.fondo);
  ctx.fillRect(0, 0, ancho, alto);
  const m = patronMancha(ctx, tema.fondo);
  if (m) {
    ctx.fillStyle = m;
    ctx.fillRect(0, 0, ancho, alto);
  }
  ctx.restore();
}

// ───────────────────────── Trama Ben-Day ─────────────────────────

/** Trama de puntos Ben-Day como patrón reutilizable (cacheado por color, paso y proporción). `paso` en px CSS (por defecto 7), `proporcion` 0–1 del diámetro respecto al paso (por defecto 0.55). Rejilla girada 45°. */
export function tramaPuntos(
  ctx: CanvasRenderingContext2D,
  color: string,
  paso = 7,
  proporcion = 0.55,
): CanvasPattern | string {
  const p = acotar(Number.isFinite(paso) ? paso : 7, 1.5, 64);
  const q = acotar(Number.isFinite(proporcion) ? proporcion : 0.55, 0.05, 1);
  const k = resolucion(ctx);
  const clave = `t|${color}|${p.toFixed(2)}|${q.toFixed(3)}|${k}`;
  const pat = patronCacheado(ctx, clave, () => {
    // Rejilla cuadrada girada 45° = tesela recta de lado paso·√2 con puntos en esquinas y centro.
    const lado = Math.max(2, Math.round(p * RAIZ2 * k));
    const t = crearLienzo(lado, lado);
    if (!t) return null;
    const c = t.c;
    const radio = (q * lado) / (2 * RAIZ2);
    c.fillStyle = color;
    c.beginPath();
    const centros: Punto[] = [[0, 0], [lado, 0], [0, lado], [lado, lado], [lado / 2, lado / 2]];
    for (const [x, y] of centros) {
      c.moveTo(x + radio, y);
      c.arc(x, y, radio, 0, TAU);
    }
    c.fill();
    const patron = ctx.createPattern(t.lienzo, 'repeat');
    if (patron) escalarPatron(patron, k);
    return patron;
  });
  return pat ?? color;
}

// ───────────────────────── Estilo de tinta ─────────────────────────

export interface EstiloTinta {
  /** Relleno de la forma: color, patrón o null (sin relleno). Por defecto el papel (`tema.superficie`). */
  relleno?: string | CanvasPattern | null;
  /** Segundo relleno superpuesto (típicamente una trama de puntos sobre un color plano). */
  trama?: string | CanvasPattern | null;
  /** Color de la línea. Por defecto `tema.tinta`. Usa el azul de boceto para estados "a lápiz". */
  trazo?: string;
  /** Grosor de la línea en px. Por defecto 4 (3 en la cartela). */
  grosor?: number;
  /** Semilla del pulso de mano; misma semilla = mismo dibujo. */
  semilla?: number;
  /** Desplazamiento del color respecto a la línea, para el fuera de registro. Por defecto { dx: 2, dy: 2 }; null lo desactiva. */
  registro?: { dx: number; dy: number } | null;
  /** Trazo doble y suelto, como de lápiz (para bocetos). Sin relleno salvo que se pida. */
  lapiz?: boolean;
  /**
   * Sombra impresa dura (no difusa): la silueta repetida detrás, desplazada (dx, dy).
   * Por defecto se rellena con trama de puntos de tinta. Útil para botones «levantados».
   */
  sombra?: { dx: number; dy: number; relleno?: string | CanvasPattern } | null;
}

interface Resuelto {
  relleno: string | CanvasPattern | null;
  trama: string | CanvasPattern | null;
  trazo: string;
  grosor: number;
  semilla: number;
  dx: number;
  dy: number;
  lapiz: boolean;
  sombra: { dx: number; dy: number; relleno: string | CanvasPattern } | null;
}

function resolver(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  e: EstiloTinta | undefined,
  grosorBase: number,
  semillaBase: number,
): Resuelto {
  const est = e ?? {};
  const lapiz = est.lapiz === true;
  const g = est.grosor;
  const reg = est.registro === null ? { dx: 0, dy: 0 } : (est.registro ?? { dx: 2, dy: 2 });
  const s = est.sombra;
  return {
    relleno: est.relleno === undefined ? (lapiz ? null : tema.superficie) : est.relleno,
    trama: est.trama ?? null,
    trazo: est.trazo ?? (lapiz ? colorLapiz(tema) : tema.tinta),
    grosor: g !== undefined && Number.isFinite(g) ? acotar(g, 0.5, 40) : grosorBase,
    semilla: est.semilla ?? semillaBase,
    dx: reg.dx,
    dy: reg.dy,
    lapiz,
    sombra: s ? { dx: s.dx, dy: s.dy, relleno: s.relleno ?? tramaPuntos(ctx, tema.tinta, 5, 0.6) } : null,
  };
}

/** Planchas de color bajo la línea: sombra, papel, color fuera de registro y trama. */
function imprimirPlanchas(ctx: CanvasRenderingContext2D, tema: TemaLienzo, e: Resuelto, silueta: Path2D): void {
  if (e.sombra) {
    ctx.save();
    ctx.translate(e.sombra.dx, e.sombra.dy);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = e.sombra.relleno;
    ctx.fill(silueta);
    ctx.restore();
  }
  const r = e.relleno;
  if (r !== null && typeof r === 'string' && (r === tema.tinta || r === e.trazo)) {
    // la plancha negra es la misma de la línea: va en registro
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = r;
    ctx.fill(silueta);
    ctx.restore();
  } else if (r !== null) {
    const papel = typeof r === 'string' && esPapel(tema, r);
    rellenarPapel(ctx, papel ? (r as string) : tema.superficie, silueta);
    if (!papel) {
      ctx.save();
      ctx.translate(e.dx, e.dy);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = r;
      ctx.fill(silueta);
      ctx.restore();
    }
  }
  if (e.trama !== null) {
    // la trama es otra plancha: su propio desajuste
    ctx.save();
    ctx.translate(-e.dx * 0.5, e.dy);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = e.trama;
    ctx.fill(silueta);
    ctx.restore();
  }
}

interface Pasada {
  p: Path2D;
  ancho: number;
  alfa: number;
}

/** Trazos de lápiz de boceto: varias pasadas finas y translúcidas. */
function trazarLapiz(ctx: CanvasRenderingContext2D, color: string, pasadas: Pasada[]): void {
  const a0 = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const q of pasadas) {
    ctx.globalAlpha = a0 * q.alfa;
    ctx.lineWidth = q.ancho;
    ctx.stroke(q.p);
  }
  ctx.globalAlpha = a0;
}

const anchoLapiz = (g: number): number => acotar(g * 0.44, 1, 2.2);

// ───────────────────────── Pincel ─────────────────────────

/**
 * Añade a `p` una cinta de pincel que sigue los puntos (xs, ys) con ancho total `ws` en cada
 * punto y remates redondos. Todas las cintas tienen la misma orientación: se pueden unir en un
 * solo Path2D y rellenar con la regla nonzero.
 */
function cinta(p: Path2D, xs: number[], ys: number[], ws: number[]): void {
  const n = xs.length;
  if (n < 2) return;
  const lx: number[] = [];
  const ly: number[] = [];
  const rx: number[] = [];
  const ry: number[] = [];
  let a0 = 0;
  let an = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    let tx = (xs[b] ?? 0) - (xs[a] ?? 0);
    let ty = (ys[b] ?? 0) - (ys[a] ?? 0);
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    if (i === 0) a0 = Math.atan2(ty, tx);
    if (i === n - 1) an = Math.atan2(ty, tx);
    const h = Math.max(0.05, (ws[i] ?? 1) / 2);
    const x = xs[i] ?? 0;
    const y = ys[i] ?? 0;
    lx.push(x - ty * h);
    ly.push(y + tx * h);
    rx.push(x + ty * h);
    ry.push(y - tx * h);
  }
  p.moveTo(lx[0] ?? 0, ly[0] ?? 0);
  for (let i = 1; i < n; i++) p.lineTo(lx[i] ?? 0, ly[i] ?? 0);
  p.arc(xs[n - 1] ?? 0, ys[n - 1] ?? 0, Math.max(0.05, (ws[n - 1] ?? 1) / 2), an + Math.PI / 2, an - Math.PI / 2, true);
  for (let i = n - 1; i >= 0; i--) p.lineTo(rx[i] ?? 0, ry[i] ?? 0);
  p.arc(xs[0] ?? 0, ys[0] ?? 0, Math.max(0.05, (ws[0] ?? 1) / 2), a0 - Math.PI / 2, a0 - Math.PI * 1.5, true);
  p.closePath();
}

/** Curva suave por los puntos medios (cuadráticas). Abierta: empieza y acaba exactamente en los extremos. */
function curvaSuave(p: Path2D, pts: Punto[], cerrada: boolean): void {
  const n = pts.length;
  if (n < 2) return;
  if (cerrada) {
    const [ax, ay] = pts[n - 1] as Punto;
    const [bx, by] = pts[0] as Punto;
    p.moveTo((ax + bx) / 2, (ay + by) / 2);
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i] as Punto;
      const [x2, y2] = pts[(i + 1) % n] as Punto;
      p.quadraticCurveTo(x, y, (x + x2) / 2, (y + y2) / 2);
    }
    p.closePath();
    return;
  }
  const [x0, y0] = pts[0] as Punto;
  p.moveTo(x0, y0);
  for (let i = 1; i < n - 1; i++) {
    const [x, y] = pts[i] as Punto;
    const [x2, y2] = pts[i + 1] as Punto;
    p.quadraticCurveTo(x, y, (x + x2) / 2, (y + y2) / 2);
  }
  const [xn, yn] = pts[n - 1] as Punto;
  p.lineTo(xn, yn);
}

function poligono(p: Path2D, pts: Punto[]): void {
  pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.closePath();
}

// ───────────────────────── Viñeta y cartela ─────────────────────────

interface Lado {
  ax: number;
  ay: number;
  L: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  b1: number;
  b2: number;
}

/** Cuatro lados (sentido horario) con esquinas movidas y una comba leve; la normal apunta hacia dentro. */
function ladosRect(r: Rect, inset: number, az: FuenteAzar, combaMax: number, esquina: number): Lado[] {
  const x0 = r.x + inset;
  const y0 = r.y + inset;
  const x1 = r.x + r.w - inset;
  const y1 = r.y + r.h - inset;
  const base: Punto[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const esq = base.map(([x, y]): Punto => [x + signo(az) * esquina, y + signo(az) * esquina]);
  const lados: Lado[] = [];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = esq[i] as Punto;
    const [bx, by] = esq[(i + 1) % 4] as Punto;
    const L = Math.max(0.5, Math.hypot(bx - ax, by - ay));
    const ux = (bx - ax) / L;
    const uy = (by - ay) / L;
    const comba = Math.min(combaMax, 0.2 + L * 0.005);
    lados.push({ ax, ay, L, ux, uy, nx: -uy, ny: ux, b1: signo(az) * comba, b2: signo(az) * comba * 0.35 });
  }
  return lados;
}

function enLado(l: Lado, s: number): Punto {
  const t = acotar(s / l.L, 0, 1);
  const off = l.b1 * Math.sin(Math.PI * t) + l.b2 * Math.sin(TAU * t);
  return [l.ax + l.ux * s + l.nx * off, l.ay + l.uy * s + l.ny * off];
}

function siluetaLados(lados: Lado[]): Path2D {
  const p = new Path2D();
  lados.forEach((l, i) => {
    const m = acotar(Math.ceil(l.L / 10), 3, 64);
    for (let j = 0; j < m; j++) {
      const [x, y] = enLado(l, (l.L * j) / m);
      if (i === 0 && j === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
  });
  p.closePath();
  return p;
}

/** Un lado como pincelada: se pasa de la esquina, respira y se afina en las puntas. */
function ladoPincel(
  p: Path2D,
  l: Lado,
  g: number,
  az: FuenteAzar,
  pasaMin: number,
  pasaMax: number,
  respira: number,
): void {
  const os = entre(az, pasaMin, pasaMax);
  const oe = entre(az, pasaMin, pasaMax);
  const f1 = az() * TAU;
  const f2 = az() * TAU;
  const k1 = entre(az, 0.6, 1.4);
  const k2 = entre(az, 2, 3.4);
  const total = os + l.L + oe;
  const m = acotar(Math.ceil(total / 6), 6, 96);
  const xs: number[] = [];
  const ys: number[] = [];
  const ws: number[] = [];
  for (let j = 0; j <= m; j++) {
    const s = -os + (total * j) / m;
    const [x, y] = enLado(l, s);
    const t = s / l.L;
    const resp = 1 + respira * (0.6 * Math.sin(TAU * k1 * t + f1) + 0.4 * Math.sin(TAU * k2 * t + f2));
    let afina = 1;
    if (s < 0) afina = 0.4 + 0.6 * suave(0, 1, (s + os) / os);
    else if (s > l.L) afina = 0.4 + 0.6 * suave(0, 1, (l.L + oe - s) / oe);
    xs.push(x);
    ys.push(y);
    ws.push(Math.max(0.4, g * resp * afina));
  }
  cinta(p, xs, ys, ws);
}

/** Boceto a lápiz de los lados: dos pasadas sueltas que se pasan de las esquinas y unos repasos. */
function lapizLados(lados: Lado[], az: FuenteAzar, g: number): Pasada[] {
  const w1 = anchoLapiz(g);
  const menor = Math.min(...lados.map((l) => l.L));
  const ext = Math.min(6, 1.2 + menor * 0.035);
  const jit = Math.min(1.4, 0.3 + menor * 0.01);
  const pasada = (ancho: number, alfa: number): Pasada => {
    const p = new Path2D();
    for (const l of lados) {
      const e1 = entre(az, 0.35, 1) * ext;
      const e2 = entre(az, 0.35, 1) * ext;
      const j1 = signo(az) * jit;
      const j2 = signo(az) * jit;
      const bow = signo(az) * Math.min(1.6, l.L * 0.008);
      p.moveTo(l.ax - l.ux * e1 + l.nx * j1, l.ay - l.uy * e1 + l.ny * j1);
      p.quadraticCurveTo(
        l.ax + (l.ux * l.L) / 2 + l.nx * bow,
        l.ay + (l.uy * l.L) / 2 + l.ny * bow,
        l.ax + l.ux * (l.L + e2) + l.nx * j2,
        l.ay + l.uy * (l.L + e2) + l.ny * j2,
      );
    }
    return { p, ancho, alfa };
  };
  const repasos = new Path2D();
  for (let i = 0; i < 3; i++) {
    const l = lados[Math.floor(az() * 4) % 4] as Lado;
    const a = entre(az, 0.05, 0.5);
    const b = Math.min(0.98, a + entre(az, 0.25, 0.45));
    const o = signo(az) * jit * 1.2;
    repasos.moveTo(l.ax + l.ux * l.L * a + l.nx * o, l.ay + l.uy * l.L * a + l.ny * o);
    repasos.lineTo(l.ax + l.ux * l.L * b + l.nx * o * 0.6, l.ay + l.uy * l.L * b + l.ny * o * 0.6);
  }
  return [pasada(w1, 1), pasada(w1 * 0.65, 0.8), { p: repasos, ancho: w1 * 0.55, alfa: 0.6 }];
}

function rectTinta(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  r: Rect,
  estilo: EstiloTinta | undefined,
  recta: boolean,
): void {
  if (!(r.w > 1 && r.h > 1)) return;
  const e = resolver(ctx, tema, estilo, recta ? 3 : 4, recta ? 2 : 1);
  const g = e.grosor;
  const menor = Math.min(r.w, r.h);
  const cfg = recta
    ? { comba: 0.6, esquina: 0.35, pasaMin: 0.4, pasaMax: 1.6, respira: 0.07 }
    : { comba: 1.9, esquina: 0.9, pasaMin: 1.6, pasaMax: 4, respira: 0.16 };
  const pasaMax = Math.min(cfg.pasaMax, 0.8 + menor * 0.04);
  const pasaMin = Math.min(cfg.pasaMin, pasaMax * 0.5);
  const az = pulso(e.semilla * 31 + (recta ? 7 : 3));
  const lados = ladosRect(r, g / 2, az, cfg.comba, cfg.esquina);
  const silueta = siluetaLados(lados);
  ctx.save();
  imprimirPlanchas(ctx, tema, e, silueta);
  if (e.lapiz) {
    trazarLapiz(ctx, e.trazo, lapizLados(lados, az, g));
  } else {
    const tinta = new Path2D();
    for (const l of lados) ladoPincel(tinta, l, g, az, pasaMin, pasaMax, cfg.respira);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = e.trazo;
    ctx.fill(tinta);
  }
  ctx.restore();
}

/** Viñeta: rectángulo con borde de tinta a mano. Deja ~4 px libres alrededor para las esquinas que se pasan. */
export function vineta(ctx: CanvasRenderingContext2D, tema: TemaLienzo, r: Rect, estilo?: EstiloTinta): void {
  rectTinta(ctx, tema, r, estilo, false);
}

/** Cartela de narración: rectángulo más pequeño y recto que la viñeta, pensado para contener texto u opciones. */
export function cartela(ctx: CanvasRenderingContext2D, tema: TemaLienzo, r: Rect, estilo?: EstiloTinta): void {
  rectTinta(ctx, tema, r, estilo, true);
}

// ───────────────────────── Bocadillo ─────────────────────────

const EXP_BOCADILLO = 2 / 2.25; // superelipse algo más llena que un óvalo: cabe más texto

/** Contorno cerrado del bocadillo (óvalo irregular) y, si procede, su cola fundida en un solo trazo. */
function contornoBocadillo(
  r: Rect,
  cola: { x: number; y: number } | null | undefined,
  inset: number,
  az: FuenteAzar,
): Path2D {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const menor = Math.min(r.w, r.h) / 2;
  const dev = acotar(menor * 0.03, 0.3, 4.5);
  const rx = Math.max(1, r.w / 2 - inset - dev);
  const ry = Math.max(1, r.h / 2 - inset - dev);
  const f1 = az() * TAU;
  const f2 = az() * TAU;
  const f3 = az() * TAU;
  const a1 = entre(az, 0.5, 1);
  const a2 = entre(az, 0.25, 0.55);
  const a3 = entre(az, 0.1, 0.3);
  const curva = az() < 0.5 ? -1 : 1;
  const punto = (t: number): Punto => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const d = dev * (a1 * Math.sin(2 * t + f1) + a2 * Math.sin(3 * t + f2) + a3 * Math.sin(5 * t + f3));
    return [
      cx + (rx + d) * Math.sign(c) * Math.pow(Math.abs(c), EXP_BOCADILLO),
      cy + (ry + d) * Math.sign(s) * Math.pow(Math.abs(s), EXP_BOCADILLO),
    ];
  };
  const n = acotar(Math.ceil((Math.PI * (rx + ry)) / 9), 24, 120);
  const p = new Path2D();
  let t1 = 0;
  let t2 = 0;
  let conCola = false;
  if (cola && Number.isFinite(cola.x) && Number.isFinite(cola.y)) {
    const vx = (cola.x - cx) / rx;
    const vy = (cola.y - cy) / ry;
    if (Math.hypot(vx, vy) > 1.12) {
      conCola = true;
      const fi = Math.atan2(vy, vx);
      const wb = acotar(menor * 0.3, 3, 40);
      const radioLocal = Math.hypot(rx * Math.cos(fi), ry * Math.sin(fi));
      const delta = acotar(wb / radioLocal, 0.08, 0.6);
      t1 = fi + delta;
      t2 = fi - delta + TAU;
    }
  }
  if (!cola || !conCola) {
    const pts: Punto[] = [];
    for (let i = 0; i < n; i++) pts.push(punto((i / n) * TAU));
    curvaSuave(p, pts, true);
    return p;
  }
  const pts: Punto[] = [];
  for (let i = 0; i <= n; i++) pts.push(punto(t1 + ((t2 - t1) * i) / n));
  curvaSuave(p, pts, false);
  const [bx1, by1] = pts[0] as Punto;
  const [bx2, by2] = pts[n] as Punto;
  const mx = (bx1 + bx2) / 2;
  const my = (by1 + by2) / 2;
  const lx = cola.x - mx;
  const ly = cola.y - my;
  const largo = Math.hypot(lx, ly) || 1;
  const px = -ly / largo;
  const py = lx / largo;
  const flex = largo * 0.14 * curva;
  p.quadraticCurveTo((bx2 + cola.x) / 2 + px * flex, (by2 + cola.y) / 2 + py * flex, cola.x, cola.y);
  p.quadraticCurveTo((cola.x + bx1) / 2 + px * flex * 0.8, (cola.y + by1) / 2 + py * flex * 0.8, bx1, by1);
  p.closePath();
  return p;
}

/** Bocadillo de diálogo (óvalo irregular) con cola opcional que apunta a `cola`. */
export function bocadillo(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  r: Rect,
  cola?: { x: number; y: number } | null,
  estilo?: EstiloTinta,
): void {
  if (!(r.w > 4 && r.h > 4)) return;
  const e = resolver(ctx, tema, estilo, 4, 9);
  const silueta = contornoBocadillo(r, cola, e.grosor / 2, pulso(e.semilla * 23 + 1));
  ctx.save();
  imprimirPlanchas(ctx, tema, e, silueta);
  if (e.lapiz) {
    const w1 = anchoLapiz(e.grosor);
    const otra = contornoBocadillo(r, cola, e.grosor / 2, pulso(e.semilla * 23 + 2));
    trazarLapiz(ctx, e.trazo, [
      { p: silueta, ancho: w1, alfa: 1 },
      { p: otra, ancho: w1 * 0.65, alfa: 0.8 },
    ]);
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = e.trazo;
    ctx.lineWidth = e.grosor;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(silueta);
  }
  ctx.restore();
}

/** Caja útil para texto dentro de un bocadillo dibujado en `r` (sin contar la cola). */
export function interiorBocadillo(r: Rect, grosor = 4): Rect {
  const w = Math.max(0, r.w * 0.7 - grosor * 1.5);
  const h = Math.max(0, r.h * 0.68 - grosor * 1.5);
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

// ───────────────────────── Estallido ─────────────────────────

/** Estallido de puntas irregulares centrado en (cx, cy). `aspecto` = alto/ancho (por defecto 1); `giro` en radianes. */
export function estallido(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  cx: number,
  cy: number,
  radio: number,
  opciones?: EstiloTinta & { puntas?: number; profundidad?: number; aspecto?: number; giro?: number },
): void {
  if (!(radio > 1)) return;
  const o = opciones ?? {};
  const e = resolver(ctx, tema, o, 4, 5);
  const n = acotar(Math.round(o.puntas ?? 12), 3, 64);
  const prof = acotar(o.profundidad ?? 0.32, 0.05, 0.9);
  const asp = acotar(o.aspecto ?? 1, 0.2, 5);
  const giro = o.giro ?? 0;
  const R = Math.max(1, radio - e.grosor * 0.9);
  const az = pulso(e.semilla * 17 + n);
  const paso = TAU / n;
  const a0 = -Math.PI / 2 + giro + signo(az) * paso * 0.25;
  const verts: number[] = []; // ángulo, radio, ángulo, radio…
  for (let i = 0; i < n; i++) {
    verts.push(a0 + i * paso + signo(az) * paso * 0.16, R * entre(az, 0.8, 1));
    verts.push(a0 + (i + 0.5) * paso + signo(az) * paso * 0.12, R * (1 - prof) * entre(az, 0.88, 1.08));
  }
  const forma = (jit: FuenteAzar | null, j: number): Path2D => {
    const pts: Punto[] = [];
    for (let i = 0; i < verts.length; i += 2) {
      const a = (verts[i] ?? 0) + (jit ? signo(jit) * 0.02 : 0);
      const rr = (verts[i + 1] ?? 0) + (jit ? signo(jit) * j : 0);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * asp]);
    }
    const p = new Path2D();
    poligono(p, pts);
    return p;
  };
  const silueta = forma(null, 0);
  ctx.save();
  imprimirPlanchas(ctx, tema, e, silueta);
  if (e.lapiz) {
    const w1 = anchoLapiz(e.grosor);
    trazarLapiz(ctx, e.trazo, [
      { p: silueta, ancho: w1, alfa: 1 },
      { p: forma(pulso(e.semilla * 17 + n + 1), Math.min(2.5, radio * 0.03)), ancho: w1 * 0.65, alfa: 0.8 },
    ]);
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = e.trazo;
    ctx.lineWidth = e.grosor;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 10;
    ctx.stroke(silueta);
  }
  ctx.restore();
}

// ───────────────────────── Rótulo ─────────────────────────

/**
 * Rótulo de pincel con sombra de color fuera de registro y contorno opcional. `giro` en radianes.
 * Deja el texto centrado en (x, y) salvo que se indique otra alineación (entonces `x` es el borde).
 * Cada letra se tuerce un poco (determinista por texto y `semilla`; `temblor` 0 lo apaga).
 * `trama` añade una segunda plancha de puntos aún más desplazada; `lapiz` lo deja en boceto.
 */
export function rotulo(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  texto: string,
  x: number,
  y: number,
  tamano: number,
  opciones?: {
    color?: string;
    registro?: string | null;
    contorno?: string | null;
    alineacion?: CanvasTextAlign;
    giro?: number;
    familia?: string;
    trama?: string | null;
    grosorContorno?: number;
    semilla?: number;
    temblor?: number;
    lapiz?: boolean;
  },
): void {
  if (!texto || !(tamano > 0)) return;
  const o = opciones ?? {};
  const color = o.color ?? tema.tinta;
  const registro = o.registro === undefined ? tema.acento : o.registro;
  const contorno = o.contorno ?? null;
  const alin = o.alineacion ?? 'center';
  const giro = o.giro ?? 0;
  const temblor = o.temblor ?? 1;
  const cw = o.grosorContorno ?? tamano * 0.13;

  ctx.save();
  ctx.font = fuente(400, tamano, o.familia ?? tema.fuenteTitulo);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // Maqueta por letras (las medidas de prefijos conservan el kerning).
  const glifos = Array.from(texto);
  const xs: number[] = [];
  let acum = '';
  for (const g of glifos) {
    xs.push(ctx.measureText(acum).width);
    acum += g;
  }
  const med = ctx.measureText(texto);
  xs.push(med.width);
  const asc = med.actualBoundingBoxAscent || tamano * 0.72;
  const desc = med.actualBoundingBoxDescent || 0;
  const base = (asc - desc) / 2;
  const x0 = alin === 'center' ? -med.width / 2 : alin === 'right' || alin === 'end' ? -med.width : 0;
  const az = pulso(hashTexto(texto) + (o.semilla ?? 0) * 7919);
  const rots = glifos.map(() => signo(az) * 0.045 * temblor);
  const dys = glifos.map(() => signo(az) * tamano * 0.028 * temblor);

  const capa = (dx: number, dy: number, pintar: (g: string, gx: number) => void): void => {
    for (let i = 0; i < glifos.length; i++) {
      const w = (xs[i + 1] ?? 0) - (xs[i] ?? 0);
      ctx.save();
      ctx.translate(x + dx, y + dy);
      if (giro) ctx.rotate(giro);
      ctx.translate(x0 + (xs[i] ?? 0) + w / 2, base + (dys[i] ?? 0));
      ctx.rotate(rots[i] ?? 0);
      pintar(glifos[i] ?? '', -w / 2);
      ctx.restore();
    }
  };

  if (o.lapiz) {
    const lapiz = colorLapiz(tema);
    const w1 = acotar(tamano * 0.024, 0.8, 2.2);
    const a0 = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = o.color ?? lapiz;
    ctx.lineWidth = w1;
    capa(0, 0, (g, gx) => ctx.strokeText(g, gx, 0));
    ctx.globalAlpha = a0 * 0.75;
    ctx.lineWidth = w1 * 0.65;
    capa(tamano * 0.03, -tamano * 0.02, (g, gx) => {
      ctx.rotate(0.02);
      ctx.strokeText(g, gx, 0);
    });
    ctx.restore();
    return;
  }

  const odx = Math.max(1.2, tamano * 0.06);
  const ody = Math.max(1, tamano * 0.05);
  const silueta = (g: string, gx: number): void => {
    if (contorno) ctx.strokeText(g, gx, 0);
    ctx.fillText(g, gx, 0);
  };
  if (o.trama) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const t = tramaPuntos(ctx, o.trama, acotar(tamano * 0.075, 3, 7), 0.62);
    ctx.fillStyle = t;
    ctx.strokeStyle = t;
    ctx.lineWidth = cw;
    capa(odx * 2, ody * 2, silueta);
    ctx.restore();
  }
  if (registro) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = registro;
    ctx.strokeStyle = registro;
    ctx.lineWidth = cw;
    capa(odx, ody, silueta);
    ctx.restore();
  }
  if (contorno) {
    ctx.strokeStyle = contorno;
    ctx.lineWidth = cw;
    capa(0, 0, (g, gx) => ctx.strokeText(g, gx, 0));
  }
  ctx.fillStyle = color;
  capa(0, 0, (g, gx) => ctx.fillText(g, gx, 0));
  ctx.restore();
}

// ───────────────────────── Líneas cinéticas ─────────────────────────

/** Líneas cinéticas radiales entre dos radios, de grosor y largo irregulares. */
export function lineasCineticas(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  cx: number,
  cy: number,
  radioInterior: number,
  radioExterior: number,
  cantidad: number,
  semilla = 3,
  opciones?: { color?: string; grosor?: number },
): void {
  const n = Math.max(0, Math.floor(cantidad));
  const ri = Math.max(0, radioInterior);
  const re = radioExterior;
  if (!n || !(re > ri)) return;
  const az = pulso(semilla * 13 + 5);
  const paso = TAU / n;
  const a0 = az() * paso;
  const base = opciones?.grosor ?? acotar(re * 0.014, 0.9, 6);
  const p = new Path2D();
  for (let i = 0; i < n; i++) {
    const a = a0 + i * paso + signo(az) * paso * 0.38;
    const r1 = ri + (re - ri) * az() * 0.22;
    const r2 = re - (re - ri) * az() * 0.3;
    const w = base * entre(az, 0.45, 1.25);
    const c = Math.cos(a);
    const s = Math.sin(a);
    // punta fina hacia dentro, base ancha hacia fuera
    p.moveTo(cx + c * r1, cy + s * r1);
    p.lineTo(cx + c * r2 - s * w, cy + s * r2 + c * w);
    p.lineTo(cx + c * r2 + s * w, cy + s * r2 - c * w);
    p.closePath();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = opciones?.color ?? tema.tinta;
  ctx.fill(p);
  ctx.restore();
}

// ───────────────────────── Pinceladas y marcas ─────────────────────────

interface TrazoMarca {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  /** Ancho relativo al empezar, a mitad y al terminar. */
  w0: number;
  wm: number;
  w1: number;
}

const CHEQUE: TrazoMarca[] = [
  { x0: -0.36, y0: 0.02, cx: -0.24, cy: 0.13, x1: -0.1, y1: 0.31, w0: 0.6, wm: 0.95, w1: 1 },
  { x0: -0.1, y0: 0.31, cx: 0.06, cy: -0.04, x1: 0.42, y1: -0.36, w0: 1, wm: 0.78, w1: 0.16 },
];
const EQUIS: TrazoMarca[] = [
  { x0: -0.33, y0: -0.34, cx: 0.0, cy: -0.03, x1: 0.34, y1: 0.36, w0: 0.6, wm: 1, w1: 0.28 },
  { x0: 0.34, y0: -0.33, cx: 0.03, cy: 0.02, x1: -0.33, y1: 0.35, w0: 0.7, wm: 1, w1: 0.24 },
];

function bezier2(a: number, c: number, b: number, t: number): number {
  const u = 1 - t;
  return u * u * a + 2 * u * t * c + t * t * b;
}

/** Trazos de pincel de una marca, dibujados hasta `progreso` (0–1) a lo largo de su longitud. */
function caminoMarca(trazos: TrazoMarca[], cx: number, cy: number, tam: number, progreso: number, az: FuenteAzar): Path2D {
  const W = Math.max(2, tam * 0.15);
  const ts = trazos.map((t) => ({
    ...t,
    cx: t.cx + signo(az) * 0.03,
    cy: t.cy + signo(az) * 0.03,
  }));
  const largos = ts.map((t) => {
    let l = 0;
    let px = t.x0;
    let py = t.y0;
    for (let i = 1; i <= 12; i++) {
      const s = i / 12;
      const x = bezier2(t.x0, t.cx, t.x1, s);
      const y = bezier2(t.y0, t.cy, t.y1, s);
      l += Math.hypot(x - px, y - py);
      px = x;
      py = y;
    }
    return l;
  });
  const total = largos.reduce((a, b) => a + b, 0) || 1;
  let hecho = progreso * total;
  const p = new Path2D();
  ts.forEach((t, i) => {
    const L = largos[i] ?? 1;
    const f = acotar(hecho / L, 0, 1);
    hecho -= L;
    if (f <= 0) return;
    const n = Math.max(3, Math.ceil(22 * f));
    const xs: number[] = [];
    const ys: number[] = [];
    const ws: number[] = [];
    for (let j = 0; j < n; j++) {
      const s = (f * j) / (n - 1);
      xs.push(cx + bezier2(t.x0, t.cx, t.x1, s) * tam);
      ys.push(cy + bezier2(t.y0, t.cy, t.y1, s) * tam);
      ws.push(W * bezier2(t.w0, t.wm, t.w1, s));
    }
    cinta(p, xs, ys, ws);
  });
  return p;
}

function marca(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  trazos: TrazoMarca[],
  cx: number,
  cy: number,
  tamano: number,
  progreso: number | undefined,
  plancha: string | null,
  tinta: string,
  semilla: number,
): void {
  const pr = acotar(progreso ?? 1, 0, 1);
  if (pr <= 0.001 || !(tamano > 0)) return;
  const camino = caminoMarca(trazos, cx, cy, tamano, pr, pulso(semilla));
  ctx.save();
  if (plancha) {
    ctx.save();
    ctx.translate(Math.max(1, tamano * 0.045), Math.max(1, tamano * 0.04));
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = plancha;
    ctx.fill(camino);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = tinta;
  ctx.fill(camino);
  ctx.restore();
}

/** Opciones comunes de las marcas: `color` es la plancha fuera de registro (null la quita). */
export interface OpcionesMarca {
  color?: string | null;
  tinta?: string;
  semilla?: number;
}

/** Marcas a pincel. `progreso` 0–1 dibuja el trazo parcialmente (para animarlo). */
export function marcaAcierto(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  cx: number,
  cy: number,
  tamano: number,
  progreso?: number,
  opciones?: OpcionesMarca,
): void {
  const o = opciones ?? {};
  marca(ctx, tema, CHEQUE, cx, cy, tamano, progreso, o.color === undefined ? tema.acierto : o.color, o.tinta ?? tema.tinta, o.semilla ?? 41);
}
export function marcaFallo(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  cx: number,
  cy: number,
  tamano: number,
  progreso?: number,
  opciones?: OpcionesMarca,
): void {
  const o = opciones ?? {};
  marca(ctx, tema, EQUIS, cx, cy, tamano, progreso, o.color === undefined ? tema.error : o.color, o.tinta ?? tema.tinta, o.semilla ?? 43);
}

/**
 * Pincelada suelta de (x1, y1) a (x2, y2): entra fina, engorda y se levanta; combada apenas.
 * Para subrayados, flechas o uniones. `progreso` 0–1 la dibuja a medias.
 */
export function pincelada(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  opciones?: { grosor?: number; color?: string; semilla?: number; progreso?: number; lapiz?: boolean },
): void {
  const o = opciones ?? {};
  const L = Math.hypot(x2 - x1, y2 - y1);
  const pr = acotar(o.progreso ?? 1, 0, 1);
  if (L < 0.5 || pr <= 0.001) return;
  const g = o.grosor ?? 4;
  const az = pulso(o.semilla ?? 11);
  const ux = (x2 - x1) / L;
  const uy = (y2 - y1) / L;
  const comba = signo(az) * Math.min(2.2, 0.3 + L * 0.01);
  const f = az() * TAU;
  const k = entre(az, 0.8, 1.8);
  const n = acotar(Math.ceil((L * pr) / 6), 3, 96);
  const xs: number[] = [];
  const ys: number[] = [];
  const ws: number[] = [];
  for (let j = 0; j < n; j++) {
    const t = (pr * j) / (n - 1);
    const off = comba * Math.sin(Math.PI * t);
    xs.push(x1 + ux * L * t - uy * off);
    ys.push(y1 + uy * L * t + ux * off);
    const entra = 0.5 + 0.5 * suave(0, Math.min(0.25, 12 / L), t);
    const sale = 1 - 0.55 * suave(Math.max(0.6, 1 - 14 / L), 1, t);
    ws.push(g * entra * sale * (1 + 0.1 * Math.sin(TAU * k * t + f)));
  }
  ctx.save();
  if (o.lapiz) {
    const p = new Path2D();
    curvaSuave(p, xs.map((x, i): Punto => [x, ys[i] ?? 0]), false);
    const q = new Path2D();
    curvaSuave(q, xs.map((x, i): Punto => [x + uy * 0.9 + ux * 1.5, (ys[i] ?? 0) - ux * 0.9 + uy * 1.5]), false);
    trazarLapiz(ctx, o.color ?? colorLapiz(tema), [
      { p, ancho: anchoLapiz(g), alfa: 1 },
      { p: q, ancho: anchoLapiz(g) * 0.65, alfa: 0.75 },
    ]);
  } else {
    const p = new Path2D();
    cinta(p, xs, ys, ws);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = o.color ?? tema.tinta;
    ctx.fill(p);
  }
  ctx.restore();
}

// ───────────────────────── Figuras ─────────────────────────

/** Garabatos de objeto para piezas de juego. */
export const FIGURAS = ['estrella', 'luna', 'cometa', 'taza', 'sobre', 'vela', 'paraguas', 'nota'] as const;
export type Figura = (typeof FIGURAS)[number];

/** Figura en coordenadas unitarias (cuadrado de -50 a 50), lista para escalar. */
interface Dibujo {
  /** Zona que se tapa con papel (para que la figura se lea sobre cualquier fondo). */
  papel: Path2D;
  /** Zona de color (plana, fuera de registro). */
  mancha: Path2D;
  /** Línea principal. */
  lineas: Path2D;
  /** Líneas finas (varillas, vapor, cola…). */
  finas: Path2D;
  /** Detalle que solo se dibuja a partir de 72 px. */
  detalle: Path2D;
  /** Manchas de tinta maciza. */
  macizo: Path2D;
  /** Pequeño giro de mano, en radianes. */
  giro: number;
}

type Jit = (x: number, y: number) => Punto;

function nuevoDibujo(giro: number): Dibujo {
  return {
    papel: new Path2D(),
    mancha: new Path2D(),
    lineas: new Path2D(),
    finas: new Path2D(),
    detalle: new Path2D(),
    macizo: new Path2D(),
    giro,
  };
}

/** Arco de circunferencia de a0 a a1 por el lado que contiene el ángulo `pasa`. */
function arcoPasando(p: Path2D, cx: number, cy: number, R: number, a0: number, a1: number, pasa: number): void {
  const norm = (a: number): number => ((a % TAU) + TAU) % TAU;
  const barrido = norm(a1 - a0);
  const hasta = norm(pasa - a0);
  p.arc(cx, cy, R, a0, a1, !(hasta < barrido));
}

const CONSTRUCTORES: Record<Figura, (d: Dibujo, J: Jit, az: FuenteAzar) => void> = {
  estrella(d, J) {
    const pts: Punto[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 - 0.12 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? 47 : 20.5;
      pts.push(J(Math.cos(a) * rad + 2, Math.sin(a) * rad + 3));
    }
    poligono(d.papel, pts);
    poligono(d.mancha, pts);
    poligono(d.lineas, pts);
  },

  luna(d, J, az) {
    const [c1x, c1y] = J(1, 0);
    const [c2x, c2y] = J(19, -14);
    const R1 = 41 + signo(az) * 0.6;
    const R2 = 34 + signo(az) * 0.6;
    const dx = c2x - c1x;
    const dy = c2y - c1y;
    const dd = Math.hypot(dx, dy);
    const a = (R1 * R1 - R2 * R2 + dd * dd) / (2 * dd);
    const h = Math.sqrt(Math.max(0, R1 * R1 - a * a));
    const px = c1x + (a * dx) / dd;
    const py = c1y + (a * dy) / dd;
    const i1: Punto = [px - (h * dy) / dd, py + (h * dx) / dd];
    const i2: Punto = [px + (h * dy) / dd, py - (h * dx) / dd];
    const gamma = Math.atan2(dy, dx);
    for (const p of [d.papel, d.mancha, d.lineas]) {
      p.moveTo(i1[0], i1[1]);
      arcoPasando(p, c1x, c1y, R1, Math.atan2(i1[1] - c1y, i1[0] - c1x), Math.atan2(i2[1] - c1y, i2[0] - c1x), gamma + Math.PI);
      arcoPasando(p, c2x, c2y, R2, Math.atan2(i2[1] - c2y, i2[0] - c2x), Math.atan2(i1[1] - c2y, i1[0] - c2x), gamma + Math.PI);
      p.closePath();
    }
  },

  cometa(d, J) {
    const ang = 0.24;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const R = (x: number, y: number): Punto => J(x * c - y * s + 5, x * s + y * c - 9);
    const T = R(0, -40);
    const Lf = R(-29, -10);
    const Rt = R(29, -10);
    const B = R(0, 34);
    const X = R(0, -10);
    poligono(d.papel, [T, Rt, B, Lf]);
    poligono(d.lineas, [T, Rt, B, Lf]);
    poligono(d.mancha, [T, X, Lf]);
    poligono(d.mancha, [X, Rt, B]);
    d.finas.moveTo(T[0], T[1]);
    d.finas.lineTo(B[0], B[1]);
    d.finas.moveTo(Lf[0], Lf[1]);
    d.finas.lineTo(Rt[0], Rt[1]);
    // cola con dos lazos
    const c1 = J(5, 38);
    const c2 = J(-21, 29);
    const fin = J(-37, 46);
    d.finas.moveTo(B[0], B[1]);
    d.finas.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], fin[0], fin[1]);
    const enCola = (t: number): { x: number; y: number; tx: number; ty: number } => {
      const u = 1 - t;
      const x = u * u * u * B[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * fin[0];
      const y = u * u * u * B[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * fin[1];
      const tx = 3 * u * u * (c1[0] - B[0]) + 6 * u * t * (c2[0] - c1[0]) + 3 * t * t * (fin[0] - c2[0]);
      const ty = 3 * u * u * (c1[1] - B[1]) + 6 * u * t * (c2[1] - c1[1]) + 3 * t * t * (fin[1] - c2[1]);
      const l = Math.hypot(tx, ty) || 1;
      return { x, y, tx: tx / l, ty: ty / l };
    };
    for (const t of [0.42, 0.8]) {
      const q = enCola(t);
      const nx = -q.ty;
      const ny = q.tx;
      for (const sg of [1, -1]) {
        poligono(d.macizo, [
          [q.x, q.y],
          [q.x + nx * 6 * sg + q.tx * 3.4, q.y + ny * 6 * sg + q.ty * 3.4],
          [q.x + nx * 6 * sg - q.tx * 3.4, q.y + ny * 6 * sg - q.ty * 3.4],
        ]);
      }
    }
  },

  taza(d, J) {
    const sx = -4;
    const sy = 4;
    const [ex, ey] = J(-3 + sx, -10 + sy);
    const rx = 25;
    const ry = 6.5;
    const izq = J(-28 + sx, -10 + sy);
    const der = J(22 + sx, -10 + sy);
    const bi = J(-24.5 + sx, 27 + sy);
    const ci = J(-24 + sx, 34 + sy);
    const fi = J(-17 + sx, 34 + sy);
    const fd = J(11 + sx, 34 + sy);
    const cd = J(18 + sx, 34 + sy);
    const bd = J(18.5 + sx, 27 + sy);
    // silueta unida: media elipse superior + cuerpo
    for (const p of [d.papel, d.mancha]) {
      p.moveTo(izq[0], izq[1]);
      p.ellipse(ex, ey, rx, ry, 0, Math.PI, TAU, false);
      p.lineTo(bd[0], bd[1]);
      p.quadraticCurveTo(cd[0], cd[1], fd[0], fd[1]);
      p.lineTo(fi[0], fi[1]);
      p.quadraticCurveTo(ci[0], ci[1], bi[0], bi[1]);
      p.closePath();
    }
    d.lineas.moveTo(izq[0], izq[1]);
    d.lineas.lineTo(bi[0], bi[1]);
    d.lineas.quadraticCurveTo(ci[0], ci[1], fi[0], fi[1]);
    d.lineas.lineTo(fd[0], fd[1]);
    d.lineas.quadraticCurveTo(cd[0], cd[1], bd[0], bd[1]);
    d.lineas.lineTo(der[0], der[1]);
    d.lineas.moveTo(ex + rx, ey);
    d.lineas.ellipse(ex, ey, rx, ry, 0, 0, TAU);
    // asa
    const a0 = J(21 + sx, -2 + sy);
    const a1 = J(40 + sx, -6 + sy);
    const a2 = J(42 + sx, 22 + sy);
    const a3 = J(19 + sx, 20 + sy);
    d.lineas.moveTo(a0[0], a0[1]);
    d.lineas.bezierCurveTo(a1[0], a1[1], a2[0], a2[1], a3[0], a3[1]);
    // café
    d.macizo.ellipse(ex, ey + 0.8, rx - 5.5, ry - 2.7, 0, 0, TAU);
    // vapor
    const v = (x: number, y0: number, alto: number, p: Path2D): void => {
      const [ax, ay] = J(x + sx, y0 + sy);
      const [b1x, b1y] = J(x - 7 + sx, y0 - alto * 0.35 + sy);
      const [b2x, b2y] = J(x + 7 + sx, y0 - alto * 0.65 + sy);
      const [cx2, cy2] = J(x + sx, y0 - alto + sy);
      p.moveTo(ax, ay);
      p.bezierCurveTo(b1x, b1y, b2x, b2y, cx2, cy2);
    };
    v(-11, -21, 19, d.finas);
    v(4, -22, 21, d.finas);
  },

  sobre(d, J) {
    const ang = -0.1;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const R = (x: number, y: number): Punto => J(x * c - y * s, x * s + y * c);
    const a = R(-42, -27);
    const b = R(42, -27);
    const cc = R(42, 27);
    const dd = R(-42, 27);
    const v = R(0, 5);
    poligono(d.papel, [a, b, cc, dd]);
    poligono(d.mancha, [a, b, cc, dd]);
    poligono(d.lineas, [a, b, cc, dd]);
    d.lineas.moveTo(a[0], a[1]);
    d.lineas.lineTo(v[0], v[1]);
    d.lineas.lineTo(b[0], b[1]);
    const i1 = R(-12, 1);
    const i2 = R(12, 1);
    d.finas.moveTo(dd[0], dd[1]);
    d.finas.lineTo(i1[0], i1[1]);
    d.finas.moveTo(cc[0], cc[1]);
    d.finas.lineTo(i2[0], i2[1]);
    d.macizo.moveTo(v[0] + 7.5, v[1]);
    d.macizo.arc(v[0], v[1], 7.5, 0, TAU);
  },

  vela(d, J) {
    const sy = 3;
    const [ex, ey] = J(0, -4 + sy);
    const rx = 11;
    const ry = 3.4;
    const bi = J(-11, 30 + sy);
    const bd = J(11, 30 + sy);
    // cuerpo
    for (const p of [d.papel, d.mancha]) {
      p.moveTo(ex - rx, ey);
      p.ellipse(ex, ey, rx, ry, 0, Math.PI, TAU, false);
      p.lineTo(bd[0], bd[1]);
      p.lineTo(bi[0], bi[1]);
      p.closePath();
    }
    d.lineas.moveTo(ex - rx, ey);
    d.lineas.lineTo(bi[0], bi[1]);
    d.lineas.moveTo(ex + rx, ey);
    d.lineas.lineTo(bd[0], bd[1]);
    d.lineas.moveTo(ex + rx, ey);
    d.lineas.ellipse(ex, ey, rx, ry, 0, 0, TAU);
    // mecha
    const m0 = J(0, -6 + sy);
    const m1 = J(0.6, -13 + sy);
    d.finas.moveTo(m0[0], m0[1]);
    d.finas.lineTo(m1[0], m1[1]);
    // llama
    const llama = (p: Path2D, k: number, oy: number): void => {
      const P = (x: number, y: number): Punto => J(x * k, oy + y * k);
      const t = P(0, -23);
      const r1 = P(4, -14);
      const r2 = P(11, -6);
      const r3 = P(8, 1);
      const r4 = P(5.5, 7);
      const l4 = P(-5.5, 7);
      const l3 = P(-8, 1);
      const l2 = P(-11, -6);
      const l1 = P(-4, -14);
      p.moveTo(t[0], t[1]);
      p.bezierCurveTo(r1[0], r1[1], r2[0], r2[1], r3[0], r3[1]);
      p.bezierCurveTo(r4[0], r4[1], l4[0], l4[1], l3[0], l3[1]);
      p.bezierCurveTo(l2[0], l2[1], l1[0], l1[1], t[0], t[1]);
      p.closePath();
    };
    llama(d.papel, 1, -23 + sy);
    llama(d.lineas, 1, -23 + sy);
    llama(d.detalle, 0.42, -19 + sy);
    // platillo
    const p1 = J(-27, 29 + sy);
    const p2 = J(0, 25.5 + sy);
    const p3 = J(27, 29 + sy);
    const p4 = J(23, 36 + sy);
    const p5 = J(0, 39.5 + sy);
    const p6 = J(-23, 36 + sy);
    d.macizo.moveTo(p1[0], p1[1]);
    d.macizo.quadraticCurveTo(p2[0], p2[1], p3[0], p3[1]);
    d.macizo.lineTo(p4[0], p4[1]);
    d.macizo.quadraticCurveTo(p5[0], p5[1], p6[0], p6[1]);
    d.macizo.closePath();
  },

  paraguas(d, J) {
    const sy = 2.5;
    const [ex, ey] = J(0, 0 + sy);
    const rx = 46;
    const ry = 42;
    const fest: Punto[] = [J(34.5, -7 + sy), J(23, 0 + sy), J(11.5, -7 + sy), J(0, 0 + sy), J(-11.5, -7 + sy), J(-23, 0 + sy), J(-34.5, -7 + sy)];
    for (const p of [d.papel, d.mancha, d.lineas]) {
      p.moveTo(ex - rx, ey);
      p.ellipse(ex, ey, rx, ry, 0, Math.PI, TAU, false);
      for (let i = 0; i < 6; i += 2) {
        const c = fest[i] as Punto;
        const e = fest[i + 1] as Punto;
        p.quadraticCurveTo(c[0], c[1], e[0], e[1]);
      }
      const c = fest[6] as Punto;
      p.quadraticCurveTo(c[0], c[1], ex - rx, ey);
      p.closePath();
    }
    const tope: Punto = [ex, ey - ry];
    const v1 = fest[5] as Punto;
    const v2 = fest[1] as Punto;
    const v0 = fest[3] as Punto;
    const q1 = J(-19, -20 + sy);
    const q2 = J(19, -20 + sy);
    d.finas.moveTo(tope[0], tope[1]);
    d.finas.quadraticCurveTo(q1[0], q1[1], v1[0], v1[1]);
    d.finas.moveTo(tope[0], tope[1]);
    d.finas.quadraticCurveTo(q2[0], q2[1], v2[0], v2[1]);
    d.finas.moveTo(tope[0], tope[1]);
    d.finas.lineTo(v0[0], v0[1]);
    const punta = J(0, -48 + sy);
    d.lineas.moveTo(tope[0], tope[1]);
    d.lineas.lineTo(punta[0], punta[1]);
    const b1 = J(0, 34 + sy);
    const b2 = J(0, 43 + sy);
    const b3 = J(-8, 43 + sy);
    const b4 = J(-15, 43 + sy);
    const b5 = J(-15, 36 + sy);
    d.lineas.moveTo(v0[0], v0[1]);
    d.lineas.lineTo(b1[0], b1[1]);
    d.lineas.quadraticCurveTo(b2[0], b2[1], b3[0], b3[1]);
    d.lineas.quadraticCurveTo(b4[0], b4[1], b5[0], b5[1]);
  },

  nota(d, J) {
    const sx = -1;
    const sy = 1;
    const cabeza = (x: number, y: number): Punto => J(x + sx, y + sy);
    const h1 = cabeza(-19, 29);
    const h2 = cabeza(21, 21);
    const s1a = J(-9 + sx, 26 + sy);
    const s1b = J(-9 + sx, -29 + sy);
    const s2a = J(31 + sx, 18 + sy);
    const s2b = J(31 + sx, -37 + sy);
    const viga: Punto[] = [
      [s1b[0] - 1.6, s1b[1] - 1.2],
      [s2b[0] + 1.6, s2b[1] - 1.6],
      [s2b[0] + 1.6, s2b[1] + 9],
      [s1b[0] - 1.6, s1b[1] + 9.4],
    ];
    for (const p of [d.macizo, d.mancha]) {
      p.moveTo(h1[0] + 11.5, h1[1]);
      p.ellipse(h1[0], h1[1], 11.5, 8.2, -0.42, 0, TAU);
      p.moveTo(h2[0] + 11.5, h2[1]);
      p.ellipse(h2[0], h2[1], 11.5, 8.2, -0.42, 0, TAU);
      poligono(p, viga);
    }
    d.lineas.moveTo(s1a[0], s1a[1]);
    d.lineas.lineTo(s1b[0], s1b[1]);
    d.lineas.moveTo(s2a[0], s2a[1]);
    d.lineas.lineTo(s2b[0], s2b[1]);
    // la mancha incluye las plicas como bandas
    for (const [a, b] of [[s1a, s1b], [s2a, s2b]] as [Punto, Punto][]) {
      poligono(d.mancha, [[b[0] - 2.6, b[1]], [b[0] + 2.6, b[1]], [a[0] + 2.6, a[1]], [a[0] - 2.6, a[1]]]);
    }
  },
};

const dibujos = new Map<string, Dibujo>();

function dibujoDe(cual: Figura, semilla: number): Dibujo {
  const clave = `${cual}|${semilla}`;
  const hit = dibujos.get(clave);
  if (hit) return hit;
  const az = pulso(semilla * 7 + FIGURAS.indexOf(cual) * 131 + 17);
  const amp = 0.8;
  const J: Jit = (x, y) => [x + signo(az) * amp, y + signo(az) * amp];
  const d = nuevoDibujo(signo(az) * 0.04);
  CONSTRUCTORES[cual](d, J, az);
  if (dibujos.size > 256) dibujos.clear();
  dibujos.set(clave, d);
  return d;
}

/**
 * Dibuja la figura inscrita en un cuadrado de lado `lado` centrado en (cx, cy): línea de tinta y,
 * si se da `color`, mancha de color plana fuera de registro por debajo. Debajo va papel (opción
 * `papel`, por defecto sí) para que se lea sobre tramas y colores. `lapiz` la deja en boceto.
 */
export function figura(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  cual: Figura,
  cx: number,
  cy: number,
  lado: number,
  opciones?: {
    color?: string | CanvasPattern | null;
    semilla?: number;
    grosor?: number;
    lapiz?: boolean;
    trazo?: string;
    papel?: boolean;
    registro?: { dx: number; dy: number } | null;
  },
): void {
  if (!(lado > 0)) return;
  const o = opciones ?? {};
  const d = dibujoDe(cual, o.semilla ?? 1);
  const s = lado / 100;
  const c = Math.cos(d.giro) * s;
  const sn = Math.sin(d.giro) * s;
  const M = { a: c, b: sn, c: -sn, d: c, e: cx, f: cy };
  const llevar = (p: Path2D): Path2D => {
    const q = new Path2D();
    q.addPath(p, M);
    return q;
  };
  const G = o.grosor ?? acotar(1.3 + lado * 0.022, 1.6, 5.5);
  const detalle = lado >= 72;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (o.lapiz) {
    const w1 = anchoLapiz(G * 1.1);
    const k = Math.cos(d.giro + 0.02) * s;
    const kn = Math.sin(d.giro + 0.02) * s;
    const M2 = { a: k, b: kn, c: -kn, d: k, e: cx + Math.max(0.9, lado * 0.016), f: cy - Math.max(0.7, lado * 0.012) };
    const todo = (m: typeof M): Path2D => {
      const q = new Path2D();
      q.addPath(d.lineas, m);
      q.addPath(d.finas, m);
      q.addPath(d.macizo, m);
      if (detalle) q.addPath(d.detalle, m);
      return q;
    };
    trazarLapiz(ctx, o.trazo ?? colorLapiz(tema), [
      { p: todo(M), ancho: w1, alfa: 1 },
      { p: todo(M2), ancho: w1 * 0.65, alfa: 0.7 },
    ]);
    ctx.restore();
    return;
  }
  const tinta = o.trazo ?? tema.tinta;
  if (o.papel !== false) rellenarPapel(ctx, tema.superficie, llevar(d.papel));
  if (o.color) {
    const k = acotar(lado / 40, 1, 3);
    const reg = o.registro === null ? { dx: 0, dy: 0 } : (o.registro ?? { dx: -0.7 * k, dy: k });
    ctx.save();
    ctx.translate(reg.dx, reg.dy);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = o.color;
    ctx.fill(llevar(d.mancha));
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = tinta;
  ctx.fill(llevar(d.macizo));
  ctx.strokeStyle = tinta;
  ctx.lineWidth = G;
  ctx.stroke(llevar(d.lineas));
  ctx.lineWidth = G * 0.62;
  ctx.stroke(llevar(d.finas));
  if (detalle) ctx.stroke(llevar(d.detalle));
  ctx.restore();
}
