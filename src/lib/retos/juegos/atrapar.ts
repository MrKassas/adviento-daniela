/**
 * Reto de reflejos «Lluvia de estrellas»: una cesta a tinta atrapa estrellas y esquiva
 * manchas de tinta en una viñeta de la página dominical.
 *
 * La lógica (plan de caídas, movimiento de la cesta, capturas) es pura y se exporta para
 * probarla en Node. Las posiciones van en fracciones del ancho útil de la viñeta (0–1) y en
 * segundos de partida, así que un cambio de tamaño a mitad de juego no altera nada.
 * El dibujo usa solo la caja de `tinta`.
 */
import type { ContextoReto, FuenteAzar, ResultadoReto, RetoMontado, TemaLienzo } from '../../tipos';
import type { Rect, Superficie } from '../lienzo';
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
import {
  cartela,
  estallido,
  figura,
  lineasCineticas,
  pincelada,
  pintarPapel,
  pulso,
  rotulo,
  texturaPapel,
  tramaPuntos,
  vineta,
} from '../tinta';

/** Lo que la página muestra en la antesala del reto. */
export const FICHA: { nombre: string; segundos: number; regla: string } = {
  nombre: 'Lluvia de estrellas',
  segundos: 18,
  regla: 'Atrapa 8 estrellas con la cesta. Cada mancha de tinta que caiga dentro te quita una.',
};

const TAU = Math.PI * 2;

// ───────────────────────── Reglas ─────────────────────────

/** Medidas del juego. Distancias en anchos útiles de la viñeta; tiempos en segundos. */
export const AJUSTES = {
  meta: 8,
  /** Boca de la cesta. */
  anchoCesta: 0.24,
  /** Holgura a cada lado de la boca: un pelo a favor con las estrellas; las manchas tienen que caer bien dentro. */
  holguraEstrella: 0.005,
  holguraMancha: -0.02,
  /** Las piezas caen con el centro en [margenX, 1 − margenX]. */
  margenX: 0.08,
  /** Teclado: velocidad máxima, aceleración y frenada. */
  velocidadTeclado: 2.2,
  aceleracionTeclado: 18,
  frenoTeclado: 45,
  /** Puntero: la cesta persigue al dedo con esta constante (1/s). */
  seguimientoPuntero: 24,
  /** Paso fijo de la simulación: igual a 30, 60 o 120 cuadros por segundo. */
  paso: 1 / 240,
} as const;

/** Recorrido del centro de la cesta. */
export const CESTA_MIN = AJUSTES.anchoCesta / 2 + 0.01;
export const CESTA_MAX = 1 - CESTA_MIN;

/** Reglas del plan de caídas (el equilibrio del juego). */
export const PLAN = {
  /** Llegada de la primera estrella a la boca de la cesta. */
  primera: 2.45,
  /** Ninguna pieza llega más tarde. */
  ultima: 17.1,
  caidaLenta: 2.3,
  caidaRapida: 1.7,
  estrellas: [15, 16] as readonly [number, number],
  manchas: [5, 6] as readonly [number, number],
  /** Mínimo entre llegadas de dos estrellas. */
  separacionEstrellas: 0.42,
  /** Desplazamiento mínimo entre estrellas seguidas (desde la tercera). */
  saltoMin: 0.22,
  /** Dobles: dos estrellas casi a la vez en lados opuestos; solo una jugadora rápida se lleva las dos. */
  dobles: [4, 5] as readonly [number, number],
  separacionDoble: [0.55, 0.8] as readonly [number, number],
  saltoDoble: 0.45,
  /** Entre estrellas sencillas basta esta velocidad. */
  velocidadComoda: 1.1,
  /** Siempre existe un recorrido que atrapa todas las estrellas y esquiva todas las manchas a esta velocidad (2/3 del teclado). */
  velocidadPerfecta: 1.5,
  /** Proporción de manchas que caen en el camino natural entre dos estrellas. */
  trampas: 0.3,
  /** Una mancha cercana en el tiempo a una estrella se aparta al menos sep(Δt) = base − velocidadEsquiva·Δt. */
  velocidadEsquiva: 0.6,
  /** Radios conservadores para planificar: captura con margen de puntería y mancha con margen de esquiva. */
  zonaEstrella: 0.115,
  zonaMancha: 0.13,
  /** Piezas que llegan con menos de `ventanaSolape` s se separan `distanciaSolape` en horizontal. */
  ventanaSolape: 0.5,
  distanciaSolape: 0.16,
  /** Un jugador quieto, esté donde esté, nunca puede atrapar más de estas estrellas. */
  maxQuieto: 6,
} as const;

export type TipoCaida = 'estrella' | 'mancha';

export interface Caida {
  tipo: TipoCaida;
  /** Segundo de partida en que el centro de la pieza cruza la boca de la cesta. */
  llegada: number;
  /** Segundos desde que asoma por arriba hasta la boca. */
  caida: number;
  /** Posición horizontal, 0–1 del ancho útil. */
  x: number;
  /** Semilla fija del dibujo (nunca cambia mientras cae). */
  semilla: number;
}

// ───────────────────────── Plan de caídas ─────────────────────────

/** Separación mínima entre una mancha y una estrella que llegan con Δt segundos de diferencia. */
export function separacionMancha(dt: number): number {
  return Math.max(0, PLAN.zonaEstrella + PLAN.zonaMancha + 0.02 - PLAN.velocidadEsquiva * Math.abs(dt));
}

type Tramo = [number, number];

function unirTramos(ts: Tramo[]): Tramo[] {
  const orden = ts.filter(([a, b]) => b >= a).sort((p, q) => p[0] - q[0]);
  const res: Tramo[] = [];
  for (const [a, b] of orden) {
    const ult = res[res.length - 1];
    if (ult && a <= ult[1]) ult[1] = Math.max(ult[1], b);
    else res.push([a, b]);
  }
  return res;
}

/** ¿Hay un recorrido a velocidad `v` que atrapa todas las estrellas y esquiva todas las manchas? */
export function hayRecorrido(plan: readonly Caida[], v: number = PLAN.velocidadPerfecta): boolean {
  let zona: Tramo[] = [[CESTA_MIN, CESTA_MAX]];
  let t = 0;
  for (const c of plan) {
    const d = v * Math.max(0, c.llegada - t);
    t = c.llegada;
    zona = unirTramos(zona.map(([a, b]): Tramo => [Math.max(CESTA_MIN, a - d), Math.min(CESTA_MAX, b + d)]));
    if (c.tipo === 'estrella') {
      const lo = c.x - PLAN.zonaEstrella;
      const hi = c.x + PLAN.zonaEstrella;
      zona = zona.map(([a, b]): Tramo => [Math.max(a, lo), Math.min(b, hi)]).filter(([a, b]) => b >= a);
    } else {
      const lo = c.x - PLAN.zonaMancha;
      const hi = c.x + PLAN.zonaMancha;
      const nueva: Tramo[] = [];
      for (const [a, b] of zona) {
        if (b < lo || a > hi) nueva.push([a, b]);
        else {
          if (a < lo) nueva.push([a, lo - 1e-6]);
          if (b > hi) nueva.push([hi + 1e-6, b]);
        }
      }
      zona = nueva;
    }
    if (!zona.length) return false;
  }
  return true;
}

/** Máximo de estrellas que atraparía una cesta quieta en el mejor sitio posible. */
export function maximoQuieto(plan: readonly Caida[]): number {
  let max = 0;
  for (let x = CESTA_MIN; x <= CESTA_MAX + 1e-9; x += 0.005) {
    let n = 0;
    for (const c of plan) if (c.tipo === 'estrella' && atrapa(c, x)) n++;
    max = Math.max(max, n);
  }
  return max;
}

/** Lista de reglas que incumple un plan (vacía si es válido). */
export function validarPlan(plan: readonly Caida[]): string[] {
  const e: string[] = [];
  const est = plan.filter((c) => c.tipo === 'estrella');
  const man = plan.filter((c) => c.tipo === 'mancha');
  if (est.length < PLAN.estrellas[0] || est.length > PLAN.estrellas[1]) e.push(`hay ${est.length} estrellas`);
  if (man.length < PLAN.manchas[0] || man.length > PLAN.manchas[1]) e.push(`hay ${man.length} manchas`);
  const eps = 1e-9;
  plan.forEach((c, i) => {
    const prev = plan[i - 1];
    if (prev && c.llegada < prev.llegada) e.push(`desorden en ${i}`);
    if (prev && c.caida > prev.caida + eps) e.push(`la ${i} adelanta a la anterior`);
    if (c.caida < PLAN.caidaRapida - eps || c.caida > PLAN.caidaLenta + eps) e.push(`caída ${c.caida.toFixed(2)} s en ${i}`);
    if (c.llegada - c.caida < 0) e.push(`la ${i} nace antes de empezar`);
    if (c.llegada > PLAN.ultima + eps) e.push(`la ${i} llega tarde`);
    if (c.x < AJUSTES.margenX - eps || c.x > 1 - AJUSTES.margenX + eps) e.push(`la ${i} cae fuera`);
  });
  // Inicio fácil: dos estrellas cerca del centro y ninguna mancha hasta un rato después.
  const [a, b] = plan;
  if (!a || !b || a.tipo !== 'estrella' || b.tipo !== 'estrella' || Math.abs(a.x - 0.5) > 0.15 || Math.abs(b.x - 0.5) > 0.15) {
    e.push('el inicio no es fácil');
  }
  const m0 = man[0];
  if (b && m0 && m0.llegada < b.llegada + 0.8) e.push('mancha demasiado temprana');
  // Estrellas seguidas: nunca simultáneas ni imposibles de alcanzar (75 % de la velocidad de teclado).
  for (let i = 1; i < est.length; i++) {
    const p = est[i - 1] as Caida;
    const q = est[i] as Caida;
    const dt = q.llegada - p.llegada;
    if (dt < PLAN.separacionEstrellas - eps) e.push(`estrellas pegadas en ${q.llegada.toFixed(2)} s`);
    const recorrido = Math.max(0, Math.abs(q.x - p.x) - 2 * PLAN.zonaEstrella);
    if (recorrido > 0.75 * AJUSTES.velocidadTeclado * dt) e.push(`estrella inalcanzable en ${q.llegada.toFixed(2)} s`);
  }
  // Ninguna mancha pegada a una estrella.
  for (const m of man) {
    for (const s of est) {
      if (Math.abs(m.x - s.x) < separacionMancha(m.llegada - s.llegada) - eps) {
        e.push(`mancha pegada a estrella en ${m.llegada.toFixed(2)} s`);
      }
    }
  }
  // Sin solapes en el aire.
  for (let i = 0; i < plan.length; i++) {
    for (let j = i + 1; j < plan.length; j++) {
      const p = plan[i] as Caida;
      const q = plan[j] as Caida;
      if (q.llegada - p.llegada >= PLAN.ventanaSolape) break;
      if (Math.abs(q.x - p.x) < PLAN.distanciaSolape - eps) e.push(`solape en ${q.llegada.toFixed(2)} s`);
    }
  }
  // Reparto a lo largo de los 18 s.
  for (const [desde, hasta] of [[0, 6], [6, 12], [12, 18]] as const) {
    const n = est.filter((s) => s.llegada >= desde && s.llegada < hasta).length;
    if (n < 3) e.push(`solo ${n} estrellas entre ${desde} y ${hasta} s`);
  }
  for (let i = 1; i < est.length; i++) {
    if ((est[i] as Caida).llegada - (est[i - 1] as Caida).llegada > 2.2) e.push('hueco largo sin estrellas');
  }
  if (maximoQuieto(plan) > PLAN.maxQuieto) e.push('un jugador quieto atraparía demasiadas');
  if (!hayRecorrido(plan)) e.push('no existe un recorrido perfecto');
  return e;
}

/** Papel de cada estrella al colocarla: de las dos fáciles, sencilla o segunda de un doble. */
type Papel = 'inicio' | 'sencilla' | 'doble';

/** Un intento de plan; null si el azar lo metió en un callejón (se reintenta). */
function esbozarPlan(az: FuenteAzar): Caida[] | null {
  const entre = (a: number, b: number): number => a + (b - a) * az();
  const nE = az() < 0.5 ? PLAN.estrellas[0] : PLAN.estrellas[1];
  const nM = az() < 0.5 ? PLAN.manchas[0] : PLAN.manchas[1];
  const nD = Math.min(Math.floor((nE - 2) / 2), PLAN.dobles[0] + Math.floor(az() * (PLAN.dobles[1] - PLAN.dobles[0] + 1)));
  // Tras las dos primeras, una sucesión barajada de estrellas sencillas y dobles.
  const eventos: number[] = [];
  for (let i = 0; i < nE - 2 - 2 * nD; i++) eventos.push(1);
  for (let i = 0; i < nD; i++) eventos.push(2);
  for (let i = eventos.length - 1; i > 0; i--) {
    const j = Math.floor(az() * (i + 1));
    const tmp = eventos[i] as number;
    eventos[i] = eventos[j] as number;
    eventos[j] = tmp;
  }
  const t1 = PLAN.primera + az() * 0.1;
  const t2 = t1 + 1.0 + az() * 0.25;
  const piezas: Array<{ papel: Papel; t: number }> = [
    { papel: 'inicio', t: t1 },
    { papel: 'inicio', t: t2 },
  ];
  const desde = t2 + 1.0;
  const hasta = PLAN.ultima - (eventos[eventos.length - 1] === 2 ? PLAN.separacionDoble[1] : 0);
  const paso = (hasta - desde) / Math.max(1, eventos.length - 1);
  eventos.forEach((ev, k) => {
    const j = k === 0 ? az() * 0.25 : k === eventos.length - 1 ? -az() * 0.25 : (az() * 2 - 1) * 0.25;
    const t = Math.min(hasta, desde + paso * (k + j));
    piezas.push({ papel: 'sencilla', t });
    if (ev === 2) piezas.push({ papel: 'doble', t: t + entre(PLAN.separacionDoble[0], PLAN.separacionDoble[1]) });
  });
  piezas.sort((p, q) => p.t - q.t);
  // 1) Estrellas, en orden de llegada.
  const estrellas: Array<{ t: number; x: number }> = [];
  for (const { papel, t } of piezas) {
    let x = -1;
    for (let intento = 0; intento < 60 && x < 0; intento++) {
      const c = papel === 'inicio' ? 0.5 + (az() * 2 - 1) * 0.12 : AJUSTES.margenX + az() * (1 - 2 * AJUSTES.margenX);
      if (encajaEstrella(estrellas, papel, t, c)) x = c;
    }
    if (x < 0) return null;
    estrellas.push({ t, x });
  }
  // 2) Manchas: una por tramo, desde un rato después de la segunda estrella. Algunas son trampas:
  //    caen en el camino natural entre dos estrellas seguidas (siempre esquivables por las reglas).
  const manchas: Array<{ t: number; x: number }> = [];
  const a = t2 + 1.2;
  const tramo = (PLAN.ultima - a) / nM;
  for (let j = 0; j < nM; j++) {
    const t = a + tramo * (j + 0.1 + az() * 0.8);
    const trampa = az() < PLAN.trampas;
    const i = estrellas.findIndex((s) => s.t > t);
    const antes = i === -1 ? estrellas[estrellas.length - 1] : i > 0 ? estrellas[i - 1] : undefined;
    const despues = i >= 0 ? estrellas[i] : undefined;
    let x = -1;
    for (let intento = 0; intento < 60 && x < 0; intento++) {
      let c = AJUSTES.margenX + az() * (1 - 2 * AJUSTES.margenX);
      if (trampa && intento < 30 && antes && despues) {
        const f = (t - antes.t) / Math.max(0.01, despues.t - antes.t);
        c = acotar(antes.x + (despues.x - antes.x) * f + (az() * 2 - 1) * 0.06, AJUSTES.margenX, 1 - AJUSTES.margenX);
      }
      if (encajaMancha(estrellas, manchas, t, c)) x = c;
    }
    if (x < 0) return null;
    manchas.push({ t, x });
  }
  // 3) Todo junto, con caídas de 2,3 s al principio a 1,7 s al final, nunca más lenta que la
  //    anterior (así ninguna pieza adelanta a otra en el aire).
  const todas = [
    ...estrellas.map((s) => ({ tipo: 'estrella' as TipoCaida, ...s })),
    ...manchas.map((m) => ({ tipo: 'mancha' as TipoCaida, ...m })),
  ].sort((p, q) => p.t - q.t);
  const plan: Caida[] = [];
  let previa: number = PLAN.caidaLenta;
  todas.forEach(({ tipo, t, x }, k) => {
    const f = acotar((t - t1) / (PLAN.ultima - t1), 0, 1);
    const ideal = PLAN.caidaLenta - (PLAN.caidaLenta - PLAN.caidaRapida) * f + (az() * 2 - 1) * 0.05;
    const caida = acotar(Math.min(ideal, previa), PLAN.caidaRapida, PLAN.caidaLenta);
    previa = caida;
    plan.push({ tipo, llegada: t, caida, x, semilla: k + 1 });
  });
  return plan;
}

/** Reglas locales al colocar una estrella tras las anteriores. */
function encajaEstrella(previas: ReadonlyArray<{ t: number; x: number }>, papel: Papel, t: number, x: number): boolean {
  for (const s of previas) {
    if (t - s.t < PLAN.ventanaSolape && Math.abs(x - s.x) < PLAN.distanciaSolape) return false;
  }
  const u = previas[previas.length - 1];
  if (!u) return true;
  const dt = t - u.t;
  if (dt < PLAN.separacionEstrellas) return false;
  const dx = Math.abs(x - u.x);
  if (papel === 'sencilla' && dx < PLAN.saltoMin) return false;
  if (papel === 'doble' && dx < PLAN.saltoDoble) return false;
  const v = papel === 'doble' ? PLAN.velocidadPerfecta : PLAN.velocidadComoda;
  return Math.max(0, dx - 2 * PLAN.zonaEstrella) <= v * dt;
}

/** Reglas locales de una mancha: ni pegada a una estrella ni encima de otra pieza en el aire. */
function encajaMancha(
  estrellas: ReadonlyArray<{ t: number; x: number }>,
  manchas: ReadonlyArray<{ t: number; x: number }>,
  t: number,
  x: number,
): boolean {
  for (const s of estrellas) {
    const dt = Math.abs(t - s.t);
    if (Math.abs(x - s.x) < separacionMancha(dt)) return false;
    if (dt < PLAN.ventanaSolape && Math.abs(x - s.x) < PLAN.distanciaSolape) return false;
  }
  for (const m of manchas) {
    if (Math.abs(t - m.t) < PLAN.ventanaSolape && Math.abs(x - m.x) < PLAN.distanciaSolape) return false;
  }
  return true;
}

/** Plan probado de antemano, por si el azar se empeña en fallar (en la práctica no se usa). */
const RESPALDO: ReadonlyArray<readonly [TipoCaida, number, number, number]> = [
  ['estrella', 2.46, 2.3, 0.51],
  ['estrella', 3.61, 2.26, 0.41],
  ['estrella', 4.88, 2.16, 0.91],
  ['mancha', 5.64, 2.15, 0.32],
  ['estrella', 6.26, 2.15, 0.36],
  ['estrella', 7.82, 2.07, 0.11],
  ['mancha', 8.21, 2.07, 0.47],
  ['estrella', 8.54, 2, 0.67],
  ['estrella', 9.22, 2, 0.29],
  ['estrella', 9.83, 2, 0.9],
  ['mancha', 10.61, 1.99, 0.67],
  ['estrella', 11.14, 1.9, 0.61],
  ['estrella', 11.79, 1.88, 0.14],
  ['mancha', 12.07, 1.88, 0.32],
  ['estrella', 13.32, 1.86, 0.89],
  ['estrella', 13.97, 1.85, 0.09],
  ['estrella', 14.45, 1.8, 0.5],
  ['mancha', 14.74, 1.8, 0.83],
  ['mancha', 15.58, 1.77, 0.71],
  ['estrella', 16.15, 1.73, 0.74],
  ['estrella', 16.9, 1.7, 0.17],
];

function planDeRespaldo(az: FuenteAzar): Caida[] {
  const espejo = az() < 0.5;
  return RESPALDO.map(([tipo, llegada, caida, x], k) => ({ tipo, llegada, caida, x: espejo ? 1 - x : x, semilla: k + 1 }));
}

/**
 * Plan de caídas de una partida: 15–16 estrellas y 5–6 manchas repartidas por los 18 s,
 * ordenado por llegada. Cumple siempre `validarPlan`.
 */
export function planificarCaidas(azar: FuenteAzar): Caida[] {
  for (let intento = 0; intento < 400; intento++) {
    const plan = esbozarPlan(azar);
    if (plan && validarPlan(plan).length === 0) return plan;
  }
  return planDeRespaldo(azar);
}

/** Expuesto para las pruebas: el plan de respaldo sin espejo. */
export function planRespaldo(): Caida[] {
  return planDeRespaldo(() => 0.9);
}

// ───────────────────────── Cesta y partida ─────────────────────────

export interface Cesta {
  /** Centro, 0–1 del ancho útil. */
  x: number;
  /** Velocidad (solo teclado), anchos/s. */
  v: number;
}

export type Control =
  | { tipo: 'puntero'; x: number }
  | { tipo: 'teclado'; dir: number }
  | { tipo: 'quieto' };

/** ¿Atrapa la cesta con centro en `cestaX` a esta pieza cuando cruza la boca? */
export function atrapa(c: { tipo: TipoCaida; x: number }, cestaX: number): boolean {
  const media = AJUSTES.anchoCesta / 2 + (c.tipo === 'estrella' ? AJUSTES.holguraEstrella : AJUSTES.holguraMancha);
  return Math.abs(c.x - cestaX) <= media;
}

/** Un paso corto de la cesta (h ≤ AJUSTES.paso para que no dependa de los cuadros por segundo). */
export function moverCesta(c: Cesta, control: Control, h: number): void {
  if (control.tipo === 'puntero') {
    c.v = 0;
    const objetivo = acotar(Number.isFinite(control.x) ? control.x : c.x, CESTA_MIN, CESTA_MAX);
    c.x += (objetivo - c.x) * (1 - Math.exp(-AJUSTES.seguimientoPuntero * h));
  } else {
    const dir = control.tipo === 'teclado' ? Math.sign(control.dir) : 0;
    if (dir !== 0) {
      // Al cambiar de sentido frena con más fuerza: responde enseguida.
      const a = c.v * dir < 0 ? AJUSTES.frenoTeclado : AJUSTES.aceleracionTeclado;
      c.v = acotar(c.v + dir * a * h, -AJUSTES.velocidadTeclado, AJUSTES.velocidadTeclado);
    } else {
      const f = AJUSTES.frenoTeclado * h;
      c.v = Math.abs(c.v) <= f ? 0 : c.v - Math.sign(c.v) * f;
    }
    c.x += c.v * h;
  }
  if (c.x <= CESTA_MIN) {
    c.x = CESTA_MIN;
    if (c.v < 0) c.v = 0;
  } else if (c.x >= CESTA_MAX) {
    c.x = CESTA_MAX;
    if (c.v > 0) c.v = 0;
  }
}

/** Mueve la cesta `dt` segundos en pasos fijos. */
export function moverCestaDurante(c: Cesta, control: Control, dt: number): void {
  let resto = Math.max(0, dt);
  while (resto > 1e-9) {
    const h = Math.min(AJUSTES.paso, resto);
    resto -= h;
    moverCesta(c, control, h);
  }
}

export const PENDIENTE = 0;
export const ATRAPADA = 1;
export const PASADA = 2;

export interface Partida {
  readonly plan: readonly Caida[];
  /** Segundos de partida. */
  t: number;
  /** Estrellas en el marcador (0–meta). */
  estrellas: number;
  readonly cesta: Cesta;
  /** Próxima caída por resolver (el plan va ordenado por llegada). */
  proxima: number;
  /** PENDIENTE, ATRAPADA o PASADA por caída. */
  readonly destino: number[];
  /** Se llegó a la meta. */
  completa: boolean;
}

export type Suceso =
  | { tipo: 'estrella'; indice: number; cesta: number }
  | { tipo: 'plaf'; indice: number; cesta: number; resta: boolean }
  | { tipo: 'meta' };

export function crearPartida(plan: readonly Caida[]): Partida {
  return { plan, t: 0, estrellas: 0, cesta: { x: 0.5, v: 0 }, proxima: 0, destino: plan.map(() => PENDIENTE), completa: false };
}

/**
 * Avanza la partida `dt` segundos en pasos fijos. Cada pieza se resuelve al cruzar la boca,
 * con la posición de la cesta interpolada en ese instante exacto.
 */
export function avanzarPartida(p: Partida, dt: number, control: Control): Suceso[] {
  const sucesos: Suceso[] = [];
  let resto = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  while (resto > 1e-9 && !p.completa) {
    const h = Math.min(AJUSTES.paso, resto);
    resto -= h;
    const x0 = p.cesta.x;
    const t0 = p.t;
    moverCesta(p.cesta, control, h);
    p.t = t0 + h;
    while (p.proxima < p.plan.length && !p.completa) {
      const c = p.plan[p.proxima] as Caida;
      if (c.llegada > p.t) break;
      const f = acotar((c.llegada - t0) / h, 0, 1);
      const xc = x0 + (p.cesta.x - x0) * f;
      const i = p.proxima;
      p.proxima++;
      if (!atrapa(c, xc)) {
        p.destino[i] = PASADA;
        continue;
      }
      p.destino[i] = ATRAPADA;
      if (c.tipo === 'estrella') {
        p.estrellas = Math.min(AJUSTES.meta, p.estrellas + 1);
        sucesos.push({ tipo: 'estrella', indice: i, cesta: xc });
        if (p.estrellas >= AJUSTES.meta) {
          p.completa = true;
          sucesos.push({ tipo: 'meta' });
        }
      } else {
        const resta = p.estrellas > 0;
        if (resta) p.estrellas--;
        sucesos.push({ tipo: 'plaf', indice: i, cesta: xc, resta });
      }
    }
  }
  return sucesos;
}

/** Progreso vertical de una pieza: 0 al asomar, 1 en la boca de la cesta. */
export function progresoCaida(c: Caida, t: number): number {
  return (t - (c.llegada - c.caida)) / c.caida;
}

/** Sentido de una tecla: −1 izquierda (flecha o A), +1 derecha (flecha o D), 0 cualquier otra. */
export function ladoDeTecla(e: { key: string; code?: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }): -1 | 0 | 1 {
  if (e.ctrlKey || e.altKey || e.metaKey) return 0;
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'Left' || k === 'a' || k === 'A' || e.code === 'KeyA') return -1;
  if (k === 'ArrowRight' || k === 'Right' || k === 'd' || k === 'D' || e.code === 'KeyD') return 1;
  return 0;
}

// ───────────────────────── Composición ─────────────────────────

export interface Maqueta {
  ancho: number;
  alto: number;
  /** Cartela del marcador, arriba. */
  marcador: Rect;
  /** Viñeta de juego. */
  vineta: Rect;
  /** Interior de la viñeta (recorte y ancho útil). */
  util: Rect;
  grosor: number;
  /** Lado de una pieza que cae y de una estrella del marcador. */
  lado: number;
  ladoMarca: number;
  cestaAncho: number;
  cestaAlto: number;
  /** Línea de captura (boca de la cesta), centro de una pieza al asomar, suelo. */
  yBoca: number;
  yAsoma: number;
  suelo: number;
  /** Paso de la trama del cielo. */
  pasoTrama: number;
}

/** Composición para un lienzo de `ancho` × `alto` px CSS (pensada para 300×400 … 640×480). */
export function maquetar(ancho: number, alto: number): Maqueta {
  const W = Math.max(160, ancho);
  const H = Math.max(200, alto);
  const m = acotar(Math.round(Math.min(W, H) * 0.024), 6, 12);
  const altoMarca = acotar(Math.round(H * 0.1), 36, 50);
  const marcador: Rect = { x: m, y: m, w: W - 2 * m, h: altoMarca };
  const arriba = m + altoMarca + Math.max(7, Math.round(m * 0.9));
  const vin: Rect = { x: m, y: arriba, w: W - 2 * m, h: H - arriba - m };
  const grosor = W < 420 ? 3.5 : 4;
  const borde = Math.ceil(grosor + 2);
  const util: Rect = { x: vin.x + borde, y: vin.y + borde, w: vin.w - 2 * borde, h: vin.h - 2 * borde };
  const lado = acotar(Math.min(util.w * 0.125, util.h * 0.14), 24, 60);
  const cestaAncho = util.w * AJUSTES.anchoCesta;
  const cestaAlto = Math.min(cestaAncho * 0.56, util.h * 0.17);
  const suelo = util.y + util.h - Math.max(8, util.h * 0.05);
  const yBoca = suelo - cestaAlto;
  const yAsoma = util.y - lado * 0.62;
  const ladoMarca = Math.min(altoMarca * 0.74, ((marcador.w - 20) / AJUSTES.meta) * 0.84);
  const pasoTrama = acotar(W * 0.0125, 5.5, 7.5);
  return { ancho: W, alto: H, marcador, vineta: vin, util, grosor, lado, ladoMarca, cestaAncho, cestaAlto, yBoca, yAsoma, suelo, pasoTrama };
}

// ───────────────────────── Dibujo ─────────────────────────

interface Colores {
  cian: string;
  amarillo: string;
  rojo: string;
  papel: string;
}

function coloresDe(tema: TemaLienzo): Colores {
  const p = tema.paleta;
  return { cian: p[0] ?? tema.linea, amarillo: p[1] ?? tema.acento, rojo: p[2] ?? tema.error, papel: tema.superficieAlta };
}

/** Contorno cerrado y suave por los puntos medios. */
function curvaCerrada(p: Path2D, pts: ReadonlyArray<readonly [number, number]>): void {
  const n = pts.length;
  if (n < 3) return;
  const [ax, ay] = pts[n - 1] as readonly [number, number];
  const [bx, by] = pts[0] as readonly [number, number];
  p.moveTo((ax + bx) / 2, (ay + by) / 2);
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i] as readonly [number, number];
    const [x2, y2] = pts[(i + 1) % n] as readonly [number, number];
    p.quadraticCurveTo(x, y, (x + x2) / 2, (y + y2) / 2);
  }
  p.closePath();
}

/**
 * Borrón de tinta: cuerpo redondo e irregular con lóbulos de salpicadura y gotas sueltas
 * (todo redondeado: ninguna punta que recuerde a una estrella). Coordenadas locales;
 * `estela` añade dos gotas detrás, al caer. Todos los subtrazos giran en el mismo sentido.
 */
function siluetaMancha(R: number, semilla: number, estela: boolean): Path2D {
  const az = pulso(semilla * 59 + 3);
  const n = 18;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (az() * 2 - 1) * 0.08;
    const r = R * (0.86 + az() * 0.14);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const p = new Path2D();
  curvaCerrada(p, pts);
  const gota = (x: number, y: number, r: number): void => {
    p.moveTo(x + r, y);
    p.arc(x, y, r, 0, TAU);
  };
  // lóbulos a ángulos irregulares, separados al menos ~70°
  let a = az() * TAU;
  const lobulos = 3 + Math.floor(az() * 2);
  for (let i = 0; i < lobulos; i++) {
    const d = R * (0.86 + az() * 0.16);
    gota(Math.cos(a) * d, Math.sin(a) * d, R * (0.26 + az() * 0.12));
    if (i < 2) {
      const s = R * (1.6 + az() * 0.25);
      gota(Math.cos(a + 0.12) * s, Math.sin(a + 0.12) * s, R * (0.1 + az() * 0.06));
    }
    a += TAU / lobulos + (az() * 2 - 1) * 0.35;
  }
  if (estela) {
    const s = az() < 0.5 ? -1 : 1;
    gota(s * R * 0.3, -R * 1.62, R * 0.12);
    gota(-s * R * 0.05, -R * 2.12, R * 0.08);
  }
  return p;
}

/** Mancha de tinta que cae, centrada en (x, y). */
function dibujarMancha(ctx: CanvasRenderingContext2D, tema: TemaLienzo, col: Colores, x: number, y: number, lado: number, semilla: number, estela: boolean): void {
  const R = lado * 0.45;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = tema.tinta;
  ctx.fill(siluetaMancha(R, semilla, estela));
  // brillo de tinta húmeda: papel plano, no un resplandor
  const b = new Path2D();
  b.ellipse(-R * 0.34, -R * 0.36, R * 0.2, R * 0.1, -0.7, 0, TAU);
  b.moveTo(-R * 0.02 + R * 0.06, -R * 0.52);
  b.arc(-R * 0.02, -R * 0.52, R * 0.06, 0, TAU);
  ctx.fillStyle = col.papel;
  ctx.fill(b);
  ctx.restore();
}

/** Velocidad de giro fija por pieza (rad/s). */
function giroDe(semilla: number): number {
  const az = pulso(semilla * 41 + 9);
  return (az() < 0.5 ? -1 : 1) * (0.5 + az() * 0.6);
}

/** Estrella que cae con su estela de dos o tres trazos. */
function dibujarEstrella(
  ctx: CanvasRenderingContext2D,
  tema: TemaLienzo,
  col: Colores,
  x: number,
  y: number,
  lado: number,
  giro: number,
  semilla: number,
  estela: boolean,
): void {
  if (estela) {
    const az = pulso(semilla * 37 + 11);
    const n = 2 + (semilla % 2);
    for (let i = 0; i < n; i++) {
      const dx = (i - (n - 1) / 2) * lado * 0.27 + (az() * 2 - 1) * lado * 0.04;
      const pie = y - lado * (0.5 + az() * 0.1) - (i === (n - 1) / 2 ? lado * 0.08 : 0);
      const largo = lado * (0.42 + az() * 0.38);
      pincelada(ctx, tema, x + dx, pie - largo, x + dx, pie, {
        grosor: acotar(lado * 0.055, 1.3, 2.8),
        semilla: semilla * 5 + i,
      });
    }
  }
  ctx.save();
  ctx.translate(x, y);
  if (giro) ctx.rotate(giro);
  figura(ctx, tema, 'estrella', 0, 0, lado, { color: col.amarillo, semilla });
  ctx.restore();
}

/** Cesta de mimbre a tinta con la boca centrada en (cx, yBoca). `manchada` 0–1 pinta un borrón reciente. */
function dibujarCesta(ctx: CanvasRenderingContext2D, tema: TemaLienzo, col: Colores, m: Maqueta, cx: number, manchada: number): void {
  const w = m.cestaAncho;
  const h = m.cestaAlto;
  const g = acotar(w * 0.034, 2, 3.6);
  const xt = w * 0.47;
  const xb = w * 0.35;
  const r = Math.min(h * 0.3, w * 0.07);
  ctx.save();
  ctx.translate(cx, m.yBoca);
  // sombra impresa (dura, de puntos) sobre el suelo
  const sombra = new Path2D();
  const sy = m.suelo - m.yBoca + Math.max(1.5, h * 0.05);
  sombra.ellipse(0, sy, w * 0.44, Math.max(2.5, h * 0.12), 0, 0, TAU);
  ctx.fillStyle = tramaPuntos(ctx, tema.tinta, 3.2, 0.7);
  ctx.fill(sombra);
  // cuerpo: papel, plancha amarilla y trama roja fuera de registro (naranja de mimbre)
  const cuerpo = new Path2D();
  cuerpo.moveTo(-xt, 0);
  cuerpo.lineTo(xt, 0);
  cuerpo.lineTo(xb, h - r);
  cuerpo.quadraticCurveTo(xb, h, xb - r, h);
  cuerpo.lineTo(-xb + r, h);
  cuerpo.quadraticCurveTo(-xb, h, -xb, h - r);
  cuerpo.closePath();
  ctx.fillStyle = texturaPapel(ctx, tema.superficie);
  ctx.fill(cuerpo);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.translate(1.2, 1.2);
  ctx.fillStyle = col.amarillo;
  ctx.fill(cuerpo);
  ctx.translate(-1.8, 0.4);
  ctx.fillStyle = tramaPuntos(ctx, col.rojo, acotar(w * 0.05, 3.2, 5.5), 0.62);
  ctx.fill(cuerpo);
  ctx.restore();
  // mimbre: tiras verticales y dos pasadas horizontales, recortadas al cuerpo
  ctx.save();
  ctx.clip(cuerpo);
  const finas = acotar(g * 0.5, 1, 1.8);
  const tiras = w < 100 ? 3 : 5;
  for (let j = 0; j < tiras; j++) {
    const k = (j + 1) / (tiras + 1) * 2 - 1;
    pincelada(ctx, tema, k * xt * 0.98, h * 0.12, k * xb * 0.98, h + 2, { grosor: finas, semilla: 300 + j });
  }
  for (const [k, s] of [[0.42, 311], [0.74, 312]] as const) {
    const ancho = xt + (xb - xt) * k;
    pincelada(ctx, tema, -ancho - 2, h * k, ancho + 2, h * k + 0.5, { grosor: finas, semilla: s });
  }
  if (manchada > 0) {
    ctx.fillStyle = tema.tinta;
    ctx.save();
    ctx.translate(w * 0.06, h * 0.55);
    ctx.fill(siluetaMancha(h * 0.32 * (0.6 + 0.4 * manchada), 77, false));
    ctx.restore();
  }
  ctx.restore();
  // contorno a pincel
  pincelada(ctx, tema, -xt, 0, -xb, h - r * 0.4, { grosor: g, semilla: 321 });
  pincelada(ctx, tema, xt, 0, xb, h - r * 0.4, { grosor: g, semilla: 322 });
  pincelada(ctx, tema, -xb + r * 0.2, h, xb - r * 0.2, h, { grosor: g, semilla: 323 });
  // borde de la boca: una cartela roja
  const altoBorde = Math.max(6, h * 0.26);
  cartela(ctx, tema, { x: -w * 0.53, y: -altoBorde * 0.55, w: w * 1.06, h: altoBorde }, {
    relleno: col.rojo,
    grosor: acotar(g * 0.85, 1.8, 3),
    semilla: 324,
    registro: { dx: 1, dy: 1 },
  });
  ctx.restore();
}

/** Tamaño de rótulo para que `texto` quepa en `anchoMax`. */
function tamanoRotulo(ctx: CanvasRenderingContext2D, texto: string, familia: string, anchoMax: number, max: number): number {
  ctx.save();
  ctx.font = fuente(400, 100, familia);
  const w = ctx.measureText(texto).width;
  ctx.restore();
  return w > 0 ? Math.min(max, (anchoMax / w) * 100) : max;
}

/** Recorta al rectángulo dado (dentro de un save/restore del llamador). */
function recortar(ctx: CanvasRenderingContext2D, r: Rect): void {
  const p = new Path2D();
  p.rect(r.x, r.y, r.w, r.h);
  ctx.clip(p);
}

// ───────────────────────── Montaje ─────────────────────────

type Fase = 'preparando' | 'ya' | 'jugando' | 'ganado' | 'agotado';

interface Efecto {
  tipo: 'zas' | 'plaf';
  edad: number;
  /** Desplazamiento respecto al centro de la cesta (fracción del ancho útil): el efecto viaja con ella. */
  dx: number;
  semilla: number;
}

/** Animación de una estrella del marcador: gana (salta) o pierde (tiembla y se emborrona). */
interface AnimMarca {
  edad: number;
  gana: boolean;
}

const DURACION_YA = 0.5;
const DURACION_ZAS = 0.36;
const DURACION_PLAF = 0.75;
const DURACION_MARCA = 0.45;
const ESPERA_BIEN_MS = 800;
const ESPERA_TIEMPO_MS = 900;

/** Estado visible para pruebas y demos (solo lectura). */
export interface SondaAtrapar {
  fase: Fase;
  t: number;
  estrellas: number;
  cestaX: number;
  capturas: number;
  plafs: number;
  terminado: boolean;
  enElAire: Array<{ indice: number; tipo: TipoCaida; x: number; u: number }>;
  plan: readonly Caida[];
  maqueta: Maqueta;
}

export function montarAtrapar(contexto: ContextoReto): RetoMontado {
  const reto = montarAtraparConSonda(contexto);
  return { destruir: () => reto.destruir() };
}

/** Igual que `montarAtrapar`, con una sonda de estado para pruebas y demos. */
export function montarAtraparConSonda(contexto: ContextoReto): RetoMontado & { sonda(): SondaAtrapar } {
  const { lienzo, tema } = contexto;
  const col = coloresDe(tema);
  const reducido = movimientoReducido();
  const plan = planificarCaidas(contexto.azar);
  const partida = crearPartida(plan);

  let fase: Fase = 'preparando';
  let destruido = false;
  let terminado = false;
  let edadYa = 0;
  let edadFinal = 0;
  let sacudida = -1;
  let manchada = 0;
  let capturas = 0;
  let plafs = 0;
  const efectos: Efecto[] = [];
  const marcas: Array<AnimMarca | null> = new Array<AnimMarca | null>(AJUSTES.meta).fill(null);
  const temporizadores = new Set<ReturnType<typeof setTimeout>>();
  let ciclo: { detener(): void } | null = null;

  // Entrada: el puntero fija un objetivo; el teclado empuja.
  let modo: 'puntero' | 'teclado' | 'quieto' = 'quieto';
  let objetivo = 0.5;
  let izquierda = false;
  let derecha = false;

  let maq = maquetar(320, 400);
  let lista = false;
  const superficie = prepararSuperficie(lienzo, (s) => {
    maq = maquetar(s.ancho, s.alto);
    if (lista && !destruido) pintar(s);
  });
  maq = maquetar(superficie.ancho, superficie.alto);
  lista = true;
  pintar(superficie); // papel de inmediato (y precalienta tramas y teselas)

  const apuntar = (px: number): void => {
    modo = 'puntero';
    objetivo = (px - maq.util.x) / Math.max(1, maq.util.w);
  };
  const puntero = escucharPuntero(lienzo, {
    abajo: (p) => apuntar(p.x),
    mover: (p) => apuntar(p.x),
  });
  const teclado = escucharTeclado(lienzo, (e) => {
    const lado = ladoDeTecla(e);
    if (lado === 0) return false;
    modo = 'teclado';
    if (lado < 0) izquierda = true;
    else derecha = true;
    return true;
  });
  const sueltas = new AbortController();
  lienzo.addEventListener('keyup', (e) => {
    const lado = ladoDeTecla({ key: e.key, code: e.code });
    if (lado < 0) izquierda = false;
    else if (lado > 0) derecha = false;
  }, { signal: sueltas.signal });
  lienzo.addEventListener('blur', () => {
    izquierda = false;
    derecha = false;
  }, { signal: sueltas.signal });

  const control = (): Control => {
    if (modo === 'puntero') return { tipo: 'puntero', x: objetivo };
    if (modo === 'teclado') return { tipo: 'teclado', dir: (derecha ? 1 : 0) - (izquierda ? 1 : 0) };
    return { tipo: 'quieto' };
  };

  const programar = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => {
      temporizadores.delete(id);
      fn();
    }, ms);
    temporizadores.add(id);
  };

  const terminar = (resultado: ResultadoReto): void => {
    if (terminado || destruido) return;
    terminado = true;
    ciclo?.detener();
    ciclo = null;
    contexto.alTerminar(resultado);
  };

  const alAgotarse = (): void => {
    if (destruido || fase !== 'jugando') return;
    fase = 'agotado';
    edadFinal = 0;
    programar(() => terminar({ superado: false, motivo: 'tiempo' }), ESPERA_TIEMPO_MS);
  };

  const atender = (s: Suceso): void => {
    if (s.tipo === 'estrella') {
      capturas++;
      const c = plan[s.indice] as Caida;
      const media = AJUSTES.anchoCesta * 0.36;
      efectos.push({ tipo: 'zas', edad: 0, dx: acotar(c.x - s.cesta, -media, media), semilla: c.semilla });
      marcas[partida.estrellas - 1] = { edad: 0, gana: true };
    } else if (s.tipo === 'plaf') {
      plafs++;
      const c = plan[s.indice] as Caida;
      efectos.push({ tipo: 'plaf', edad: 0, dx: acotar(c.x - s.cesta, -0.06, 0.06), semilla: c.semilla });
      if (s.resta) marcas[partida.estrellas] = { edad: 0, gana: false };
      sacudida = 0;
      manchada = 1;
    } else {
      fase = 'ganado';
      edadFinal = 0;
      contexto.cronometro.detener();
      programar(() => terminar({ superado: true }), ESPERA_BIEN_MS);
    }
  };

  function paso(dt: number): void {
    if (destruido) return;
    const ctrl = control();
    if (fase === 'ya') {
      moverCestaDurante(partida.cesta, ctrl, dt);
      edadYa += dt;
      if (edadYa >= DURACION_YA) {
        fase = 'jugando';
        contexto.cronometro.iniciar(FICHA.segundos, alAgotarse);
      }
    } else if (fase === 'jugando') {
      for (const s of avanzarPartida(partida, dt, ctrl)) atender(s);
    } else if (fase === 'ganado' || fase === 'agotado') {
      edadFinal += dt;
    }
    for (let i = efectos.length - 1; i >= 0; i--) {
      const ef = efectos[i] as Efecto;
      ef.edad += dt;
      if (ef.edad >= (ef.tipo === 'zas' ? DURACION_ZAS : DURACION_PLAF)) efectos.splice(i, 1);
    }
    for (let i = 0; i < marcas.length; i++) {
      const a = marcas[i];
      if (!a) continue;
      a.edad += dt;
      if (a.edad >= DURACION_MARCA) marcas[i] = null;
    }
    if (sacudida >= 0) {
      sacudida += dt;
      if (sacudida > 0.3) sacudida = -1;
    }
    if (manchada > 0) manchada = Math.max(0, manchada - dt / 1.2);
    pintar(superficie);
  }

  function pintar(s: Superficie): void {
    const ctx = s.ctx;
    const m = maq;
    pintarPapel(ctx, tema, s.ancho, s.alto);
    // Viñeta de juego: cielo en trama cian.
    vineta(ctx, tema, m.vineta, {
      relleno: tema.superficie,
      trama: tramaPuntos(ctx, col.cian, m.pasoTrama, 0.5),
      semilla: 7,
      grosor: m.grosor,
    });
    ctx.save();
    recortar(ctx, m.util);
    if (sacudida >= 0 && !reducido) {
      const a = Math.max(0, 1 - sacudida / 0.3);
      ctx.translate(Math.sin(sacudida * 70) * 3.2 * a, Math.cos(sacudida * 55) * 1.2 * a);
    }
    pintarPiezas(ctx, m);
    const cx = m.util.x + partida.cesta.x * m.util.w;
    dibujarCesta(ctx, tema, col, m, cx, manchada);
    for (const ef of efectos) {
      if (ef.tipo === 'zas') pintarZas(ctx, m, ef);
      else pintarPlaf(ctx, m, ef);
    }
    ctx.restore();
    vineta(ctx, tema, m.vineta, { relleno: null, semilla: 7, grosor: m.grosor }); // el borde, encima de todo
    if (fase === 'ya' || fase === 'preparando') pintarYa(ctx, m);
    else if (fase === 'ganado') pintarFinal(ctx, m, true);
    else if (fase === 'agotado') pintarFinal(ctx, m, false);
    pintarMarcador(ctx, m);
  }

  function pintarPiezas(ctx: CanvasRenderingContext2D, m: Maqueta): void {
    const recorrido = m.yBoca - m.yAsoma;
    const yFuera = m.util.y + m.util.h + m.lado;
    for (let i = 0; i < plan.length; i++) {
      const c = plan[i] as Caida;
      if (partida.destino[i] === ATRAPADA) continue;
      const u = progresoCaida(c, partida.t);
      if (u < 0) break; // el plan nace en orden: las siguientes aún no asoman
      const y = m.yAsoma + u * recorrido;
      if (y > yFuera) continue;
      const x = m.util.x + c.x * m.util.w;
      if (c.tipo === 'estrella') {
        const giro = reducido ? 0 : giroDe(c.semilla) * (partida.t - (c.llegada - c.caida));
        dibujarEstrella(ctx, tema, col, x, y, m.lado, giro, c.semilla, !reducido);
      } else {
        dibujarMancha(ctx, tema, col, x, y, m.lado, c.semilla, !reducido);
      }
    }
  }

  function pintarZas(ctx: CanvasRenderingContext2D, m: Maqueta, ef: Efecto): void {
    const p = ef.edad / DURACION_ZAS;
    const k = reducido ? 1 : 0.5 + 0.5 * salidaExpo(Math.min(1, p * 2.4));
    const R = m.lado * 0.72 * k;
    const cx = m.util.x + (partida.cesta.x + ef.dx) * m.util.w;
    const cy = m.yBoca - m.lado * 0.16;
    ctx.save();
    recortar(ctx, { x: m.util.x, y: m.util.y, w: m.util.w, h: m.yBoca - m.util.y });
    lineasCineticas(ctx, tema, cx, cy, R * 1.05, R * 1.95, 12, ef.semilla, { grosor: acotar(m.lado * 0.04, 1.1, 2.2) });
    ctx.restore();
    // destello de papel con trama amarilla: no se confunde con la estrella
    estallido(ctx, tema, cx, cy, R, {
      puntas: 10,
      profundidad: 0.4,
      relleno: col.papel,
      trama: tramaPuntos(ctx, col.amarillo, acotar(m.lado * 0.11, 3.2, 5), 0.7),
      grosor: acotar(m.lado * 0.06, 1.6, 2.8),
      semilla: ef.semilla,
      registro: null,
    });
  }

  function pintarPlaf(ctx: CanvasRenderingContext2D, m: Maqueta, ef: Efecto): void {
    const e = ef.edad;
    const R = Math.max(m.cestaAncho * 0.66, m.lado * 1.55, 50);
    const asp = 0.74;
    const cx = acotar(m.util.x + (partida.cesta.x + ef.dx) * m.util.w, m.util.x + R + 4, m.util.x + m.util.w - R - 4);
    const cy = Math.max(m.util.y + R * asp + 4, m.yBoca - R * asp * 0.8);
    const k = reducido ? 1 : 0.6 + 0.4 * salidaExpo(Math.min(1, e / 0.12));
    // salpicadura: gotas que saltan y caen
    const az = pulso(ef.semilla * 13 + 1);
    const tv = reducido ? 0.22 : 0.08 + e;
    ctx.save();
    ctx.fillStyle = tema.tinta;
    for (let j = 0; j < 7; j++) {
      const a = -Math.PI / 2 + (j - 3) * 0.5 + (az() * 2 - 1) * 0.16;
      const v = R * (2.2 + az() * 1.4);
      ctx.save();
      ctx.translate(cx + Math.cos(a) * v * tv, cy + Math.sin(a) * R * asp * 2.6 * tv + 0.5 * R * 8 * tv * tv);
      ctx.fill(siluetaMancha(R * (0.06 + az() * 0.05), 90 + j, false));
      ctx.restore();
    }
    ctx.restore();
    estallido(ctx, tema, cx, cy, R * k, {
      puntas: 12,
      profundidad: 0.4,
      aspecto: asp,
      relleno: tema.tinta,
      grosor: 2.5,
      semilla: ef.semilla,
    });
    const tam = tamanoRotulo(ctx, '¡PLAF!', tema.fuenteTitulo, R * 1.36 * k, R * 0.56 * k);
    rotulo(ctx, tema, '¡PLAF!', cx, cy + tam * 0.04, tam, { color: col.papel, registro: col.rojo, giro: -0.1, semilla: ef.semilla });
  }

  function pintarYa(ctx: CanvasRenderingContext2D, m: Maqueta): void {
    if (fase === 'preparando') return;
    const { cx, cy, alto, cielo } = bandaCielo(m);
    const R = Math.min(m.util.w * 0.3, alto * 0.8);
    const k = reducido ? 1 : 0.55 + 0.45 * salidaExpo(Math.min(1, edadYa / 0.16));
    ctx.save();
    recortar(ctx, cielo);
    lineasCineticas(ctx, tema, cx, cy, R * 1.02 * k, R * 1.75, 20, 4);
    ctx.restore();
    estallido(ctx, tema, cx, cy, R * k, { puntas: 12, profundidad: 0.3, relleno: col.amarillo, semilla: 5, grosor: 3.5 });
    const tam = tamanoRotulo(ctx, '¡YA!', tema.fuenteTitulo, R * 1.05 * k, R * 0.62 * k);
    rotulo(ctx, tema, '¡YA!', cx, cy, tam, { registro: col.rojo, giro: -0.06 });
  }

  /** Zona del cielo entre el borde de arriba y la boca de la cesta: ahí van las ráfagas grandes. */
  function bandaCielo(m: Maqueta): { cx: number; cy: number; alto: number; cielo: Rect } {
    const arriba = m.util.y + 6;
    const abajo = m.yBoca - m.cestaAlto * 0.3 - 6;
    return {
      cx: m.util.x + m.util.w / 2,
      cy: (arriba + abajo) / 2,
      alto: (abajo - arriba) / 2,
      cielo: { x: m.util.x, y: m.util.y, w: m.util.w, h: abajo + 4 - m.util.y },
    };
  }

  function pintarFinal(ctx: CanvasRenderingContext2D, m: Maqueta, gano: boolean): void {
    const u = m.util;
    const { cx, cy, alto, cielo } = bandaCielo(m);
    const k = reducido ? 1 : 0.5 + 0.5 * salidaExpo(Math.min(1, edadFinal / 0.2));
    if (gano) {
      const R = Math.min(u.w * 0.4, alto * 0.98);
      ctx.save();
      recortar(ctx, cielo);
      lineasCineticas(ctx, tema, cx, cy, R * 0.98 * k, R * 1.9, 30, 8);
      ctx.restore();
      estallido(ctx, tema, cx, cy, R * k, {
        puntas: 16,
        profundidad: 0.32,
        relleno: col.amarillo,
        trama: tramaPuntos(ctx, col.rojo, 6, 0.5),
        semilla: 8,
        grosor: 4,
      });
      const tam = tamanoRotulo(ctx, '¡BIEN!', tema.fuenteTitulo, R * 1.22 * k, R * 0.5 * k);
      rotulo(ctx, tema, '¡BIEN!', cx, cy, tam, { registro: col.cian, contorno: col.papel, giro: -0.07 });
    } else {
      const asp = 0.66;
      const R = Math.min(u.w * 0.46, (alto * 0.98) / asp);
      estallido(ctx, tema, cx, cy, R * k, {
        puntas: 18,
        profundidad: 0.26,
        aspecto: asp,
        relleno: col.rojo,
        semilla: 9,
        grosor: 4,
      });
      const tam = tamanoRotulo(ctx, '¡TIEMPO!', tema.fuenteTitulo, R * 1.28 * k, R * 0.36 * k);
      rotulo(ctx, tema, '¡TIEMPO!', cx, cy, tam, {
        color: col.papel,
        contorno: tema.tinta,
        grosorContorno: Math.max(3, tam * 0.16),
        registro: null,
        giro: -0.05,
      });
    }
  }

  function pintarMarcador(ctx: CanvasRenderingContext2D, m: Maqueta): void {
    const r = m.marcador;
    cartela(ctx, tema, r, { relleno: col.papel, semilla: 3, grosor: 3 });
    const paso = (r.w - 20) / AJUSTES.meta;
    const cy = r.y + r.h / 2 + 0.5;
    for (let i = 0; i < AJUSTES.meta; i++) {
      const cx = r.x + 10 + paso * (i + 0.5);
      const a = marcas[i];
      if (i < partida.estrellas) {
        let k = 1;
        if (a && a.gana && !reducido) k = 1 + 0.3 * (1 - salidaExpo(a.edad / DURACION_MARCA));
        figura(ctx, tema, 'estrella', cx, cy, m.ladoMarca * k, { color: col.amarillo, semilla: 30 + i, registro: null });
      } else {
        let dx = 0;
        if (a && !a.gana && !reducido) dx = Math.sin(a.edad * 60) * 2.5 * (1 - a.edad / DURACION_MARCA);
        figura(ctx, tema, 'estrella', cx + dx, cy, m.ladoMarca, { lapiz: true, semilla: 30 + i });
        if (a && !a.gana) {
          ctx.save();
          ctx.translate(cx + m.ladoMarca * 0.12, cy + m.ladoMarca * 0.05);
          ctx.fillStyle = tema.tinta;
          ctx.fill(siluetaMancha(m.ladoMarca * 0.2, 60 + i, false));
          ctx.restore();
        }
      }
    }
  }

  void (async (): Promise<void> => {
    await esperarFuentes(tema);
    if (destruido) return;
    contexto.anunciar('Mueve la cesta y atrapa 8 estrellas');
    fase = 'ya';
    edadYa = 0;
    pintar(superficie);
    ciclo = bucle((dt) => paso(dt));
  })();

  return {
    destruir(): void {
      if (destruido) return;
      destruido = true;
      ciclo?.detener();
      ciclo = null;
      for (const id of temporizadores) clearTimeout(id);
      temporizadores.clear();
      puntero.liberar();
      teclado.liberar();
      sueltas.abort();
      superficie.liberar();
    },
    sonda(): SondaAtrapar {
      const enElAire: SondaAtrapar['enElAire'] = [];
      plan.forEach((c, i) => {
        const u = progresoCaida(c, partida.t);
        if (partida.destino[i] !== ATRAPADA && u >= 0 && u <= 1.3) enElAire.push({ indice: i, tipo: c.tipo, x: c.x, u });
      });
      return {
        fase,
        t: partida.t,
        estrellas: partida.estrellas,
        cestaX: partida.cesta.x,
        capturas,
        plafs,
        terminado,
        enElAire,
        plan,
        maqueta: maq,
      };
    },
  };
}
