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
import {
  bocadillo,
  cartela,
  estallido,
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
const TAM_MIN_OPCION = 17;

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

interface Composicion {
  ancho: number;
  rejilla: boolean;
  /** Borde superior del bloque de opciones. */
  arriba: number;
  altoBloque: number;
  sombra: number;
  hundir: number;
  grosor: number;
  casilla: number;
  reservaMarca: number;
  tamLetra: number;
  margenTexto: number;
  opciones: Opcion[];
  etiqueta: { r: Rect; texto: string; tam: number };
  globo: { r: Rect; cola: { x: number; y: number }; texto: TextoAjustado; grosor: number };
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
 * haría un rotulista: bloque inscrito en la superelipse, proporción agradable.
 */
function ajustarGlobo(
  ctx: CanvasRenderingContext2D,
  texto: string,
  familia: string,
  area: Rect,
  tamMax: number,
  tamMin: number,
  grosor: number,
): { texto: TextoAjustado; w: number; h: number } {
  const hol = holguraGlobo(area.w, area.h, grosor);
  const rxMax = area.w / 2 - hol;
  const ryMax = area.h / 2 - hol;
  const objetivo = acotar(area.w / Math.max(1, area.h), 1.5, 2.4);
  const palabras = texto.split(/\s+/).filter(Boolean);
  /** Semiancho de la superelipse (rx, ry) a la distancia `y` del centro. */
  const semiancho = (y: number, rx: number, ry: number): number =>
    y >= ry ? 0 : rx * Math.pow(1 - Math.pow(y / ry, Q), 1 / Q);
  // Del tamaño mayor al menor; `tamMin` es el objetivo, pero antes que desbordar se baja más.
  for (let t = Math.round(tamMax); t >= Math.min(tamMin, 12); t--) {
    const lh = t * INTERLINEA_GLOBO;
    const padX = t * 0.3;
    const padY = t * 0.1;
    ctx.font = fuente(400, t, familia);
    const total = ctx.measureText(palabras.join(' ')).width;
    let mejor: { texto: TextoAjustado; w: number; h: number } | null = null;
    let mejorPuntos = Infinity;
    for (let n = 1; n <= 10; n++) {
      if ((n * lh) / 2 + padY >= ryMax) break;
      // Cada línea cabe a su altura en el óvalo: las del centro, más largas.
      const alturas = Array.from({ length: n }, (_, i) => Math.abs((i - (n - 1) / 2) * lh) + t * 0.55 + padY);
      const maximos = alturas.map((y) => 2 * (semiancho(y, rxMax, ryMax) - padX));
      if (maximos.some((a) => a < t)) continue;
      // Tope común que arranca en el reparto justo (total / n) y se va soltando: líneas parejas.
      let lineas: string[] | null = null;
      for (const g of [1, 1.08, 1.18, 1.3, 1.45, 1.65, 2, Infinity]) {
        const tope = (total / n) * g;
        // Por debajo del tamaño mínimo, antes partir una cuenta que encoger más la letra.
        const l = partirEnForma(ctx, palabras, familia, t, maximos.map((a) => Math.min(a, tope)), t >= tamMin);
        if (l && l.length === n) {
          lineas = l;
          break;
        }
        if (l) break; // cabe en menos líneas: ese caso ya se probó con un n menor
      }
      if (!lineas) continue;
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
      let puntos = Math.abs(Math.log(w / h / objetivo));
      // Una palabra huérfana en la última línea queda pobre.
      if (n >= 2 && (anchos[n - 1] ?? 0) < anchoBloque * 0.3) puntos += 0.35;
      if (puntos < mejorPuntos) {
        mejorPuntos = puntos;
        mejor = { texto: { lineas, tamano: t, altoLinea: lh, alto: n * lh }, w, h };
      }
    }
    if (mejor) return mejor;
  }
  // Lienzo absurdamente pequeño: el interior rectangular seguro, al tamaño que salga.
  const aj = ajustarTexto(ctx, texto, {
    familia,
    tamanoMax: 12,
    tamanoMin: 8,
    anchoMax: Math.max(10, area.w * 0.7 - grosor * 1.5),
    altoMax: Math.max(10, area.h * 0.68 - grosor * 1.5),
    interlineado: INTERLINEA_GLOBO,
  });
  return { texto: aj, w: area.w, h: area.h };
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

/** ¿Se puede saltar de línea antes de la palabra `k`? No junto a un operador suelto. */
function sePuedeCortar(palabras: string[], k: number): boolean {
  return !OPERADOR.test(palabras[k] ?? '') && !OPERADOR.test(palabras[k - 1] ?? '');
}

/** Composición completa para un lienzo de `W` × `H` px CSS. */
function componer(ctx: CanvasRenderingContext2D, tema: TemaLienzo, pregunta: Pregunta, W: number, H: number): Composicion {
  const menor = Math.min(W, H);
  const m = Math.round(acotar(menor * 0.034, 10, 18));
  const sombra = menor < 360 ? 3 : 4;
  const hundir = 2;
  const hueco = Math.round(acotar(menor * 0.022, 7, 12));
  const grosor = menor < 360 ? 2.6 : 3;
  const horizontal = W > H * 1.08;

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

  // ── Opciones
  const hBase = Math.round(acotar(menor * 0.115, 48, 56));
  const casilla = Math.round(hBase * 0.8);
  const reservaMarca = Math.round(hBase * 0.76);
  const margenTexto = Math.round(hBase * 0.2);
  const tamLetra = Math.round(hBase * 0.54);
  const tamMaxOpc = Math.round(acotar(menor * 0.055, 19, 26));
  const familia = tema.fuenteTexto;
  const anchoTextoDe = (w: number): number => Math.max(20, w - casilla - margenTexto - reservaMarca);

  let rejilla = false;
  const wCol = (W - 2 * m - hueco - 2 * sombra) / 2;
  if (horizontal) {
    // Rejilla 2 × 2 solo si todas caben holgadas en una línea a buen tamaño.
    ctx.font = fuente(400, Math.min(tamMaxOpc, 22), familia);
    const limite = anchoTextoDe(wCol) * 0.9;
    rejilla = pregunta.opciones.every((o) => ctx.measureText(o).width <= limite);
  }
  const wOpc = rejilla ? wCol : W - 2 * m - sombra;
  const anchoTexto = anchoTextoDe(wOpc);
  const ajustarOpcion = (o: string, max: number, min: number, lineas: number): TextoAjustado =>
    ajustarTexto(ctx, o, { familia, tamanoMax: max, tamanoMin: min, anchoMax: anchoTexto, maxLineas: lineas, interlineado: INTERLINEA_OPCION });
  // Un solo tamaño para las cuatro: una línea si se puede; si no, dos.
  let tamOpc = Math.min(...pregunta.opciones.map((o) => ajustarOpcion(o, tamMaxOpc, TAM_MIN_OPCION, 1).tamano));
  if (!pregunta.opciones.every((o) => ajustarOpcion(o, tamOpc, tamOpc, 1).lineas.length <= 1)) {
    tamOpc = Math.min(...pregunta.opciones.map((o) => ajustarOpcion(o, tamMaxOpc, TAM_MIN_OPCION, 2).tamano));
  }
  const textos = pregunta.opciones.map((o) => ajustarOpcion(o, tamOpc, tamOpc, 9));
  const altoTexto = Math.max(0, ...textos.map((t) => t.alto));
  let hOpc = Math.max(hBase, Math.ceil(altoTexto + 2 * margenTexto));
  const filas = rejilla ? 2 : 4;
  const bloque = (h: number): number => filas * h + (filas - 1) * hueco + sombra;

  // ── Bocadillo del enunciado, entre la etiqueta y las opciones
  const grosorGlobo = menor < 360 ? 3.4 : 4;
  const arribaArea = m + hEt + Math.round(m * 0.4);
  const huecoGlobo = Math.round(acotar(menor * 0.026, 7, 14));
  const areaCon = (h: number): Rect => ({
    x: m,
    y: arribaArea,
    w: W - 2 * m,
    h: Math.max(40, H - m - bloque(h) - huecoGlobo - arribaArea),
  });
  let area = areaCon(hOpc);
  // Las preguntas cortas se rotulan grandes; las largas, algo menos, para que el bocadillo no se coma la viñeta.
  const largo = Array.from(pregunta.enunciado).length;
  const tamMaxEnun = Math.round(acotar(menor * 0.08, 30, 38) * acotar(1 - ((largo - 30) / 50) * 0.22, 0.8, 1));
  const ajG = ajustarGlobo(ctx, pregunta.enunciado, familia, area, tamMaxEnun, TAM_MIN_ENUNCIADO, grosorGlobo);
  // Si sobra papel, las opciones crecen un poco (mejor para el dedo)…
  const hMax = Math.round(acotar(menor * 0.14, 54, 64));
  const sobra = area.h - ajG.h;
  if (sobra > 0 && hOpc < hMax) {
    const extra = Math.min(hMax - hOpc, Math.floor((sobra * 0.4) / filas));
    if (extra > 0) {
      hOpc += extra;
      area = areaCon(hOpc);
    }
  }
  // …y el bocadillo respira un poco más, sin pasar del área.
  const crece = Math.max(1, Math.min(1.2, (area.w * 0.62) / ajG.w, area.w / ajG.w, area.h / ajG.h));
  const gw = ajG.w * crece;
  const gh = ajG.h * crece;
  // Algo por encima del centro, cerca de quien habla: el papel libre queda sobre las opciones.
  const rG: Rect = { x: area.x + (area.w - gw) * 0.55, y: area.y + (area.h - gh) * 0.3, w: gw, h: gh };
  // Cola en diagonal hacia la esquina superior derecha, fuera de la viñeta (quien pregunta
  // queda fuera de cuadro): así nace del hombro curvo del óvalo y sale esbelta.
  const fuera = Math.round(acotar(menor * 0.08, 18, 40));
  const cola = { x: W + fuera, y: -fuera };

  const altoBloque = bloque(hOpc);
  const arriba = Math.round(H - m - altoBloque);
  const opciones: Opcion[] = textos.map((texto, i) => {
    const fila = rejilla ? i >> 1 : i;
    const col = rejilla ? i & 1 : 0;
    return {
      r: { x: m + col * (wOpc + sombra + hueco), y: arriba + fila * (hOpc + hueco), w: wOpc, h: hOpc },
      texto,
    };
  });

  // ── Reacciones: el estallido se hace a la medida de su rótulo.
  const ancho100 = (s: string): number => {
    ctx.font = fuente(400, 100, tema.fuenteTitulo);
    return Math.max(1, ctx.measureText(s).width) / 100;
  };
  const tamBien = Math.round(acotar(menor * 0.072, 22, 36));
  const rBien = (ancho100('¡BIEN!') * tamBien) / 2 / 0.64 + 3;
  const tamUy = tamBien;
  const rUy = (ancho100('¡UY!') * tamUy) / 2 / 0.66 + 3;
  // Lo que una reacción no debería tapar: el texto del enunciado, las opciones y la etiqueta.
  // Una caja por línea (van centradas): las esquinas que dejan las líneas cortas son papel libre.
  ctx.font = fuente(400, ajG.texto.tamano, familia);
  const yTexto = rG.y + (rG.h - ajG.texto.alto) / 2;
  const cajasEnun: Rect[] = ajG.texto.lineas.map((l, i) => {
    const a = ctx.measureText(l).width;
    return { x: rG.x + (rG.w - a) / 2, y: yTexto + i * ajG.texto.altoLinea, w: a, h: ajG.texto.altoLinea };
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
    for (let i = 0; i <= 10; i++) {
      for (let j = 0; j <= 10; j++) {
        const x = mezclar(x0, x1, i / 10);
        const y = mezclar(y0, y1, j / 10);
        // Cuerpo del estallido (las puntas pueden pisar un borde, no una palabra).
        const caja: Rect = { x: x - r * 0.8, y: y - ry * 0.8, w: r * 1.6, h: ry * 1.6 };
        const entero: Rect = { x: x - r, y: y - ry, w: r * 2, h: ry * 2 };
        let sobreTexto = 0;
        for (const l of cajasEnun) sobreTexto += solape(entero, l);
        const c =
          6 * sobreTexto +
          8 * solape(caja, cajaOpciones) +
          4 * solape(caja, rEt) +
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
  tamT = Math.min(tamT, (W * 0.58) / ancho100('¡TIEMPO!'));
  const profT = 0.26;
  const rT = (ancho100('¡TIEMPO!') * tamT) / 2 / ((1 - profT) * 0.95) + 8;
  const aspT = acotar((tamT * 0.72) / (rT * (1 - profT) * 0.95) + 0.1, 0.42, 0.85);

  return {
    ancho: W,
    rejilla,
    arriba,
    altoBloque,
    sombra,
    hundir,
    grosor,
    casilla,
    reservaMarca,
    tamLetra,
    margenTexto,
    opciones,
    etiqueta: { r: rEt, texto: textoEt, tam: tamEt },
    globo: { r: rG, cola, texto: ajG.texto, grosor: grosorGlobo },
    bien: { ...anclar(rBien), r: rBien, tam: tamBien },
    uy: { ...anclar(rUy), r: rUy, tam: tamUy },
    tiempo: { x: W / 2, y: arriba + (altoBloque - sombra) / 2, r: rT, aspecto: aspT, tam: tamT },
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
  };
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
    const sombra = v.plana || v.apagada ? 0 : c.sombra - d;

    ctx.save();
    ctx.globalAlpha = acotar(p * 1.8, 0, 1);
    cartela(ctx, tema, r, {
      relleno: v.relleno,
      trama: v.trama,
      grosor: v.foco ? c.grosor + 1.6 : c.grosor,
      semilla: sem.opcion + i * 5,
      sombra: sombra > 0 ? { dx: sombra, dy: sombra } : null,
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
      pincelada(ctx, tema, r.x + c.casilla, r.y + 7, r.x + c.casilla + 0.6, r.y + r.h - 7, {
        grosor: 2,
        semilla: sem.opcion + i * 5 + 2,
        color: v.apagada ? tema.tintaSuave : tema.tinta,
      });
      rotulo(ctx, tema, LETRAS[i] ?? '', lx, ly, c.tamLetra, {
        familia: tema.fuenteTitulo,
        color: v.apagada ? tema.tintaSuave : tema.tinta,
        registro: v.apagada ? null : color.rojo,
        temblor: 0.5,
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
      if (o && dentro({ x: o.r.x, y: o.r.y, w: o.r.w + c.sombra, h: o.r.h + c.sombra }, x, y)) return i;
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
