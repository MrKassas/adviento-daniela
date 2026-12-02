/**
 * «La tira desordenada»: puzle deslizante 3 × 3 de la página dominical.
 *
 * Ocho viñetas numeradas y un hueco. Una viñeta en su sitio se ve impresa a color; fuera de
 * sitio, solo entintada. Debajo queda el boceto a lápiz azul de la página, y al lado una
 * miniatura a lápiz del orden correcto. La lógica pura (tablero, movimientos, barajado y
 * solucionador) va exportada aparte para probarla sin lienzo.
 */
import type { ContextoReto, FuenteAzar, ResultadoReto, RetoMontado, TemaLienzo } from '../../tipos';
import type { PunteroLienzo, Rect, Superficie } from '../lienzo';
import {
  acotar,
  bucle,
  escucharPuntero,
  escucharTeclado,
  esperarFuentes,
  fuente,
  movimientoReducido,
  prepararSuperficie,
  salidaExpo,
} from '../lienzo';
import type { Figura } from '../tinta';
import {
  cartela,
  colorLapiz,
  estallido,
  figura,
  pincelada,
  pintarPapel,
  rotulo,
  sobreimprimir,
  tramaPuntos,
  vineta,
} from '../tinta';

/** Lo que la página muestra en la antesala del reto. */
export const FICHA: { nombre: string; segundos: number; regla: string } = {
  nombre: 'La tira desordenada',
  segundos: 40,
  regla: 'Desliza las viñetas hasta que la tira quede en orden, del 1 al 8.',
};

// ───────────────────────── Lógica pura ─────────────────────────

/** Tablero leído por filas: `tablero[celda]` es el número de la viñeta (1–8) o 0 para el hueco. */
export type Tablero = readonly number[];
/** Hacia dónde se mueve la viñeta que entra en el hueco. */
export type Direccion = 'arriba' | 'abajo' | 'izquierda' | 'derecha';

export const LADO = 3;
const CELDAS = LADO * LADO;
export const RESUELTO: Tablero = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 0]);
/** La solución óptima de un tablero recién barajado tiene entre PASOS_MIN y PASOS_MAX movimientos. */
export const PASOS_MIN = 7;
export const PASOS_MAX = 10;

export const fila = (celda: number): number => Math.floor(celda / LADO);
export const columna = (celda: number): number => celda % LADO;

/** Celdas contiguas a cada celda. */
const CONTIGUAS: readonly (readonly number[])[] = Array.from({ length: CELDAS }, (_, c) => {
  const r: number[] = [];
  if (fila(c) > 0) r.push(c - LADO);
  if (fila(c) < LADO - 1) r.push(c + LADO);
  if (columna(c) > 0) r.push(c - 1);
  if (columna(c) < LADO - 1) r.push(c + 1);
  return r;
});

export function contiguas(celda: number): readonly number[] {
  return CONTIGUAS[celda] ?? [];
}

/** ¿Es una permutación de 0…8? */
export function esTableroValido(t: unknown): t is Tablero {
  if (!Array.isArray(t) || t.length !== CELDAS) return false;
  const visto = new Array<boolean>(CELDAS).fill(false);
  for (const v of t) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= CELDAS || visto[v]) return false;
    visto[v] = true;
  }
  return true;
}

export function hueco(t: Tablero): number {
  return t.indexOf(0);
}

export function estaResuelto(t: Tablero): boolean {
  return t.length === CELDAS && t.every((v, i) => v === RESUELTO[i]);
}

/** ¿La viñeta de `celda` está en su sitio? (el hueco nunca lo está) */
export function enSuSitio(t: Tablero, celda: number): boolean {
  const v = t[celda];
  return v !== undefined && v !== 0 && v === celda + 1;
}

/** Celdas cuya viñeta puede entrar en el hueco con un solo movimiento. */
export function movimientosValidos(t: Tablero): number[] {
  const h = hueco(t);
  return h < 0 ? [] : [...contiguas(h)];
}

/** Mueve al hueco la viñeta de `celda` si es contigua; si no, devuelve el mismo tablero. */
export function mover(t: Tablero, celda: number): Tablero {
  const h = hueco(t);
  if (h < 0 || !contiguas(h).includes(celda)) return t;
  const r = t.slice();
  r[h] = t[celda] ?? 0;
  r[celda] = 0;
  return r;
}

/** ¿Está `celda` en la misma fila o columna que el hueco (sin ser el hueco)? */
export function enHilera(t: Tablero, celda: number): boolean {
  const h = hueco(t);
  if (h < 0 || !Number.isInteger(celda) || celda < 0 || celda >= CELDAS || celda === h) return false;
  return fila(celda) === fila(h) || columna(celda) === columna(h);
}

/** Paso de celda que va del hueco hacia `celda` (±1 en fila, ±LADO en columna). */
function pasoHacia(h: number, celda: number): number {
  if (fila(celda) === fila(h)) return celda > h ? 1 : -1;
  return celda > h ? LADO : -LADO;
}

/** Desliza de una vez toda la hilera entre `celda` y el hueco; el hueco acaba en `celda`. */
export function deslizar(t: Tablero, celda: number): Tablero {
  if (!enHilera(t, celda)) return t;
  const h = hueco(t);
  const paso = pasoHacia(h, celda);
  const r = t.slice();
  for (let c = h; c !== celda; c += paso) r[c] = t[c + paso] ?? 0;
  r[celda] = 0;
  return r;
}

/** Celdas que habría que mover una a una para lograr lo mismo que `deslizar(t, celda)`. */
export function pasosDeslizar(t: Tablero, celda: number): number[] {
  if (!enHilera(t, celda)) return [];
  const h = hueco(t);
  const paso = pasoHacia(h, celda);
  const r: number[] = [];
  for (let c = h + paso; ; c += paso) {
    r.push(c);
    if (c === celda) break;
  }
  return r;
}

/** Celda cuya viñeta entra en el hueco al pulsar la flecha `dir` (la viñeta va hacia `dir`); -1 si no hay. */
export function celdaPorFlecha(t: Tablero, dir: Direccion): number {
  const h = hueco(t);
  if (h < 0) return -1;
  if (dir === 'arriba') return fila(h) < LADO - 1 ? h + LADO : -1;
  if (dir === 'abajo') return fila(h) > 0 ? h - LADO : -1;
  if (dir === 'izquierda') return columna(h) < LADO - 1 ? h + 1 : -1;
  return columna(h) > 0 ? h - 1 : -1;
}

/** ¿Tiene solución? Con ancho impar, sí cuando el número de inversiones es par. */
export function esResoluble(t: Tablero): boolean {
  if (!esTableroValido(t)) return false;
  const v = t.filter((x) => x !== 0);
  let inversiones = 0;
  for (let i = 0; i < v.length; i++) {
    for (let j = i + 1; j < v.length; j++) if ((v[i] ?? 0) > (v[j] ?? 0)) inversiones++;
  }
  return inversiones % 2 === 0;
}

const POTENCIAS: readonly number[] = Array.from({ length: CELDAS }, (_, i) => 9 ** i);

/** Tablero → entero en base 9 (cabe en 31 bits). */
function clave(t: Tablero): number {
  let k = 0;
  for (let i = 0; i < CELDAS; i++) k += (t[i] ?? 0) * (POTENCIAS[i] ?? 0);
  return k;
}

function desdeClave(k: number, destino: number[]): void {
  let resto = k;
  for (let i = 0; i < CELDAS; i++) {
    const d = resto % 9;
    destino[i] = d;
    resto = (resto - d) / 9;
  }
}

const CLAVE_RESUELTO = clave(RESUELTO);

/**
 * Solución óptima por búsqueda en anchura: las celdas que hay que mover, una a una, para
 * ordenar el tablero. [] si ya está resuelto; null si no tiene solución o pide más de `tope`.
 */
export function resolver(t: Tablero, tope = 31): number[] | null {
  if (!esResoluble(t)) return null;
  const inicio = clave(t);
  if (inicio === CLAVE_RESUELTO) return [];
  const padre = new Map<number, number>([[inicio, -1]]);
  const via = new Map<number, number>();
  const b: number[] = new Array<number>(CELDAS).fill(0);
  let frontera: number[] = [inicio];
  for (let d = 0; d < tope && frontera.length > 0; d++) {
    const siguiente: number[] = [];
    for (const k of frontera) {
      desdeClave(k, b);
      const h = b.indexOf(0);
      for (const c of contiguas(h)) {
        // la viñeta de c pasa a h: el 0 no suma en la clave
        const nk = k + (b[c] ?? 0) * ((POTENCIAS[h] ?? 0) - (POTENCIAS[c] ?? 0));
        if (padre.has(nk)) continue;
        padre.set(nk, k);
        via.set(nk, c);
        if (nk === CLAVE_RESUELTO) {
          const camino: number[] = [];
          for (let x = nk; x !== inicio; x = padre.get(x) ?? inicio) camino.push(via.get(x) ?? -1);
          return camino.reverse();
        }
        siguiente.push(nk);
      }
    }
    frontera = siguiente;
  }
  return null;
}

/** Índice entero en [0, n) a partir del azar (tolera valores fuera de rango). */
function indice(azar: FuenteAzar, n: number): number {
  const r = azar();
  return acotar(Math.floor((Number.isFinite(r) ? r : 0) * n), 0, Math.max(0, n - 1));
}

/** Paseo al azar desde el tablero resuelto, sin deshacer nunca el movimiento anterior. */
function paseo(azar: FuenteAzar, pasos: number): Tablero {
  const t = RESUELTO.slice();
  let previo = -1;
  for (let i = 0; i < pasos; i++) {
    const h = t.indexOf(0);
    const opciones = contiguas(h).filter((c) => c !== previo);
    const c = opciones[indice(azar, opciones.length)] ?? -1;
    if (c < 0) break;
    t[h] = t[c] ?? 0;
    t[c] = 0;
    previo = h;
  }
  return t;
}

/** Generador con semilla para el caso (improbable) de que el azar dado no sirva. */
function azarDeRespaldo(semilla: number): FuenteAzar {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Último recurso, verificado: solución óptima de 8 movimientos. */
export const TABLERO_RESPALDO: Tablero = Object.freeze([1, 2, 3, 5, 6, 8, 0, 4, 7]);

/**
 * Barajado justo y corto: paseos de 7 a 10 movimientos válidos desde el tablero resuelto hasta
 * dar con uno cuya solución óptima tenga entre PASOS_MIN y PASOS_MAX movimientos.
 */
export function barajar(azar: FuenteAzar): Tablero {
  const probar = (az: FuenteAzar, intentos: number): Tablero | null => {
    for (let i = 0; i < intentos; i++) {
      const t = paseo(az, PASOS_MIN + indice(az, PASOS_MAX - PASOS_MIN + 1));
      const n = resolver(t, PASOS_MAX)?.length ?? -1;
      if (n >= PASOS_MIN) return t;
    }
    return null;
  };
  return probar(azar, 60) ?? probar(azarDeRespaldo(0x5eed), 60) ?? TABLERO_RESPALDO;
}

// ───────────────────────── Composición ─────────────────────────

export interface Composicion {
  vertical: boolean;
  /** Cuadrado del tablero. */
  tablero: Rect;
  /** Lado de una viñeta, calle entre viñetas y paso (viñeta + calle). */
  celda: number;
  calle: number;
  paso: number;
  /** Franja sobrante para la miniatura (arriba en vertical, a la izquierda en horizontal). */
  banda: Rect;
}

/** Reparto del lienzo (en px CSS): el mayor tablero cuadrado y, en lo que sobra, la miniatura. */
export function componer(ancho: number, alto: number): Composicion {
  const w = Math.max(1, ancho);
  const h = Math.max(1, alto);
  const vertical = h >= w;
  const corto = Math.min(w, h);
  const largo = Math.max(w, h);
  const m = acotar(Math.round(corto * 0.03), 7, 14);
  const bandaMin = acotar(corto * 0.26, 64, 132);
  const bandaMax = acotar(corto * 0.44, 90, 190);
  const lado = Math.max(60, Math.min(corto - 2 * m, largo - 3 * m - bandaMin));
  const banda = acotar(largo - 3 * m - lado, 0, bandaMax);
  const inicio = Math.max(m, (largo - (banda + m + lado)) / 2);
  const tablero: Rect = vertical
    ? { x: (w - lado) / 2, y: inicio + banda + m, w: lado, h: lado }
    : { x: inicio + banda + m, y: (h - lado) / 2, w: lado, h: lado };
  const bandaR: Rect = vertical
    ? { x: tablero.x, y: inicio, w: lado, h: banda }
    : { x: inicio, y: tablero.y, w: banda, h: lado };
  const calle = acotar(lado * 0.036, 8, 15);
  const celda = (lado - 2 * calle) / LADO;
  return { vertical, tablero, celda, calle, paso: celda + calle, banda: bandaR };
}

// ───────────────────────── Lápiz legible ─────────────────────────

/** [r, g, b] de un color CSS, leído con la caja de tinta (sobreimprimir sobre blanco no lo cambia). */
function rgbDeColor(color: string): [number, number, number] {
  const m = sobreimprimir(color, '#ffffff').match(/[\d.]+/g) ?? [];
  return [Number(m[0] ?? 0), Number(m[1] ?? 0), Number(m[2] ?? 0)];
}

function luminancia(c: readonly number[]): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c[0] ?? 0) + 0.7152 * lin(c[1] ?? 0) + 0.0722 * lin(c[2] ?? 0);
}

const razon = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Contraste WCAG entre dos colores CSS (1–21). */
export function contraste(a: string, b: string): number {
  return razon(luminancia(rgbDeColor(a)), luminancia(rgbDeColor(b)));
}

/**
 * Lápiz azul apretado: el azul de boceto del tema sobreimpreso sobre sí mismo y mezclado con la
 * tinta solo lo justo para llegar a `minimo` de contraste con el papel (fondo y superficie).
 */
export function lapizLegible(tema: TemaLienzo, minimo: number): string {
  const azul = colorLapiz(tema);
  const base = rgbDeColor(sobreimprimir(azul, azul));
  const tinta = rgbDeColor(tema.tinta);
  const papeles = [tema.fondo, tema.superficie].map((p) => luminancia(rgbDeColor(p)));
  for (let i = 0; i <= 100; i++) {
    const k = i / 100;
    const c = base.map((v, j) => Math.round(v + ((tinta[j] ?? 0) - v) * k));
    const l = luminancia(c);
    if (papeles.every((p) => razon(l, p) >= minimo)) return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }
  return tema.tinta;
}

/** Contraste mínimo de las anotaciones a lápiz (rótulo, flecha y numerales de la miniatura). */
export const CONTRASTE_GUIA = 4.5;
/** Contraste mínimo del numeral fantasma de cada casilla del boceto. */
export const CONTRASTE_FANTASMA = 3;
/** Altura mínima, en px, de las letras del rótulo de la miniatura. */
export const ALTO_ROTULO_MIN = 13;

// ───────────────────────── Aspecto de las viñetas ─────────────────────────

const FIGURA_DE: readonly Figura[] = ['estrella', 'sobre', 'vela', 'taza', 'luna', 'cometa', 'paraguas', 'nota'];

interface Aspecto {
  relleno: string;
  trama: string | CanvasPattern | null;
  figura: string;
}

/** Color de cada viñeta impresa (índice = número − 1). Las tramas van cacheadas en tinta.ts. */
function aspectos(ctx: CanvasRenderingContext2D, tema: TemaLienzo): Aspecto[] {
  const cian = tema.paleta[0] ?? '#1ba3dc';
  const amarillo = tema.paleta[1] ?? '#f5d223';
  const rojo = tema.paleta[2] ?? tema.acento;
  return [
    { relleno: cian, trama: null, figura: amarillo },
    { relleno: rojo, trama: null, figura: amarillo },
    { relleno: amarillo, trama: tramaPuntos(ctx, rojo, 7, 0.6), figura: cian }, // naranja
    { relleno: amarillo, trama: null, figura: cian },
    { relleno: cian, trama: tramaPuntos(ctx, tema.tinta, 6, 0.5), figura: amarillo }, // azul oscuro
    { relleno: tema.superficie, trama: tramaPuntos(ctx, rojo, 6, 0.5), figura: cian }, // rosa
    { relleno: sobreimprimir(cian, amarillo), trama: null, figura: rojo }, // verde
    { relleno: tema.superficie, trama: tramaPuntos(ctx, cian, 7, 0.55), figura: rojo }, // celeste
  ];
}

const semillaVineta = (n: number): number => 10 + n * 7;

// ───────────────────────── Montaje ─────────────────────────

const DESLIZ_MS = 130;
const IMPRESION_MS = 160;
const ESCALON_MS = 60;
const POP_MS = 220;
const ESPERA_BIEN_MS = 800;
const ESPERA_TIEMPO_MS = 900;
const UMBRAL_TOQUE = 10; // px: menos que esto es un toque, no un arrastre
const UMBRAL_ARRASTRE = 0.35; // fracción de casilla para dar por hecho el deslizamiento

const FLECHAS: Readonly<Record<string, Direccion>> = {
  ArrowUp: 'arriba',
  ArrowDown: 'abajo',
  ArrowLeft: 'izquierda',
  ArrowRight: 'derecha',
};

/** Viñetas que se desplazan juntas en (dc, df) casillas, de `desde` a `hasta` (desplazamiento relativo a su celda). */
interface Animacion {
  piezas: number[];
  dc: number;
  df: number;
  desde: number;
  hasta: number;
  t0: number;
  dur: number;
}

interface Arrastre {
  id: number;
  celda: number;
  x0: number;
  y0: number;
  piezas: number[];
  dc: number;
  df: number;
  f: number;
  movido: boolean;
}

type Entrada = { celda: number } | { flecha: Direccion };
type Fase = 'cargando' | 'jugando' | 'ganando' | 'agotado';

export function montarDeslizante(contexto: ContextoReto): RetoMontado {
  return montar(contexto, barajar(contexto.azar));
}

/** Como `montarDeslizante`, pero desde un tablero dado (demos y pruebas). Si no vale, baraja. */
export function montarDeslizanteDesde(contexto: ContextoReto, inicial: Tablero): RetoMontado {
  const vale = esResoluble(inicial) && !estaResuelto(inicial);
  return montar(contexto, vale ? inicial.slice() : barajar(contexto.azar));
}

function montar(contexto: ContextoReto, inicial: Tablero): RetoMontado {
  const { lienzo, tema } = contexto;
  const quieto = movimientoReducido();
  const deslizMs = quieto ? 0 : DESLIZ_MS;
  const ahora = (): number => performance.now();
  // Lápiz apretado para lo que hay que leer; las líneas del boceto siguen en el azul claro.
  const lapizGuia = lapizLegible(tema, CONTRASTE_GUIA);
  const lapizFantasma = lapizLegible(tema, CONTRASTE_FANTASMA);

  let fase: Fase = 'cargando';
  let destruido = false;
  let terminado = false;
  let cronometroEnMarcha = false;
  let tablero: Tablero = inicial;
  let comp = componer(320, 400);
  let superficie: Superficie | null = null;
  /** Instante en que empieza a imprimirse a color cada viñeta (índice = número − 1); null = entintada. */
  const impresa: (number | null)[] = Array.from({ length: CELDAS - 1 }, (_, i) =>
    tablero[i] === i + 1 ? Number.NEGATIVE_INFINITY : null,
  );
  let anim: Animacion | null = null;
  let arrastre: Arrastre | null = null;
  let pendiente: { id: number; celda: number } | null = null;
  const cola: Entrada[] = [];
  let ultimoPuntero: { x: number; y: number } | null = null;
  let sobre = -1;
  let teclado = false;
  let cartel: { bien: boolean; desde: number } | null = null;
  let motor: { detener(): void } | null = null;
  const temporizadores = new Set<ReturnType<typeof setTimeout>>();
  let escuchaPuntero: { liberar(): void } | null = null;
  let escuchaTeclado: { liberar(): void } | null = null;
  const extras = new AbortController();
  const cursorPrevio = lienzo.style.cursor;
  const ponerTab = !lienzo.hasAttribute('tabindex');
  if (ponerTab) lienzo.setAttribute('tabindex', '0');

  // ── tiempo y bucle

  const animando = (t: number): boolean => anim !== null && t < anim.t0 + anim.dur;

  function ocupado(t: number): boolean {
    if (anim || cola.length > 0) return true;
    if (impresa.some((d) => d !== null && t < d + IMPRESION_MS)) return true;
    return cartel !== null && t < cartel.desde + POP_MS;
  }

  function despertar(): void {
    if (destruido || motor) return;
    motor = bucle(() => {
      const t = ahora();
      actualizar(t);
      pintar(t);
      if (!ocupado(t) && motor) {
        motor.detener();
        motor = null;
      }
    });
  }

  function programar(f: () => void, ms: number): void {
    const id = setTimeout(() => {
      temporizadores.delete(id);
      if (!destruido) f();
    }, Math.max(0, ms));
    temporizadores.add(id);
  }

  function actualizar(t: number): void {
    if (anim && t >= anim.t0 + anim.dur) {
      anim = null;
      recalcularSobre();
    }
    while (!animando(t) && cola.length > 0 && fase === 'jugando') {
      const e = cola.shift();
      if (e) procesar(e, t);
    }
  }

  // ── reglas

  function procesar(e: Entrada, t: number): void {
    const celda = 'celda' in e ? e.celda : celdaPorFlecha(tablero, e.flecha);
    if (celda >= 0) aplicar(celda, t, 0);
  }

  function encolar(e: Entrada): void {
    if (cola.length < 2) cola.push(e);
    despertar();
  }

  /** Desliza la hilera hasta `celda`. `avance` es lo que ya se arrastró (0–1). */
  function aplicar(celda: number, t: number, avance: number): boolean {
    if (fase !== 'jugando' || !enHilera(tablero, celda)) return false;
    const h = hueco(tablero);
    const piezas = pasosDeslizar(tablero, celda).map((c) => tablero[c] ?? 0);
    const dc = Math.sign(columna(h) - columna(celda));
    const df = Math.sign(fila(h) - fila(celda));
    tablero = deslizar(tablero, celda);
    const dur = deslizMs * (1 - acotar(avance, 0, 1));
    anim = { piezas, dc, df, desde: -(1 - acotar(avance, 0, 1)), hasta: 0, t0: t, dur };
    for (const n of piezas) {
      // en su sitio: se imprime al aterrizar; fuera: vuelve a la tinta al instante
      impresa[n - 1] = tablero.indexOf(n) === n - 1 ? t + dur : null;
    }
    sobre = -1;
    if (estaResuelto(tablero)) ganar(t + dur);
    despertar();
    return true;
  }

  function detenerCronometro(): void {
    if (!cronometroEnMarcha) return;
    cronometroEnMarcha = false;
    contexto.cronometro.detener();
  }

  function terminar(r: ResultadoReto): void {
    if (terminado || destruido) return;
    terminado = true;
    contexto.alTerminar(r);
  }

  function bloquear(): void {
    cola.length = 0;
    pendiente = null;
    sobre = -1;
    ponerCursor('default');
  }

  function ganar(tFin: number): void {
    fase = 'ganando';
    detenerCronometro();
    bloquear();
    arrastre = null;
    // la página entera pasa por la prensa: viñeta a viñeta, en orden de lectura
    for (let i = 0; i < impresa.length; i++) impresa[i] = tFin + i * ESCALON_MS;
    const tCartel = tFin + (impresa.length - 1) * ESCALON_MS + (quieto ? 0 : IMPRESION_MS);
    cartel = { bien: true, desde: tCartel };
    programar(() => terminar({ superado: true }), tCartel - ahora() + ESPERA_BIEN_MS);
  }

  function agotar(): void {
    cronometroEnMarcha = false;
    if (destruido || fase !== 'jugando') return;
    fase = 'agotado';
    bloquear();
    const t = ahora();
    if (arrastre) soltarArrastre(arrastre, t, false);
    cartel = { bien: false, desde: t };
    programar(() => terminar({ superado: false, motivo: 'tiempo' }), ESPERA_TIEMPO_MS);
    despertar();
  }

  // ── entrada

  function celdaEn(x: number, y: number): number {
    const B = comp.tablero;
    const lx = x - B.x + comp.calle / 2;
    const ly = y - B.y + comp.calle / 2;
    const total = comp.paso * LADO;
    if (lx < 0 || ly < 0 || lx >= total || ly >= total) return -1;
    return Math.floor(ly / comp.paso) * LADO + Math.floor(lx / comp.paso);
  }

  function ponerCursor(c: string): void {
    if (!destruido && lienzo.style.cursor !== c) lienzo.style.cursor = c;
  }

  function recalcularSobre(): void {
    const p = ultimoPuntero;
    const c = p && fase === 'jugando' && !arrastre ? celdaEn(p.x, p.y) : -1;
    const nuevo = c >= 0 && enHilera(tablero, c) ? c : -1;
    if (!arrastre) ponerCursor(nuevo >= 0 ? 'pointer' : 'default');
    if (nuevo !== sobre) {
      sobre = nuevo;
      despertar();
    }
  }

  function soltarArrastre(a: Arrastre, t: number, confirmar: boolean): void {
    arrastre = null;
    if (confirmar && aplicar(a.celda, t, a.movido ? a.f : 0)) return;
    if (a.f > 0) anim = { piezas: a.piezas, dc: a.dc, df: a.df, desde: a.f, hasta: 0, t0: t, dur: deslizMs * a.f };
    despertar();
  }

  function abajo(p: PunteroLienzo): void {
    ultimoPuntero = { x: p.x, y: p.y };
    teclado = false;
    if (fase !== 'jugando' || arrastre) return;
    const celda = celdaEn(p.x, p.y);
    if (animando(ahora())) {
      if (celda >= 0) pendiente = { id: p.id, celda };
      return;
    }
    if (celda < 0 || !enHilera(tablero, celda)) {
      despertar();
      return;
    }
    const h = hueco(tablero);
    arrastre = {
      id: p.id,
      celda,
      x0: p.x,
      y0: p.y,
      piezas: pasosDeslizar(tablero, celda).map((c) => tablero[c] ?? 0),
      dc: Math.sign(columna(h) - columna(celda)),
      df: Math.sign(fila(h) - fila(celda)),
      f: 0,
      movido: false,
    };
    despertar();
  }

  function moverPuntero(p: PunteroLienzo): void {
    ultimoPuntero = { x: p.x, y: p.y };
    const a = arrastre;
    if (a && p.id === a.id) {
      const dx = p.x - a.x0;
      const dy = p.y - a.y0;
      if (Math.abs(dx) + Math.abs(dy) > UMBRAL_TOQUE) a.movido = true;
      a.f = acotar((dx * a.dc + dy * a.df) / comp.paso, 0, 1);
      despertar();
      return;
    }
    recalcularSobre();
  }

  function arriba(p: PunteroLienzo): void {
    const pen = pendiente;
    if (pen && p.id === pen.id) {
      pendiente = null;
      if (fase === 'jugando') encolar({ celda: pen.celda });
      return;
    }
    const a = arrastre;
    if (!a || p.id !== a.id) return;
    soltarArrastre(a, ahora(), fase === 'jugando' && (!a.movido || a.f >= UMBRAL_ARRASTRE));
  }

  function cancelarPuntero(): void {
    pendiente = null;
    if (arrastre) soltarArrastre(arrastre, ahora(), false);
  }

  function alTeclear(e: KeyboardEvent): boolean {
    const dir = FLECHAS[e.key];
    if (!dir || fase !== 'jugando') return false;
    teclado = true;
    const t = ahora();
    if (animando(t) || arrastre || cola.length > 0) encolar({ flecha: dir });
    else procesar({ flecha: dir }, t);
    despertar();
    return true;
  }

  function focoVisible(): boolean {
    try {
      return lienzo.matches(':focus-visible');
    } catch {
      return true;
    }
  }

  // ── dibujo

  function rectCelda(col: number, fil: number): Rect {
    const B = comp.tablero;
    return { x: B.x + col * comp.paso, y: B.y + fil * comp.paso, w: comp.celda, h: comp.celda };
  }

  const grosorVineta = (lado: number): number => acotar(lado * 0.04, 2.5, 4.5);

  /** Cara de una viñeta: entintada (línea y numeral sobre papel) o impresa a color. */
  function cara(
    ctx: CanvasRenderingContext2D,
    asp: Aspecto[],
    n: number,
    r: Rect,
    color: boolean,
    sombra: { dx: number; dy: number } | null,
  ): void {
    const a = asp[n - 1];
    const fig = FIGURA_DE[n - 1];
    if (!a || !fig) return;
    vineta(ctx, tema, r, {
      relleno: color ? a.relleno : tema.superficie,
      trama: color ? a.trama : null,
      semilla: semillaVineta(n),
      grosor: grosorVineta(r.w),
      sombra,
    });
    figura(ctx, tema, fig, r.x + r.w * 0.73, r.y + r.h * 0.72, r.w * 0.4, {
      color: color ? a.figura : null,
      semilla: n,
    });
    rotulo(ctx, tema, String(n), r.x + r.w * 0.34, r.y + r.h * 0.4, r.w * 0.52, {
      registro: null,
      contorno: tema.fondo,
      semilla: n,
    });
  }

  /** Viñeta con su impresión `pr` (0 entintada, 1 a color; entre medias, el rodillo baja). */
  function ficha(ctx: CanvasRenderingContext2D, asp: Aspecto[], n: number, r: Rect, pr: number, alzada: boolean): void {
    const rr = alzada ? { x: r.x - 2, y: r.y - 2, w: r.w, h: r.h } : r;
    const sombra = alzada ? { dx: 5, dy: 5 } : null;
    if (pr < 1) cara(ctx, asp, n, rr, false, sombra);
    if (pr <= 0) return;
    ctx.save();
    if (pr < 1) {
      const rodillo = new Path2D();
      rodillo.rect(rr.x - 8, rr.y - 8, rr.w + 16, (rr.h + 16) * pr);
      ctx.clip(rodillo);
    }
    cara(ctx, asp, n, rr, true, pr < 1 ? null : sombra);
    ctx.restore();
  }

  function impresion(n: number, t: number): number {
    const d = impresa[n - 1];
    if (d === null || d === undefined) return 0;
    if (quieto) return t >= d ? 1 : 0;
    return acotar((t - d) / IMPRESION_MS, 0, 1);
  }

  /** Boceto a lápiz azul de la página: cada casilla con el número de la viñeta que le toca. */
  function boceto(ctx: CanvasRenderingContext2D): void {
    for (let c = 0; c < CELDAS; c++) {
      const r = rectCelda(columna(c), fila(c));
      vineta(ctx, tema, r, { lapiz: true, semilla: 200 + c, grosor: grosorVineta(r.w) });
      if (c < CELDAS - 1) {
        rotulo(ctx, tema, String(c + 1), r.x + r.w / 2, r.y + r.h / 2, r.w * 0.42, {
          lapiz: true,
          color: lapizFantasma,
          semilla: c,
        });
      }
    }
  }

  /** Letra a lápiz: dos pasadas apenas desplazadas, como el resto del boceto. */
  function escribirLapiz(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number, tam: number, alineacion: CanvasTextAlign): void {
    ctx.save();
    ctx.font = fuente(400, tam, tema.fuenteMarca);
    ctx.fillStyle = lapizGuia;
    ctx.textAlign = alineacion;
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, x, y);
    ctx.globalAlpha *= 0.8;
    const d = Math.max(0.6, tam * 0.035);
    ctx.fillText(texto, x + d, y - d * 0.7);
    ctx.restore();
  }

  /** Miniatura a lápiz del orden correcto, en la franja sobrante. */
  function miniatura(ctx: CanvasRenderingContext2D): void {
    const b = comp.banda;
    const s = Math.min(comp.vertical ? b.h : b.w, (comp.vertical ? b.w : b.h) * 0.46, 150) - 6;
    if (s < 42) return;
    const texto = 'así queda';
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    // tamaño por la altura real de las letras (versalitas), nunca por debajo de ALTO_ROTULO_MIN
    ctx.font = fuente(400, 100, tema.fuenteMarca);
    const alto100 = ctx.measureText('queda').actualBoundingBoxAscent || 50;
    const tam = Math.max(acotar(s * 0.22, 18, 30), (ALTO_ROTULO_MIN * 100) / alto100);
    ctx.font = fuente(400, tam, tema.fuenteMarca);
    const anchoTexto = ctx.measureText(texto).width;
    ctx.restore();
    let mx: number;
    let my: number;
    let tx: number;
    let ty: number;
    let flecha = tam * 1.7;
    if (comp.vertical && anchoTexto + flecha + s > b.w) flecha = tam * 0.5; // sin sitio: sin flecha
    if (comp.vertical) {
      const grupo = anchoTexto + flecha + s;
      tx = b.x + Math.max(0, (b.w - grupo) / 2);
      mx = tx + anchoTexto + flecha;
      my = b.y + (b.h - s) / 2;
      ty = my + s / 2;
    } else {
      const grupo = tam * 1.6 + s;
      my = b.y + (b.h - grupo) / 2 + tam * 1.6;
      mx = b.x + (b.w - s) / 2;
      tx = b.x + (b.w - anchoTexto) / 2;
      ty = my - tam * 0.9;
    }
    escribirLapiz(ctx, texto, tx, ty, tam, 'left');
    if (comp.vertical && flecha > tam) {
      // flecha a lápiz hacia la miniatura
      const x1 = tx + anchoTexto + tam * 0.35;
      const x2 = mx - tam * 0.35;
      const k = tam * 0.32;
      const o = { lapiz: true, grosor: 3.2, color: lapizGuia };
      pincelada(ctx, tema, x1, ty + 1, x2, ty, { ...o, semilla: 5 });
      pincelada(ctx, tema, x2 - k, ty - k * 0.8, x2, ty, { ...o, semilla: 6 });
      pincelada(ctx, tema, x2 - k, ty + k * 0.8, x2, ty, { ...o, semilla: 7 });
    }
    const calle = Math.max(3, s * 0.06);
    const cs = (s - 2 * calle) / LADO;
    for (let c = 0; c < CELDAS; c++) {
      const r = { x: mx + columna(c) * (cs + calle), y: my + fila(c) * (cs + calle), w: cs, h: cs };
      vineta(ctx, tema, r, { lapiz: true, semilla: 300 + c, grosor: 2.4 });
      if (c < CELDAS - 1) escribirLapiz(ctx, String(c + 1), r.x + cs / 2, r.y + cs / 2, cs * 0.78, 'center');
    }
  }

  function fichas(ctx: CanvasRenderingContext2D, t: number): void {
    const asp = aspectos(ctx, tema);
    const alzadas = new Set<number>();
    if (fase === 'jugando' && !animando(t)) {
      if (arrastre) for (const n of arrastre.piezas) alzadas.add(n);
      else if (sobre >= 0) for (const c of pasosDeslizar(tablero, sobre)) alzadas.add(tablero[c] ?? 0);
    }
    const encima: Array<() => void> = [];
    for (let c = 0; c < CELDAS; c++) {
      const n = tablero[c] ?? 0;
      if (n === 0) continue;
      let col = columna(c);
      let fil = fila(c);
      let mueve = false;
      if (anim && anim.piezas.includes(n)) {
        const p = anim.dur > 0 ? salidaExpo((t - anim.t0) / anim.dur) : 1;
        const off = anim.desde + (anim.hasta - anim.desde) * p;
        col += anim.dc * off;
        fil += anim.df * off;
        mueve = true;
      } else if (arrastre && arrastre.piezas.includes(n)) {
        col += arrastre.dc * arrastre.f;
        fil += arrastre.df * arrastre.f;
        mueve = true;
      }
      const r = rectCelda(col, fil);
      const alzada = alzadas.has(n);
      const dibujar = (): void => ficha(ctx, asp, n, r, impresion(n, t), alzada);
      if (mueve || alzada) encima.push(dibujar);
      else dibujar();
    }
    for (const f of encima) f();
  }

  /** Resaltado de teclado: el hueco a lápiz rojo y flechas desde las viñetas que pueden entrar. */
  function foco(ctx: CanvasRenderingContext2D): void {
    const h = hueco(tablero);
    if (h < 0) return;
    const r = rectCelda(columna(h), fila(h));
    const g = acotar(r.w * 0.045, 2.5, 5);
    cartela(ctx, tema, { x: r.x + 3, y: r.y + 3, w: r.w - 6, h: r.h - 6 }, {
      relleno: null,
      trazo: tema.acento,
      grosor: g * 0.8,
      registro: null,
      semilla: 90 + h,
    });
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    for (const c of contiguas(h)) {
      const ux = columna(h) - columna(c);
      const uy = fila(h) - fila(c);
      const x1 = cx - ux * r.w * 0.36;
      const y1 = cy - uy * r.h * 0.36;
      const x2 = cx - ux * r.w * 0.1;
      const y2 = cy - uy * r.h * 0.1;
      const o = { grosor: g, color: tema.acento, semilla: 60 + c };
      pincelada(ctx, tema, x1, y1, x2, y2, o);
      const k = r.w * 0.1;
      pincelada(ctx, tema, x2 - ux * k + uy * k * 0.8, y2 - uy * k - ux * k * 0.8, x2, y2, { ...o, semilla: 70 + c });
      pincelada(ctx, tema, x2 - ux * k - uy * k * 0.8, y2 - uy * k + ux * k * 0.8, x2, y2, { ...o, semilla: 80 + c });
    }
  }

  /** Estallido final sobre el tablero: «¡BIEN!» o «¡TIEMPO!». */
  function letrero(ctx: CanvasRenderingContext2D, t: number): void {
    const c = cartel;
    if (!c || t < c.desde) return;
    const B = comp.tablero;
    const cx = B.x + B.w / 2;
    const cy = B.y + B.h / 2;
    const k = quieto ? 1 : 0.55 + 0.45 * salidaExpo((t - c.desde) / POP_MS);
    const R = B.w * (c.bien ? 0.36 : 0.44) * k;
    const aspecto = c.bien ? 0.74 : 0.56;
    const texto = c.bien ? '¡BIEN!' : '¡TIEMPO!';
    ctx.save();
    ctx.font = fuente(400, 100, tema.fuenteTitulo);
    const ancho100 = Math.max(1, ctx.measureText(texto).width);
    ctx.restore();
    const tam = Math.min(R * aspecto * 0.62, (R * 1.18 * 100) / ancho100);
    const amarillo = tema.paleta[1] ?? '#f5d223';
    const rojo = tema.paleta[2] ?? tema.acento;
    if (c.bien) {
      estallido(ctx, tema, cx, cy, R, { puntas: 14, relleno: amarillo, semilla: 4, aspecto, sombra: { dx: 6, dy: 6 } });
      rotulo(ctx, tema, texto, cx, cy, tam, { giro: -0.07 });
    } else {
      estallido(ctx, tema, cx, cy, R, {
        puntas: 16,
        relleno: rojo,
        trama: tramaPuntos(ctx, amarillo, 7, 0.7),
        semilla: 9,
        aspecto,
        sombra: { dx: 6, dy: 6 },
      });
      rotulo(ctx, tema, texto, cx, cy, tam, {
        color: tema.fondo,
        registro: null,
        contorno: tema.tinta,
        grosorContorno: Math.max(3, tam * 0.16),
        giro: 0.05,
      });
    }
  }

  function pintar(t: number): void {
    const s = superficie;
    if (!s || destruido) return;
    const ctx = s.ctx;
    pintarPapel(ctx, tema, s.ancho, s.alto);
    if (fase === 'cargando') return;
    miniatura(ctx);
    boceto(ctx);
    fichas(ctx, t);
    if (teclado && fase === 'jugando' && !animando(t) && !arrastre) foco(ctx);
    letrero(ctx, t);
  }

  // ── arranque

  // Animaciones y arrastre van en casillas, así que sobreviven a un cambio de tamaño.
  superficie = prepararSuperficie(lienzo, (s) => {
    superficie = s;
    comp = componer(s.ancho, s.alto);
    pintar(ahora()); // papel de inmediato; el tablero, cuando haya fuentes
  });

  void esperarFuentes(tema).then(() => {
    if (destruido) return;
    fase = 'jugando';
    escuchaPuntero = escucharPuntero(lienzo, {
      abajo,
      mover: moverPuntero,
      arriba,
      cancelar: cancelarPuntero,
    });
    escuchaTeclado = escucharTeclado(lienzo, alTeclear);
    const senal = extras.signal;
    lienzo.addEventListener('focus', () => {
      teclado = focoVisible();
      despertar();
    }, { signal: senal });
    lienzo.addEventListener('blur', () => {
      teclado = false;
      despertar();
    }, { signal: senal });
    lienzo.addEventListener('pointerleave', () => {
      if (arrastre) return;
      ultimoPuntero = null;
      recalcularSobre();
    }, { signal: senal });
    contexto.anunciar('Ordena las viñetas del 1 al 8');
    pintar(ahora());
    cronometroEnMarcha = true;
    contexto.cronometro.iniciar(FICHA.segundos, agotar);
  });

  return {
    destruir(): void {
      if (destruido) return;
      if (fase === 'jugando') detenerCronometro();
      destruido = true;
      if (motor) {
        motor.detener();
        motor = null;
      }
      for (const id of temporizadores) clearTimeout(id);
      temporizadores.clear();
      escuchaPuntero?.liberar();
      escuchaTeclado?.liberar();
      extras.abort();
      superficie?.liberar();
      cola.length = 0;
      anim = null;
      arrastre = null;
      lienzo.style.cursor = cursorPrevio;
      if (ponerTab) lienzo.removeAttribute('tabindex');
    },
  };
}
