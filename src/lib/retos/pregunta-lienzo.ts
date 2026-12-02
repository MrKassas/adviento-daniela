/**
 * Reto de PREGUNTA de opción múltiple, pintado entero en <canvas> con la tinta de
 * «La página dominical»: una cartela con el tema, el enunciado en un bocadillo y
 * cuatro cartelas A–D como teclas. El enunciado y las opciones solo existen como
 * píxeles: nunca se escriben en el DOM ni se anuncian.
 */
import type { ContextoReto, Pregunta, ResultadoReto, RetoMontado, TemaLienzo } from '../tipos';
import type { PunteroLienzo, Rect, Superficie, TextoAjustado } from './lienzo';
import {
  acotar,
  ajustarTexto,
  bucle,
  dentro,
  entradaSalida,
  escucharPuntero,
  escucharTeclado,
  esperarFuentes,
  fuente,
  mezclar,
  movimientoReducido,
  pintarTexto,
  prepararSuperficie,
  salidaExpo,
} from './lienzo';
import type { Figura } from './tinta';
import {
  bocadillo,
  cartela,
  estallido,
  figura,
  lineasCineticas,
  marcaAcierto,
  marcaFallo,
  pincelada,
  pintarPapel,
  rotulo,
  tramaPuntos,
} from './tinta';

const LETRAS = ['A', 'B', 'C', 'D'] as const;

// ── Tiempos (ms) ──
const GLOBO_MS = 200;
const OPC_RETRASO_MS = 70;
const OPC_ESCALON_MS = 40;
const OPC_MS = 160;
/** Entrada completa: el bocadillo y las cuatro opciones escalonadas (~350 ms). */
const ENTRADA_MS = OPC_RETRASO_MS + 3 * OPC_ESCALON_MS + OPC_MS;
/** Lo que dura la animación de la reacción (marcas y estallidos). */
const REACCION_MS = 620;
const ESPERA_MS = { acierto: 800, fallo: 1100, tiempo: 900 } as const;

// ── Bocadillo ──
/** Exponente de la superelipse del bocadillo de tinta.ts: |x/rx|^Q + |y/ry|^Q = 1. */
const Q = 2.25;
/** Alto / ancho de los estallidos de ¡BIEN! y ¡UY!. */
const ASPECTO_REACCION = 0.74;
const INTERLINEA_GLOBO = 1.1;
const INTERLINEA_OPCION = 1.08;
const TAM_MIN_ENUNCIADO = 20;
const TAM_MAX_ENUNCIADO = 40;
const TAM_MIN_OPCION = 19;
/** Las opciones se rotulan al 85–100 % del enunciado. */
const PROPORCION_OPCION = 0.85;
/** Proporción máxima del bocadillo (ancho/alto y alto/ancho): más allá parece una salchicha. */
const GLOBO_ANCHO_MAX = 3;
const GLOBO_ALTO_MAX = 0.92;

/** Quien pregunta: un objeto genérico de la caja de tinta (sin caras ni motivos navideños). */
const HABLANTES: readonly { cual: Figura; plancha: 'cian' | 'amarillo' | 'rojo' }[] = [
  { cual: 'taza', plancha: 'cian' },
  { cual: 'sobre', plancha: 'amarillo' },
  { cual: 'paraguas', plancha: 'rojo' },
  { cual: 'nota', plancha: 'cian' },
  { cual: 'cometa', plancha: 'rojo' },
  { cual: 'luna', plancha: 'amarillo' },
];

type Fase = 'cargando' | 'entrada' | 'juego' | 'resuelto';
type Desenlace = 'acierto' | 'fallo' | 'tiempo';

interface Opcion {
  r: Rect;
  texto: TextoAjustado;
}

interface Reaccion {
  x: number;
  y: number;
  r: number;
  tam: number;
}

/** Bocadillo ajustado a su texto: el menor óvalo que lo contiene. */
interface Ajuste {
  texto: TextoAjustado;
  w: number;
  h: number;
}

/** Quien habla: centro y lado del cuadrado de la figura (lado 0 = nadie), y lo que asoma en el lienzo. */
interface Hablante {
  x: number;
  y: number;
  lado: number;
  caja: Rect;
}

/** Un reparto posible del papel libre: dónde va quien habla y dónde el bocadillo. */
interface Plan {
  tipo: 'lado' | 'esquina' | 'ninguno';
  area: Rect;
  /** Alineación del bocadillo en el área (0–1) cuando no la llena: hacia quien habla. */
  alinear: readonly [number, number];
  hablante: Hablante;
  /** Papel mínimo entre el bocadillo y quien habla. */
  holgura: number;
}

interface Composicion {
  ancho: number;
  rejilla: boolean;
  /** Borde superior del bloque de opciones. */
  arriba: number;
  altoBloque: number;
  hundir: number;
  grosor: number;
  casilla: number;
  reservaMarca: number;
  tamLetra: number;
  margenTexto: number;
  opciones: Opcion[];
  etiqueta: { r: Rect; texto: string; tam: number };
  globo: { r: Rect; cola: { x: number; y: number }; texto: TextoAjustado; grosor: number };
  hablante: Hablante;
  bien: Reaccion;
  uy: Reaccion;
  tiempo: { x: number; y: number; r: number; aspecto: number; tam: number };
}

interface Vista {
  relleno: string;
  trama: string | CanvasPattern | null;
  tinta: string;
  hundida: boolean;
  plana: boolean;
  foco: boolean;
  apagada: boolean;
  marca: 'acierto' | 'fallo' | 'discreta' | null;
}

/** Las tres planchas de proceso del tema (cian, amarillo, rojo), con respaldo. */
function planchas(tema: TemaLienzo): { cian: string; amarillo: string; rojo: string } {
  return {
    cian: tema.paleta[0] ?? tema.acento,
    amarillo: tema.paleta[1] ?? tema.superficieAlta,
    rojo: tema.paleta[2] ?? tema.error,
  };
}

/** Lo que se come el contorno del bocadillo por dentro: trazo y temblor de la línea. */
function holguraGlobo(w: number, h: number, grosor: number): number {
  const temblor = acotar((Math.min(w, h) / 2) * 0.03, 0.3, 4.5);
  return grosor + 2.4 * temblor;
}

/**
 * Busca el mayor tamaño de letra (y el número de líneas) con el que el enunciado cabe en
 * un bocadillo dentro de `area`, y devuelve el bocadillo ajustado al texto, como lo
 * haría un rotulista: bloque inscrito en la superelipse, proporción agradable. `acepta`
 * coloca cada candidato en la viñeta (o lo rechaza): se prueban del más agradable al menos.
 */
function ajustarGlobo<T>(
  ctx: CanvasRenderingContext2D,
  texto: string,
  familia: string,
  area: Rect,
  tamMax: number,
  tamMin: number,
  grosor: number,
  suelo: number,
  acepta: (aj: Ajuste) => T | null,
): { aj: Ajuste; colocado: T } | null {
  const hol = holguraGlobo(area.w, area.h, grosor);
  const rxMax = area.w / 2 - hol;
  const ryMax = area.h / 2 - hol;
  const objetivo = acotar(area.w / Math.max(1, area.h), 1.5, 2.4);
  const palabras = texto.split(/\s+/).filter(Boolean);
  /** Semiancho de la superelipse (rx, ry) a la distancia `y` del centro. */
  const semiancho = (y: number, rx: number, ry: number): number =>
    y >= ry ? 0 : rx * Math.pow(1 - Math.pow(y / ry, Q), 1 / Q);
  // Del tamaño mayor al menor, sin bajar de `suelo` (null si ni así cabe).
  for (let t = Math.round(tamMax); t >= suelo; t--) {
    const lh = t * INTERLINEA_GLOBO;
    const padX = t * 0.3;
    const padY = t * 0.1;
    ctx.font = fuente(400, t, familia);
    const total = ctx.measureText(palabras.join(' ')).width;
    const candidatos: { aj: Ajuste; puntos: number }[] = [];
    for (let n = 1; n <= 10; n++) {
      if ((n * lh) / 2 + padY >= ryMax) break;
      // Cada línea cabe a su altura en el óvalo: las del centro, más largas.
      const alturas = Array.from({ length: n }, (_, i) => Math.abs((i - (n - 1) / 2) * lh) + t * 0.55 + padY);
      const maximos = alturas.map((y) => 2 * (semiancho(y, rxMax, ryMax) - padX));
      if (maximos.some((a) => a < t)) continue;
      // Tope común que arranca en el reparto justo (total / n) y se va soltando; de los repartos
      // en n líneas se queda el que mejor llena el óvalo y no deja una palabra huérfana.
      for (const g of [1, 1.08, 1.18, 1.3, 1.45, 1.65, 2, Infinity]) {
        const tope = (total / n) * g;
        // Por debajo del tamaño mínimo, antes partir una cuenta que encoger más la letra.
        const lineas = partirEnForma(ctx, palabras, familia, t, maximos.map((a) => Math.min(a, tope)), t >= tamMin);
        if (!lineas) continue;
        if (lineas.length < n) break; // cabe en menos líneas: ese caso ya se probó con un n menor
        ctx.font = fuente(400, t, familia);
        const anchos = lineas.map((l) => ctx.measureText(l).width);
        const anchoBloque = Math.max(1, ...anchos);
        // Esquinas de cada línea: el óvalo final debe contenerlas todas.
        const esquinas = anchos.map((a, i): [number, number] => [a / 2 + padX, alturas[i] ?? 0]);
        const k = acotar((anchoBloque / 2 + padX) / ((n * lh) / 2 + padY), 0.8, 4);
        let ry = Math.max(...esquinas.map(([a, b]) => Math.pow(Math.pow(a / k, Q) + Math.pow(b, Q), 1 / Q)));
        let rx = k * ry;
        if (rx > rxMax) {
          rx = rxMax;
          ry = Math.max(...esquinas.map(([a, b]) => b / Math.pow(1 - Math.pow(Math.min(0.999, a / rx), Q), 1 / Q)));
        }
        if (ry > ryMax) {
          ry = ryMax;
          rx = Math.min(rxMax, Math.max(...esquinas.map(([a, b]) => a / Math.pow(1 - Math.pow(Math.min(0.999, b / ry), Q), 1 / Q))));
        }
        const w = 2 * (rx + hol);
        const h = 2 * (ry + hol);
        // Un bocadillo más alto que ancho parece un huevo: mejor letra algo menor (salvo en el mínimo).
        if (t > tamMin && h > w) continue;
        let puntos = Math.abs(Math.log(w / h / objetivo));
        // Una palabra suelta en la primera o la última línea queda pobre.
        if (n >= 2 && (anchos[n - 1] ?? 0) < anchoBloque * 0.3) puntos += 0.35;
        if (n >= 3 && (anchos[0] ?? 0) < anchoBloque * 0.3) puntos += 0.35;
        candidatos.push({ aj: { texto: { lineas, tamano: t, altoLinea: lh, alto: n * lh }, w, h }, puntos });
      }
    }
    candidatos.sort((a, b) => a.puntos - b.puntos);
    for (const c of candidatos) {
      const colocado = acepta(c.aj);
      if (colocado !== null) return { aj: c.aj, colocado };
    }
  }
  return null;
}

/**
 * Parte las palabras en líneas de ancho máximo distinto (una medida por línea), dejando el
 * corte de cada línea a `ajustarTexto`. Devuelve null si no caben enteras.
 */
function partirEnForma(
  ctx: CanvasRenderingContext2D,
  palabras: string[],
  familia: string,
  t: number,
  anchos: number[],
  pegar: boolean,
): string[] | null {
  const lineas: string[] = [];
  let i = 0;
  for (const ancho of anchos) {
    if (i >= palabras.length) break;
    const resto = palabras.slice(i).join(' ');
    const primera = ajustarTexto(ctx, resto, { familia, tamanoMax: t, tamanoMin: t, anchoMax: ancho }).lineas[0] ?? '';
    const cuantas = primera ? primera.split(' ').length : 0;
    // Si ni la primera palabra cabe, ajustarTexto la parte por letras: aquí eso no vale.
    if (cuantas === 0 || primera !== palabras.slice(i, i + cuantas).join(' ')) return null;
    let fin = i + cuantas;
    // Una cuenta («▢ − 27 = 45») no se parte por sus operadores: se retrocede al corte anterior.
    if (pegar) while (fin > i && fin < palabras.length && !sePuedeCortar(palabras, fin)) fin--;
    if (fin === i) return null;
    lineas.push(palabras.slice(i, fin).join(' '));
    i = fin;
  }
  return i >= palabras.length ? lineas : null;
}

const OPERADOR = /^[−\-–+×÷=·:<>≤≥]$/;

/**
 * ¿Se puede saltar de línea antes de la palabra `k`? No junto a un operador suelto, ni antes de
 * la última palabra (la última línea no se queda con una palabra viuda: «en 1995?» va junto).
 */
function sePuedeCortar(palabras: string[], k: number): boolean {
  if (palabras.length >= 4 && k === palabras.length - 1) return false;
  return !OPERADOR.test(palabras[k] ?? '') && !OPERADOR.test(palabras[k - 1] ?? '');
}

/**
 * Medidor con memoria para `componer`: al buscar el reparto se miden muchas veces las mismas
 * cadenas al mismo tamaño. Solo ofrece `font` y `measureText`, que es lo que usa ajustarTexto.
 */
function medidor(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
  const memo = new Map<string, number>();
  let pedida = ctx.font;
  let puesta = '';
  const m = {
    get font(): string {
      return pedida;
    },
    set font(v: string) {
      pedida = v;
    },
    measureText(s: string): TextMetrics {
      const clave = `${pedida}\u0001${s}`;
      let w = memo.get(clave);
      if (w === undefined) {
        if (puesta !== pedida) {
          ctx.font = pedida;
          puesta = pedida;
        }
        w = ctx.measureText(s).width;
        memo.set(clave, w);
      }
      return { width: w } as TextMetrics;
    },
  };
  return m as unknown as CanvasRenderingContext2D;
}

/**
 * Cuánto puede meterse una figura de ancho `wv` en la esquina de un óvalo `w` × `h` que llena su
 * caja, en vertical, sin tocarlo: la esquina de una superelipse es papel libre.
 */
function intrusion(wv: number, w: number, h: number): number {
  const u0 = 1 - wv / Math.max(1, w / 2);
  if (u0 <= 0) return 0;
  const v0 = Math.pow(1 - Math.pow(u0, Q), 1 / Q);
  return (1 - v0) * (h / 2) * 0.8;
}

const SIN_HABLANTE: Hablante = { x: 0, y: 0, lado: 0, caja: { x: 0, y: 0, w: 0, h: 0 } };

/** Composición completa para un lienzo de `W` × `H` px CSS. */
function componer(lienzoCtx: CanvasRenderingContext2D, tema: TemaLienzo, pregunta: Pregunta, W: number, H: number): Composicion {
  const ctx = medidor(lienzoCtx);
  const menor = Math.min(W, H);
  const m = Math.round(acotar(menor * 0.034, 10, 18));
  const hundir = 2;
  const hueco = Math.round(acotar(menor * 0.022, 7, 12));
  const grosor = menor < 360 ? 2.6 : 3;
  const horizontal = W > H * 1.08;
  const familia = tema.fuenteTexto;

  // ── Cartela de la etiqueta (arriba a la izquierda, como una cartela de narración)
  const textoEt = pregunta.etiqueta.trim() || 'Pregunta';
  const padEt = Math.round(acotar(menor * 0.03, 9, 14));
  const ajEt = ajustarTexto(ctx, textoEt, {
    familia: tema.fuenteMarca,
    tamanoMax: Math.round(acotar(menor * 0.052, 17, 22)),
    tamanoMin: 12,
    anchoMax: Math.max(20, W * 0.6 - 2 * padEt),
    maxLineas: 1,
  });
  const tamEt = ajEt.tamano;
  ctx.font = fuente(400, tamEt, tema.fuenteMarca);
  const wEt = Math.min(W - 2 * m, Math.ceil(ctx.measureText(textoEt).width + 2 * padEt));
  const hEt = Math.round(tamEt * 1.6);
  const rEt: Rect = { x: m, y: m, w: wEt, h: hEt };

  // ── Opciones: su letra va en la clase del enunciado, con un suelo por tamaño de lienzo
  // (21 px a 320, 26 px a 480) que solo se rompe si una opción larga no cabe en su línea.
  const pisoOpc = Math.round(acotar(21 + ((menor - 320) * 5) / 160, 21, 26));
  const geometria = (s: number): { tamLetra: number; casilla: number; margenTexto: number; reservaMarca: number; padV: number } => {
    // La letra A–D, menor que la respuesta: la respuesta manda en la cartela.
    const tamLetra = Math.round(s * 0.74);
    return {
      tamLetra,
      casilla: Math.round(tamLetra * 0.8 + 14),
      margenTexto: Math.round(acotar(s * 0.38, 8, 14)),
      reservaMarca: Math.round(acotar(s * 1.1, 26, 44)),
      padV: acotar(s * 0.32, 8, 14),
    };
  };
  const anchoTextoDe = (w: number, s: number): number => {
    const g = geometria(s);
    return Math.max(20, w - g.casilla - g.margenTexto - g.reservaMarca);
  };
  ctx.font = fuente(400, 100, familia);
  const ancho100 = Math.max(1, ...pregunta.opciones.map((o) => ctx.measureText(o).width)) / 100;
  // Un 3 % de margen: la medida a 100 px no escala exacta a todos los tamaños.
  const cabeEn = (w: number, s: number): boolean => ancho100 * s * 1.03 <= anchoTextoDe(w, s);
  const wCol = (W - 2 * m - hueco) / 2;
  // Rejilla 2 × 2 solo en apaisado y si todas caben holgadas en media anchura.
  const rejilla = horizontal && cabeEn(wCol, Math.max(pisoOpc + 2, 24));
  const wOpc = rejilla ? wCol : W - 2 * m;
  let sCabe = 12;
  for (let s = TAM_MAX_ENUNCIADO; s >= 12; s--) {
    if (cabeEn(wOpc, s)) {
      sCabe = s;
      break;
    }
  }
  // Lienzos muy estrechos: dos líneas por opción antes que letra diminuta.
  let lineasOpc = 1;
  if (sCabe < TAM_MIN_OPCION) {
    for (let s = 24; s >= 12; s--) {
      const anchoT = anchoTextoDe(wOpc, s);
      const caben = pregunta.opciones.every(
        (o) => ajustarTexto(ctx, o, { familia, tamanoMax: s, tamanoMin: s, anchoMax: anchoT }).lineas.length <= 2,
      );
      if (caben) {
        sCabe = s;
        lineasOpc = 2;
        break;
      }
    }
  }
  const sTope = Math.max(12, Math.min(sCabe, TAM_MAX_ENUNCIADO));
  const sPiso = Math.min(pisoOpc, sTope);
  const altoOpc = (s: number): number =>
    Math.max(48, Math.round(s * INTERLINEA_OPCION * lineasOpc + 2 * geometria(s).padV));
  const filas = rejilla ? 2 : 4;
  const bloque = (s: number): number => filas * altoOpc(s) + (filas - 1) * hueco;
  /** Tamaño de las opciones para un enunciado a `q` px: el 85 %, dentro de su suelo y de lo que cabe. */
  const opcionPara = (q: number): number => Math.min(sTope, Math.max(sPiso, Math.ceil(q * PROPORCION_OPCION)));

  // ── Quien habla y su bocadillo, en el papel que dejan la etiqueta y las opciones
  const grosorGlobo = menor < 360 ? 3.4 : 4;
  const zonaArriba = m + hEt + Math.round(m * 0.5);
  const huecoGlobo = Math.round(acotar(menor * 0.026, 7, 14));
  // En los lienzos pequeños la figura es menor y entra desde el borde, recortada por la viñeta.
  const pequeno = menor < 360;
  const S0 = Math.round(pequeno ? menor * 0.2 : acotar(menor * 0.23, 60, 150));
  const recorte = pequeno ? 0.28 : 0;
  // Papel entre bocadillo y figura: deja ver la cola.
  const separacion = (S: number): number => Math.round(acotar(S * 0.22, 12, 32));
  const hablanteEn = (x0: number, y0: number, S: number): Hablante => {
    const cx0 = Math.max(0, x0);
    const cy0 = Math.max(0, y0);
    return {
      x: x0 + S / 2,
      y: y0 + S / 2,
      lado: S,
      caja: { x: cx0, y: cy0, w: Math.min(W, x0 + S) - cx0, h: Math.min(H, y0 + S) - cy0 },
    };
  };

  /**
   * Dos repartos: a un lado del bocadillo (de pie sobre las opciones) o en la esquina de arriba.
   * La cola debe nacer del costado o del hombro del óvalo, nunca de su parte plana (allí sale
   * un embudo): por eso quien habla nunca queda justo encima ni debajo del bocadillo.
   */
  const planes = (zona: Rect, escala: number): Plan[] => {
    const lista: Plan[] = [];
    const fondoZona = zona.y + zona.h;
    const Smax = S0 * escala;
    {
      // De pie sobre las opciones; si la etiqueta no está debajo, puede subir hasta el margen.
      const finEt = rEt.x + rEt.w + Math.max(8, m);
      const techo = W - m - Smax >= finEt ? m : zona.y;
      const S = Math.round(Math.min(Smax, (fondoZona - techo) * 0.92));
      const sep = separacion(S);
      const x0 = W - m - S;
      // La figura, abajo a la derecha, cabe en parte en la esquina libre del óvalo: el bocadillo
      // puede pasar por encima de ella (colocar() lo estrecha si aun así la pisa).
      const base = x0 - sep - zona.x;
      let ancho = base;
      for (let i = 0; i < 3; i++) ancho = Math.min(zona.w, base + intrusion(S + sep, zona.h, ancho));
      const area: Rect = { x: zona.x, y: zona.y, w: ancho, h: zona.h };
      if (S >= 40 && area.w >= 120) {
        lista.push({ tipo: 'lado', area, alinear: [0, 0.25], hablante: hablanteEn(x0, fondoZona - S, S), holgura: sep });
      }
    }
    {
      const finEt = rEt.x + rEt.w + Math.max(8, m);
      const libre = (recorte > 0 ? W : W - m) - finEt;
      const S = Math.round(Math.min(Smax, libre / (1 - recorte)));
      const sep = Math.round(acotar(S * 0.18, 8, 24));
      const x0 = recorte > 0 ? W - S * (1 - recorte) : W - m - S;
      const y0 = recorte > 0 ? -S * recorte : m;
      const pie = y0 + S;
      // El bocadillo acaba antes del centro de la figura: la cola sale en diagonal, del hombro.
      const derecha = Math.min(zona.x + zona.w, x0 + S / 2 - 2);
      const ancho = derecha - zona.x;
      let arriba = Math.max(zona.y, pie + sep);
      for (let i = 0; i < 3; i++) {
        arriba = Math.max(zona.y, pie + sep - intrusion(derecha - x0 + sep, ancho, fondoZona - arriba));
      }
      const area: Rect = { x: zona.x, y: arriba, w: ancho, h: fondoZona - arriba };
      if (S >= 40 && area.h >= 40 && area.w >= 120) {
        lista.push({ tipo: 'esquina', area, alinear: [1, 0], hablante: hablanteEn(x0, y0, S), holgura: sep });
      }
    }
    return lista;
  };

  /** ¿El óvalo de `r` (más la holgura) pisa la figura? Se prueba su contorno aproximado. */
  const choca = (r: Rect, plan: Plan): boolean => {
    const h = plan.hablante;
    if (!(h.lado > 0)) return false;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const rx = r.w / 2 + plan.holgura;
    const ry = r.h / 2 + plan.holgura;
    const dentroOvalo = (px: number, py: number): boolean =>
      Math.pow(Math.abs(px - cx) / rx, Q) + Math.pow(Math.abs(py - cy) / ry, Q) < 1;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      if (dentroOvalo(h.x + Math.cos(a) * h.lado * 0.46, h.y + Math.sin(a) * h.lado * 0.46)) return true;
    }
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      if (dentroOvalo(h.x + sx * h.lado * 0.4, h.y + sy * h.lado * 0.4)) return true;
    }
    return false;
  };

  /** El bocadillo llena su área (con proporción de bocadillo) y se aparta de quien habla. */
  const colocar = (plan: Plan, aj: Ajuste): Rect | null => {
    const a = plan.area;
    let w = a.w;
    let h = a.h;
    if (w > h * GLOBO_ANCHO_MAX) w = Math.max(aj.w, h * GLOBO_ANCHO_MAX);
    if (h > w * GLOBO_ALTO_MAX) h = Math.max(aj.h, w * GLOBO_ALTO_MAX);
    const r: Rect = { x: a.x + (a.w - w) * plan.alinear[0], y: a.y + (a.h - h) * plan.alinear[1], w, h };
    for (let i = 0; i < 80 && choca(r, plan); i++) {
      if (plan.tipo === 'lado') r.w -= 3;
      else if (plan.tipo === 'esquina') {
        r.y += 3;
        r.h -= 3;
      } else r.h -= 3;
      if (r.w < aj.w || r.h < aj.h) return null;
    }
    return choca(r, plan) ? null : r;
  };

  interface Prueba {
    s: number;
    plan: Plan;
    aj: Ajuste;
    globo: Rect;
  }
  /** Con opciones a `s` px: el mejor reparto con el enunciado entre `suelo` y `tamMax`. */
  const probar = (s: number, tamMax: number, suelo: number, escala: number): Prueba | null => {
    const arriba = H - m - bloque(s);
    const zona: Rect = { x: m, y: zonaArriba, w: W - 2 * m, h: arriba - huecoGlobo - zonaArriba };
    if (zona.h < 30) return null;
    let mejor: Prueba | null = null;
    for (const plan of planes(zona, escala)) {
      const r = ajustarGlobo(ctx, pregunta.enunciado, familia, plan.area, tamMax, TAM_MIN_ENUNCIADO, grosorGlobo, suelo, (aj) =>
        colocar(plan, aj),
      );
      if (!r) continue;
      // A igual letra, mejor a un lado: la cola sale del costado del óvalo.
      const puntos = (p: Prueba): number => p.aj.texto.tamano + (p.plan.tipo === 'lado' ? 0.5 : 0);
      const esta: Prueba = { s, plan, aj: r.aj, globo: r.colocado };
      if (!mejor || puntos(esta) > puntos(mejor)) mejor = esta;
    }
    return mejor;
  };

  // El enunciado más grande que cabe con las opciones a su 85 % (búsqueda binaria: cuanto más
  // pequeño el enunciado, más pequeñas las opciones y más papel queda).
  // Si ni a 20 px cabe con la figura entera, la figura encoge (solo pasa en lienzos muy justos).
  let escala = 1;
  const probarEnunciado = (q: number): Prueba | null => probar(opcionPara(q), q, q, escala);
  let elegida = probarEnunciado(TAM_MIN_ENUNCIADO);
  for (const e of [0.8, 0.65]) {
    if (elegida) break;
    escala = e;
    elegida = probarEnunciado(TAM_MIN_ENUNCIADO);
  }
  if (elegida) {
    let lo = TAM_MIN_ENUNCIADO;
    let hi = TAM_MAX_ENUNCIADO;
    while (lo < hi) {
      const medio = Math.ceil((lo + hi) / 2);
      const p = probarEnunciado(medio);
      if (p) {
        lo = medio;
        elegida = p;
      } else hi = medio - 1;
    }
  } else {
    // Sin sitio para tanto: opciones en su suelo y el enunciado al tamaño que quepa.
    elegida = probar(sPiso, TAM_MIN_ENUNCIADO, 8, escala);
  }
  if (!elegida) {
    // Lienzo absurdamente pequeño: sin figura, el interior rectangular seguro del bocadillo.
    const arriba = H - m - bloque(sPiso);
    const zona: Rect = { x: m, y: zonaArriba, w: W - 2 * m, h: Math.max(30, arriba - huecoGlobo - zonaArriba) };
    const texto = ajustarTexto(ctx, pregunta.enunciado, {
      familia,
      tamanoMax: 12,
      tamanoMin: 8,
      anchoMax: Math.max(10, zona.w * 0.7 - grosorGlobo * 1.5),
      altoMax: Math.max(10, zona.h * 0.68 - grosorGlobo * 1.5),
      interlineado: INTERLINEA_GLOBO,
    });
    const plan: Plan = { tipo: 'ninguno', area: zona, alinear: [0.5, 0.5], hablante: SIN_HABLANTE, holgura: 0 };
    elegida = { s: sPiso, plan, aj: { texto, w: zona.w, h: zona.h }, globo: zona };
  }

  // ── Opciones, ya con su tamaño
  const sOpc = elegida.s;
  const geo = geometria(sOpc);
  const hOpc = altoOpc(sOpc);
  const altoBloque = bloque(sOpc);
  const arriba = Math.round(H - m - altoBloque);
  const anchoTexto = anchoTextoDe(wOpc, sOpc);
  const opciones: Opcion[] = pregunta.opciones.map((o, i) => {
    const fila = rejilla ? i >> 1 : i;
    const col = rejilla ? i & 1 : 0;
    return {
      r: { x: m + col * (wOpc + hueco), y: arriba + fila * (hOpc + hueco), w: wOpc, h: hOpc },
      texto: ajustarTexto(ctx, o, {
        familia,
        tamanoMax: sOpc,
        tamanoMin: sOpc,
        anchoMax: anchoTexto,
        maxLineas: lineasOpc,
        interlineado: INTERLINEA_OPCION,
      }),
    };
  });

  // ── Bocadillo y cola: la cola apunta a quien habla y se esconde tras su figura.
  const rG = elegida.globo;
  const ajG = elegida.aj;
  const hab = elegida.plan.hablante;
  const gcx = rG.x + rG.w / 2;
  const gcy = rG.y + rG.h / 2;
  let cola: { x: number; y: number };
  if (hab.lado > 0) {
    const dx = gcx - hab.x;
    const dy = gcy - hab.y;
    const d = Math.hypot(dx, dy) || 1;
    let tx = hab.x + (dx / d) * hab.lado * 0.3;
    let ty = hab.y + (dy / d) * hab.lado * 0.3;
    // La cola solo se dibuja si la punta queda bien fuera del óvalo.
    const fuera = (x: number, y: number): number => Math.hypot((x - gcx) / (rG.w / 2), (y - gcy) / (rG.h / 2));
    for (let i = 0; i < 8 && fuera(tx, ty) < 1.2; i++) {
      tx = mezclar(tx, hab.x, 0.4);
      ty = mezclar(ty, hab.y, 0.4);
    }
    cola = { x: tx, y: ty };
  } else {
    const fuera = Math.round(acotar(menor * 0.08, 18, 40));
    cola = { x: W + fuera, y: -fuera };
  }

  // ── Reacciones: el estallido se hace a la medida de su rótulo.
  const anchoTitulo100 = (s: string): number => {
    ctx.font = fuente(400, 100, tema.fuenteTitulo);
    return Math.max(1, ctx.measureText(s).width) / 100;
  };
  const tamBien = Math.round(acotar(menor * 0.072, 22, 36));
  const rBien = (anchoTitulo100('¡BIEN!') * tamBien) / 2 / 0.64 + 3;
  const tamUy = tamBien;
  const rUy = (anchoTitulo100('¡UY!') * tamUy) / 2 / 0.66 + 3;
  // Lo que una reacción no debería tapar: el texto del enunciado, las opciones, la etiqueta y
  // quien habla. Una caja por línea (van centradas): las esquinas de las líneas cortas son papel libre.
  ctx.font = fuente(400, ajG.texto.tamano, familia);
  const yTexto = gcy - ajG.texto.alto / 2;
  const cajasEnun: Rect[] = ajG.texto.lineas.map((l, i) => {
    const a = ctx.measureText(l).width;
    return { x: gcx - a / 2, y: yTexto + i * ajG.texto.altoLinea, w: a, h: ajG.texto.altoLinea };
  });
  const cajaOpciones: Rect = { x: m, y: arriba, w: W - 2 * m, h: altoBloque };
  const solape = (a: Rect, b: Rect): number =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  /** Dónde va una reacción de radio r: donde menos tape, cerca de la esquina inferior derecha del bocadillo. */
  const anclar = (r: number): { x: number; y: number } => {
    const ry = r * ASPECTO_REACCION;
    const ax = rG.x + rG.w * 0.85;
    const ay = rG.y + rG.h * 0.85;
    const x0 = r + 2;
    const x1 = Math.max(x0, W - r - 2);
    const y0 = ry + 2;
    const y1 = Math.max(y0, arriba - ry * 0.4);
    let mejor = { x: Math.min(x1, ax), y: acotar(ay, y0, y1) };
    let coste = Infinity;
    for (let i = 0; i <= 12; i++) {
      for (let j = 0; j <= 12; j++) {
        const x = mezclar(x0, x1, i / 12);
        const y = mezclar(y0, y1, j / 12);
        // Cuerpo del estallido (las puntas pueden pisar un borde, no una palabra).
        const caja: Rect = { x: x - r * 0.8, y: y - ry * 0.8, w: r * 1.6, h: ry * 1.6 };
        const entero: Rect = { x: x - r, y: y - ry, w: r * 2, h: ry * 2 };
        let sobreTexto = 0;
        for (const l of cajasEnun) sobreTexto += solape(entero, l);
        const c =
          6 * sobreTexto +
          8 * solape(caja, cajaOpciones) +
          4 * solape(caja, rEt) +
          6 * solape(entero, hab.caja) +
          0.25 * r * Math.hypot(x - ax, y - ay);
        if (c < coste) {
          coste = c;
          mejor = { x, y };
        }
      }
    }
    return mejor;
  };

  let tamT = acotar(menor * 0.1, 28, 50);
  tamT = Math.min(tamT, (W * 0.58) / anchoTitulo100('¡TIEMPO!'));
  const profT = 0.26;
  const rT = (anchoTitulo100('¡TIEMPO!') * tamT) / 2 / ((1 - profT) * 0.95) + 8;
  const aspT = acotar((tamT * 0.72) / (rT * (1 - profT) * 0.95) + 0.1, 0.42, 0.85);

  return {
    ancho: W,
    rejilla,
    arriba,
    altoBloque,
    hundir,
    grosor,
    casilla: geo.casilla,
    reservaMarca: geo.reservaMarca,
    tamLetra: geo.tamLetra,
    margenTexto: geo.margenTexto,
    opciones,
    etiqueta: { r: rEt, texto: textoEt, tam: tamEt },
    globo: { r: rG, cola, texto: ajG.texto, grosor: grosorGlobo },
    hablante: hab,
    bien: { ...anclar(rBien), r: rBien, tam: tamBien },
    uy: { ...anclar(rUy), r: rUy, tam: tamUy },
    tiempo: { x: W / 2, y: arriba + altoBloque / 2, r: rT, aspecto: aspT, tam: tamT },
  };
}

export function montarPregunta(contexto: ContextoReto, pregunta: Pregunta): RetoMontado {
  const { lienzo, tema } = contexto;
  const color = planchas(tema);
  const reducido = movimientoReducido();

  // Toda la aleatoriedad sale de contexto.azar, una sola vez: semillas fijas por pieza.
  const base = Math.floor(acotar(contexto.azar(), 0, 0.999) * 9000) + 100;
  const sem = {
    globo: base + 1,
    etiqueta: base + 2,
    opcion: base + 10,
    letra: base + 40,
    marca: base + 60,
    reaccion: base + 80,
    hablante: base + 90,
  };
  const hablante = HABLANTES[Math.floor(acotar(contexto.azar(), 0, 0.999) * HABLANTES.length)] ?? { cual: 'taza', plancha: 'cian' };
  const giro = {
    bien: (contexto.azar() - 0.5) * 0.2,
    uy: -0.08 - contexto.azar() * 0.1,
    tiempo: (contexto.azar() - 0.5) * 0.12,
  };

  // ── Estado
  let destruido = false;
  let fase: Fase = 'cargando';
  let desenlace: Desenlace | null = null;
  let elegida: number | null = null;
  let t0 = 0;
  let tRes = 0;
  let comp: Composicion | null = null;
  let fuentesListas = false;
  let hover: number | null = null;
  let pulsada: number | null = null;
  let pulsadaDentro = false;
  let foco: number | null = null;
  let focoVisible = false;
  let tipoPuntero = 'mouse';
  let cronoEnMarcha = false;
  let enviado = false;
  let temporizador: ReturnType<typeof setTimeout> | null = null;
  let animacion: { detener(): void } | null = null;
  let sup: Superficie | null = null;

  // ── Dibujo

  function vistaDe(i: number, ctx: CanvasRenderingContext2D): Vista {
    const v: Vista = {
      relleno: tema.superficie,
      trama: null,
      tinta: tema.tintaSuperficie,
      hundida: false,
      plana: false,
      foco: false,
      apagada: false,
      marca: null,
    };
    if (fase === 'resuelto') {
      v.plana = true;
      if (desenlace === 'tiempo') {
        v.apagada = true;
        v.relleno = tema.fondo;
        v.trama = tramaPuntos(ctx, tema.tinta, 5, 0.3);
        v.tinta = tema.tintaSuave;
      } else if (i === elegida) {
        v.hundida = true;
        if (desenlace === 'acierto') {
          v.relleno = color.amarillo;
          v.marca = 'acierto';
        } else {
          v.trama = tramaPuntos(ctx, color.rojo, 6, 0.5);
          v.marca = 'fallo';
        }
      } else if (desenlace === 'fallo' && i === pregunta.correcta) {
        v.marca = 'discreta';
      }
      return v;
    }
    if (fase === 'juego') {
      if (pulsada === i && pulsadaDentro) {
        v.hundida = true;
        v.relleno = color.amarillo;
      } else if (hover === i) {
        v.relleno = color.amarillo;
      }
      if (focoVisible && foco === i) {
        v.foco = true;
        v.relleno = color.amarillo;
      }
    }
    return v;
  }

  function pintarGlobo(ctx: CanvasRenderingContext2D, c: Composicion, e: number): void {
    const p = acotar(e / GLOBO_MS, 0, 1);
    if (p <= 0) return;
    const esc = mezclar(0.86, 1, salidaExpo(p));
    const alfa = acotar(e / (GLOBO_MS * 0.5), 0, 1);
    const g = c.globo;
    const cx = g.r.x + g.r.w / 2;
    const cy = g.r.y + g.r.h / 2;
    ctx.save();
    ctx.globalAlpha = alfa;
    if (esc < 1) {
      ctx.translate(cx, cy);
      ctx.scale(esc, esc);
      ctx.translate(-cx, -cy);
    }
    bocadillo(ctx, tema, g.r, g.cola, { semilla: sem.globo, grosor: g.grosor });
    ctx.fillStyle = tema.tintaSuperficie;
    ctx.font = fuente(400, g.texto.tamano, tema.fuenteTexto);
    pintarTexto(ctx, g.texto, cx, cy - g.texto.alto / 2, 'center');
    ctx.restore();

    // Quien habla, encima de la punta de la cola (que así queda escondida tras la figura).
    const h = c.hablante;
    if (h.lado > 0) {
      ctx.save();
      ctx.globalAlpha = alfa;
      figura(ctx, tema, hablante.cual, h.x, h.y, h.lado, { color: color[hablante.plancha], semilla: sem.hablante });
      ctx.restore();
    }

    // La etiqueta llega con el bocadillo.
    const et = c.etiqueta;
    ctx.save();
    ctx.globalAlpha = alfa;
    cartela(ctx, tema, et.r, { relleno: color.amarillo, registro: null, grosor: c.grosor * 0.9, semilla: sem.etiqueta });
    rotulo(ctx, tema, et.texto, et.r.x + et.r.w / 2, et.r.y + et.r.h / 2, et.tam, {
      familia: tema.fuenteMarca,
      registro: null,
      temblor: 0.35,
      semilla: sem.etiqueta,
    });
    ctx.restore();
  }

  function pintarOpcion(ctx: CanvasRenderingContext2D, c: Composicion, i: number, e: number, tr: number): void {
    const p = acotar((e - OPC_RETRASO_MS - i * OPC_ESCALON_MS) / OPC_MS, 0, 1);
    if (p <= 0) return;
    const o = c.opciones[i];
    if (!o) return;
    const v = vistaDe(i, ctx);
    const dy = (1 - salidaExpo(p)) * 16;
    const d = v.hundida ? c.hundir : 0;
    const r: Rect = { x: o.r.x + d, y: o.r.y + d + dy, w: o.r.w, h: o.r.h };

    ctx.save();
    ctx.globalAlpha = acotar(p * 1.8, 0, 1);
    cartela(ctx, tema, r, {
      relleno: v.relleno,
      trama: v.trama,
      grosor: v.foco ? c.grosor + 1.6 : c.grosor,
      semilla: sem.opcion + i * 5,
    });

    // Casilla de la letra: con el foco del teclado se invierte (tinta llena, letra de papel).
    const lx = r.x + c.casilla / 2 + 1;
    const ly = r.y + r.h / 2;
    if (v.foco) {
      const ins = Math.max(4, Math.round(c.grosor + 2));
      cartela(
        ctx,
        tema,
        { x: r.x + ins, y: r.y + ins, w: c.casilla - ins - 1, h: r.h - 2 * ins },
        { relleno: tema.tinta, registro: null, grosor: 1.5, semilla: sem.opcion + i * 5 + 1 },
      );
      rotulo(ctx, tema, LETRAS[i] ?? '', lx, ly, c.tamLetra, {
        familia: tema.fuenteTitulo,
        color: color.amarillo,
        registro: null,
        temblor: 0.5,
        semilla: sem.letra + i,
      });
    } else {
      // Letra discreta, de una sola tinta: la respuesta es lo que manda en la cartela.
      const corte = Math.round(r.h * 0.22);
      pincelada(ctx, tema, r.x + c.casilla, r.y + corte, r.x + c.casilla + 0.6, r.y + r.h - corte, {
        grosor: 1.6,
        semilla: sem.opcion + i * 5 + 2,
        color: v.apagada ? tema.tintaSuave : tema.tinta,
      });
      rotulo(ctx, tema, LETRAS[i] ?? '', lx, ly, c.tamLetra, {
        familia: tema.fuenteTitulo,
        color: v.apagada ? tema.tintaSuave : tema.tinta,
        registro: null,
        temblor: 0.4,
        semilla: sem.letra + i,
      });
    }

    ctx.fillStyle = v.tinta;
    ctx.font = fuente(400, o.texto.tamano, tema.fuenteTexto);
    pintarTexto(ctx, o.texto, r.x + c.casilla + c.margenTexto, r.y + (r.h - o.texto.alto) / 2, 'left');

    if (v.marca) {
      const mx = r.x + r.w - c.reservaMarca / 2 - 2;
      const tam = Math.min(r.h * 0.8, c.reservaMarca * 1.05);
      const prog = (desde: number, dur: number): number => (reducido ? 1 : entradaSalida(acotar((tr - desde) / dur, 0, 1)));
      if (v.marca === 'acierto') {
        marcaAcierto(ctx, tema, mx, ly, tam, prog(0, 300), { semilla: sem.marca + i });
      } else if (v.marca === 'fallo') {
        marcaFallo(ctx, tema, mx, ly, tam * 0.9, prog(0, 260), { semilla: sem.marca + i });
      } else {
        marcaAcierto(ctx, tema, mx, ly, tam * 0.7, prog(300, 260), { semilla: sem.marca + i, color: null });
      }
    }
    ctx.restore();
  }

  const popDe = (tr: number, desde: number, dur: number): number =>
    reducido ? 1 : salidaExpo(acotar((tr - desde) / dur, 0, 1));

  /** Líneas cinéticas del acierto: van debajo de todo, así solo asoman en el papel libre. */
  function pintarCineticas(ctx: CanvasRenderingContext2D, c: Composicion, tr: number): void {
    if (desenlace !== 'acierto' || popDe(tr, 60, 240) < 0.5) return;
    const { x, y, r } = c.bien;
    // Solo por encima de las opciones: entre sus filas parecerían rayajos.
    const zona = new Path2D();
    zona.rect(0, 0, c.ancho, c.arriba - 2);
    ctx.save();
    ctx.clip(zona);
    lineasCineticas(ctx, tema, x, y, r * 1.02, r * 2.1, 26, sem.reaccion);
    ctx.restore();
  }

  function pintarReaccion(ctx: CanvasRenderingContext2D, c: Composicion, tr: number): void {
    if (desenlace === 'acierto') {
      const p = popDe(tr, 60, 240);
      if (p <= 0) return;
      const { x, y, r, tam } = c.bien;
      const esc = mezclar(0.35, 1, p);
      estallido(ctx, tema, x, y, r * esc, {
        puntas: 14,
        relleno: color.amarillo,
        aspecto: ASPECTO_REACCION,
        giro: giro.bien,
        profundidad: 0.3,
        semilla: sem.reaccion,
      });
      rotulo(ctx, tema, '¡BIEN!', x, y, tam * esc, { giro: giro.bien, registro: color.rojo, semilla: sem.reaccion });
    } else if (desenlace === 'fallo') {
      const p = popDe(tr, 80, 220);
      if (p <= 0) return;
      const { x, y, r, tam } = c.uy;
      const esc = mezclar(1.35, 1, p);
      ctx.save();
      ctx.globalAlpha = acotar(p * 2, 0, 1);
      estallido(ctx, tema, x, y, r * esc, {
        puntas: 10,
        relleno: tema.superficie,
        aspecto: ASPECTO_REACCION,
        giro: giro.uy,
        profundidad: 0.24,
        semilla: sem.reaccion + 1,
        registro: null,
      });
      rotulo(ctx, tema, '¡UY!', x, y, tam * esc, {
        color: color.rojo,
        contorno: tema.tinta,
        registro: tema.tinta,
        giro: giro.uy,
        semilla: sem.reaccion + 1,
      });
      ctx.restore();
    } else if (desenlace === 'tiempo') {
      const p = popDe(tr, 0, 240);
      if (p <= 0) return;
      const t = c.tiempo;
      const esc = mezclar(0.4, 1, p);
      estallido(ctx, tema, t.x, t.y, t.r * esc, {
        puntas: 16,
        relleno: color.cian,
        aspecto: t.aspecto,
        giro: giro.tiempo,
        profundidad: 0.26,
        semilla: sem.reaccion + 2,
      });
      rotulo(ctx, tema, '¡TIEMPO!', t.x, t.y, t.tam * esc, {
        color: tema.superficie,
        contorno: tema.tinta,
        registro: tema.tinta,
        giro: giro.tiempo,
        semilla: sem.reaccion + 2,
      });
    }
  }

  function dibujar(ahora: number): void {
    const s = sup;
    if (!s || destruido) return;
    const ctx = s.ctx;
    ctx.save();
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    pintarPapel(ctx, tema, s.ancho, s.alto);
    const c = comp;
    if (c && fase !== 'cargando') {
      const e = fase === 'entrada' && !reducido ? ahora - t0 : Infinity;
      const tr = fase === 'resuelto' ? ahora - tRes : 0;
      if (fase === 'resuelto') pintarCineticas(ctx, c, tr);
      pintarGlobo(ctx, c, e);
      for (let i = 0; i < 4; i++) pintarOpcion(ctx, c, i, e, tr);
      if (fase === 'resuelto') pintarReaccion(ctx, c, tr);
    }
    ctx.restore();
  }

  function recomponer(): void {
    const s = sup;
    if (!s || !fuentesListas) return;
    comp = componer(s.ctx, tema, pregunta, s.ancho, s.alto);
  }

  // ── Bucle: solo corre mientras hay algo que animar; si no, un cuadro y se para.

  function animando(ahora: number): boolean {
    if (reducido) return false;
    return fase === 'entrada' || (fase === 'resuelto' && ahora - tRes < REACCION_MS);
  }

  function paso(): void {
    if (destruido) return;
    const ahora = performance.now();
    if (fase === 'entrada' && ahora - t0 >= ENTRADA_MS) comenzarJuego();
    if (destruido) return;
    dibujar(ahora);
    if (!animando(ahora)) {
      animacion?.detener();
      animacion = null;
    }
  }

  function pedirCuadro(): void {
    if (destruido || animacion) return;
    animacion = bucle(paso);
  }

  // ── Flujo del reto

  function comenzarJuego(): void {
    if (destruido || fase === 'juego' || fase === 'resuelto') return;
    fase = 'juego';
    cronoEnMarcha = true;
    contexto.anunciar('Elige una opción');
    contexto.cronometro.iniciar(pregunta.segundos, alAgotarse);
  }

  function alAgotarse(): void {
    if (destruido || fase !== 'juego') return;
    cronoEnMarcha = false;
    resolver('tiempo', null);
  }

  function responder(i: number): void {
    if (destruido || fase !== 'juego' || i < 0 || i > 3) return;
    cronoEnMarcha = false;
    contexto.cronometro.detener();
    resolver(i === pregunta.correcta ? 'acierto' : 'fallo', i);
  }

  function resolver(tipo: Desenlace, i: number | null): void {
    if (destruido || fase !== 'juego') return;
    fase = 'resuelto';
    desenlace = tipo;
    elegida = i;
    tRes = performance.now();
    hover = null;
    pulsada = null;
    focoVisible = false;
    actualizarCursor();
    temporizador = setTimeout(enviar, ESPERA_MS[tipo]);
    pedirCuadro();
  }

  function enviar(): void {
    temporizador = null;
    if (destruido || enviado || !desenlace) return;
    enviado = true;
    const resultado: ResultadoReto =
      desenlace === 'acierto' ? { superado: true } : { superado: false, motivo: desenlace === 'fallo' ? 'fallo' : 'tiempo' };
    contexto.alTerminar(resultado);
  }

  // ── Entrada: puntero

  function indiceEn(x: number, y: number): number {
    const c = comp;
    if (!c) return -1;
    for (let i = 0; i < c.opciones.length; i++) {
      const o = c.opciones[i];
      // La cartela pulsada se hunde `hundir` px: esa franja también cuenta.
      if (o && dentro({ x: o.r.x, y: o.r.y, w: o.r.w + c.hundir, h: o.r.h + c.hundir }, x, y)) return i;
    }
    return -1;
  }

  function actualizarCursor(): void {
    const quiere = fase === 'juego' && hover !== null ? 'pointer' : '';
    if (lienzo.style.cursor !== quiere) lienzo.style.cursor = quiere;
  }

  function ponerHover(i: number | null): void {
    if (hover === i) return;
    hover = i;
    actualizarCursor();
    pedirCuadro();
  }

  // Escuchas propias (tipo de puntero, salida del lienzo, pérdida de foco): se registran antes
  // que las de escucharPuntero para que el tipo esté al día cuando llegan `abajo` y `mover`.
  const propias = new AbortController();
  const senal = propias.signal;
  const anotarTipo = (e: PointerEvent): void => {
    tipoPuntero = e.pointerType || 'mouse';
  };
  lienzo.addEventListener('pointerdown', anotarTipo, { signal: senal });
  lienzo.addEventListener('pointermove', anotarTipo, { signal: senal });
  lienzo.addEventListener('pointerleave', () => ponerHover(null), { signal: senal });
  lienzo.addEventListener(
    'blur',
    () => {
      if (!focoVisible) return;
      focoVisible = false;
      pedirCuadro();
    },
    { signal: senal },
  );

  const puntero = escucharPuntero(lienzo, {
    abajo(p: PunteroLienzo) {
      if (fase !== 'juego') return;
      const i = indiceEn(p.x, p.y);
      if (i < 0) return;
      pulsada = i;
      pulsadaDentro = true;
      pedirCuadro();
    },
    mover(p: PunteroLienzo) {
      if (fase !== 'juego') return;
      const i = indiceEn(p.x, p.y);
      if (pulsada !== null) {
        const dentroAhora = i === pulsada;
        if (dentroAhora !== pulsadaDentro) {
          pulsadaDentro = dentroAhora;
          pedirCuadro();
        }
      }
      // Con el dedo no hay «encima»: solo con ratón o lápiz.
      ponerHover(tipoPuntero === 'touch' || i < 0 ? null : i);
    },
    arriba(p: PunteroLienzo) {
      const fue = pulsada;
      pulsada = null;
      if (tipoPuntero === 'touch') ponerHover(null);
      if (fue === null) return;
      if (fase === 'juego' && indiceEn(p.x, p.y) === fue) responder(fue);
      else pedirCuadro();
    },
    cancelar() {
      if (pulsada === null) return;
      pulsada = null;
      pedirCuadro();
    },
  });

  // ── Entrada: teclado

  function moverFoco(tecla: string): void {
    const c = comp;
    if (!c) return;
    if (tecla === 'Home') {
      foco = 0;
    } else if (tecla === 'End') {
      foco = 3;
    } else if (foco === null || !focoVisible) {
      // La primera pulsación solo muestra el resaltado (donde esté el ratón, o en A).
      foco = foco ?? hover ?? 0;
    } else if (c.rejilla) {
      let fila = foco >> 1;
      let col = foco & 1;
      if (tecla === 'ArrowUp') fila = 0;
      else if (tecla === 'ArrowDown') fila = 1;
      else if (tecla === 'ArrowLeft') col = 0;
      else if (tecla === 'ArrowRight') col = 1;
      foco = fila * 2 + col;
    } else {
      const paso = tecla === 'ArrowUp' || tecla === 'ArrowLeft' ? -1 : 1;
      foco = acotar(foco + paso, 0, 3);
    }
    focoVisible = true;
    pedirCuadro();
  }

  const teclado = escucharTeclado(lienzo, (e) => {
    if (destruido || e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = e.key;
    let directa = -1;
    if (k.length === 1) {
      if (k >= '1' && k <= '4') directa = k.charCodeAt(0) - 49;
      else {
        const l = k.toUpperCase();
        if (l >= 'A' && l <= 'D') directa = l.charCodeAt(0) - 65;
      }
    }
    if (directa >= 0) {
      if (fase === 'juego') responder(directa);
      return true;
    }
    switch (k) {
      case 'ArrowUp':
      case 'ArrowDown':
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'Home':
      case 'End':
        if (fase === 'juego') moverFoco(k);
        return true;
      case 'Enter':
      case ' ':
      case 'Spacebar':
        if (fase === 'juego') {
          if (foco !== null && focoVisible) responder(foco);
          else moverFoco(k);
        }
        return true;
      default:
        return false;
    }
  });

  // ── Arranque: papel de inmediato; tras las fuentes, composición y entrada.
  sup = prepararSuperficie(lienzo, (s) => {
    sup = s;
    recomponer();
    dibujar(performance.now());
  });

  void esperarFuentes(tema).then(() => {
    if (destruido) return;
    fuentesListas = true;
    recomponer();
    if (reducido) {
      comenzarJuego();
      if (!destruido) dibujar(performance.now());
      return;
    }
    fase = 'entrada';
    t0 = performance.now();
    pedirCuadro();
  });

  return {
    destruir() {
      if (destruido) return;
      destruido = true;
      animacion?.detener();
      animacion = null;
      if (temporizador !== null) {
        clearTimeout(temporizador);
        temporizador = null;
      }
      if (cronoEnMarcha) {
        cronoEnMarcha = false;
        contexto.cronometro.detener();
      }
      puntero.liberar();
      teclado.liberar();
      propias.abort();
      sup?.liberar();
      lienzo.style.cursor = '';
    },
  };
}
