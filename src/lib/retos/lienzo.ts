/**
 * Utilidades de lienzo compartidas por todos los retos.
 *
 * Propiedades CSS personalizadas que lee `leerTema` (definidas en el CSS de la página):
 *   --lz-fondo, --lz-superficie, --lz-superficie-alta,
 *   --lz-tinta, --lz-tinta-suave, --lz-tinta-superficie,
 *   --lz-linea, --lz-acento, --lz-acierto, --lz-error,
 *   --lz-paleta-1 ... --lz-paleta-5 (las vacías se omiten),
 *   --lz-fuente-titulo, --lz-fuente-texto, --lz-fuente-marca.
 * Si falta alguna se usa un valor de respaldo sobrio.
 */
import type { TemaLienzo } from '../tipos';

const RESPALDO = {
  fondo: '#1c1a17',
  superficie: '#2c2924',
  superficieAlta: '#3a362f',
  tinta: '#f3ede2',
  tintaSuave: '#b9b0a0',
  tintaSuperficie: '#f3ede2',
  linea: '#5a5448',
  acento: '#d9822b',
  acierto: '#5fae6e',
  error: '#d0584c',
  paleta: ['#c9a227', '#4f8a8b', '#b5523b', '#7a6fa8'],
  fuenteTitulo: 'Georgia, serif',
  fuenteTexto: 'system-ui, sans-serif',
  fuenteMarca: 'system-ui, sans-serif',
};

/** Lee el tema desde propiedades CSS personalizadas del elemento (estilo computado). */
export function leerTema(elemento: Element): TemaLienzo {
  let estilo: CSSStyleDeclaration | null = null;
  try {
    estilo = getComputedStyle(elemento);
  } catch {
    estilo = null;
  }
  const crudo = (nombre: string): string => {
    try {
      return estilo ? String(estilo.getPropertyValue(nombre) ?? '').trim() : '';
    } catch {
      return '';
    }
  };
  const leer = (nombre: string, respaldo: string): string => crudo(nombre) || respaldo;
  const paleta: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const v = crudo(`--lz-paleta-${i}`);
    if (v) paleta.push(v);
  }
  return {
    fondo: leer('--lz-fondo', RESPALDO.fondo),
    superficie: leer('--lz-superficie', RESPALDO.superficie),
    superficieAlta: leer('--lz-superficie-alta', RESPALDO.superficieAlta),
    tinta: leer('--lz-tinta', RESPALDO.tinta),
    tintaSuave: leer('--lz-tinta-suave', RESPALDO.tintaSuave),
    tintaSuperficie: leer('--lz-tinta-superficie', RESPALDO.tintaSuperficie),
    linea: leer('--lz-linea', RESPALDO.linea),
    acento: leer('--lz-acento', RESPALDO.acento),
    acierto: leer('--lz-acierto', RESPALDO.acierto),
    error: leer('--lz-error', RESPALDO.error),
    paleta: paleta.length ? paleta : RESPALDO.paleta.slice(),
    fuenteTitulo: leer('--lz-fuente-titulo', RESPALDO.fuenteTitulo),
    fuenteTexto: leer('--lz-fuente-texto', RESPALDO.fuenteTexto),
    fuenteMarca: leer('--lz-fuente-marca', RESPALDO.fuenteMarca),
  };
}

export interface Superficie {
  readonly ctx: CanvasRenderingContext2D;
  /** Tamaño en píxeles CSS. */
  readonly ancho: number;
  readonly alto: number;
  readonly dpr: number;
  liberar(): void;
}

/**
 * Ajusta el búfer del lienzo a su tamaño CSS × devicePixelRatio (máx. 3), deja el contexto
 * escalado para dibujar en píxeles CSS y vuelve a ajustarlo con ResizeObserver.
 * `alCambiar` se llama tras cada ajuste (incluido el primero).
 */
export function prepararSuperficie(
  lienzo: HTMLCanvasElement,
  alCambiar?: (s: Superficie) => void,
): Superficie {
  const ctx = lienzo.getContext('2d') as CanvasRenderingContext2D;
  let ancho = 320;
  let alto = 400;
  let dpr = 1;
  let observador: ResizeObserver | null = null;
  let liberada = false;

  const superficie: Superficie = {
    ctx,
    get ancho() { return ancho; },
    get alto() { return alto; },
    get dpr() { return dpr; },
    liberar() {
      liberada = true;
      if (observador) {
        observador.disconnect();
        observador = null;
      }
    },
  };

  const ajustar = (): void => {
    if (liberada) return;
    const caja = lienzo.getBoundingClientRect();
    ancho = caja.width > 0 ? caja.width : 320;
    alto = caja.height > 0 ? caja.height : 400;
    const real = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
    dpr = Math.min(3, real);
    lienzo.width = Math.max(1, Math.round(ancho * dpr));
    lienzo.height = Math.max(1, Math.round(alto * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    alCambiar?.(superficie);
  };

  ajustar();
  if (typeof ResizeObserver !== 'undefined') {
    observador = new ResizeObserver(() => ajustar());
    observador.observe(lienzo);
  }
  return superficie;
}

/** Bucle requestAnimationFrame. `dt` en segundos, acotado a 0.05. */
export function bucle(paso: (dt: number, tiempo: number) => void): { detener(): void } {
  let activo = true;
  let id = 0;
  let previo: number | null = null;
  const cuadro = (t: number): void => {
    if (!activo) return;
    const dt = previo === null ? 0 : Math.min(0.05, Math.max(0, (t - previo) / 1000));
    previo = t;
    paso(dt, t / 1000);
    if (activo) id = requestAnimationFrame(cuadro);
  };
  id = requestAnimationFrame(cuadro);
  return {
    detener() {
      if (!activo) return;
      activo = false;
      cancelAnimationFrame(id);
    },
  };
}

export interface PunteroLienzo { x: number; y: number; id: number }
export interface ManejadoresPuntero {
  abajo?(p: PunteroLienzo): void;
  mover?(p: PunteroLienzo): void;
  arriba?(p: PunteroLienzo): void;
  cancelar?(): void;
}

/**
 * Eventos de puntero (ratón, dedo, lápiz) con coordenadas en píxeles CSS relativas al lienzo.
 * Fija `touch-action: none`, captura el puntero al pulsar y evita desplazamiento y menú contextual.
 */
export function escucharPuntero(
  lienzo: HTMLCanvasElement,
  m: ManejadoresPuntero,
): { liberar(): void } {
  const control = new AbortController();
  const senal = control.signal;
  lienzo.style.touchAction = 'none';

  const punto = (e: PointerEvent): PunteroLienzo => {
    const caja = lienzo.getBoundingClientRect();
    return { x: e.clientX - caja.left, y: e.clientY - caja.top, id: e.pointerId };
  };

  lienzo.addEventListener('pointerdown', (e) => {
    try { lienzo.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
    e.preventDefault();
    m.abajo?.(punto(e));
  }, { signal: senal });
  lienzo.addEventListener('pointermove', (e) => {
    m.mover?.(punto(e));
  }, { signal: senal });
  lienzo.addEventListener('pointerup', (e) => {
    try { lienzo.releasePointerCapture(e.pointerId); } catch { /* ya liberado */ }
    m.arriba?.(punto(e));
  }, { signal: senal });
  lienzo.addEventListener('pointercancel', () => {
    m.cancelar?.();
  }, { signal: senal });
  lienzo.addEventListener('contextmenu', (e) => e.preventDefault(), { signal: senal });
  lienzo.addEventListener('touchstart', (e) => e.preventDefault(), { signal: senal, passive: false });

  return { liberar() { control.abort(); } };
}

/** Teclado sobre el lienzo (que debe ser enfocable). Devolver true marca la tecla como usada. */
export function escucharTeclado(
  lienzo: HTMLCanvasElement,
  alPulsar: (e: KeyboardEvent) => boolean | void,
): { liberar(): void } {
  const control = new AbortController();
  lienzo.addEventListener('keydown', (e) => {
    if (alPulsar(e) === true) e.preventDefault();
  }, { signal: control.signal });
  return { liberar() { control.abort(); } };
}

export interface TextoAjustado { lineas: string[]; tamano: number; altoLinea: number; alto: number }
export interface OpcionesTexto {
  familia: string;
  peso?: number | string;
  tamanoMax: number;
  tamanoMin: number;
  anchoMax: number;
  altoMax?: number;
  interlineado?: number;
  maxLineas?: number;
}

/** Cadena `font` de canvas bien formada: fuente(700, 32, '"Besley", serif') da '700 32px "Besley", serif'. */
export function fuente(peso: number | string, tamano: number, familia: string): string {
  return `${peso} ${tamano}px ${familia}`;
}

/** Parte por palabras (y por caracteres si una palabra no cabe) con el font ya fijado en ctx. */
function partir(ctx: CanvasRenderingContext2D, texto: string, anchoMax: number): string[] {
  const medir = (s: string): number => ctx.measureText(s).width;
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of palabras) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (medir(prueba) <= anchoMax) {
      actual = prueba;
      continue;
    }
    if (actual) {
      lineas.push(actual);
      actual = '';
    }
    if (medir(palabra) <= anchoMax) {
      actual = palabra;
      continue;
    }
    // Palabra demasiado larga: se parte por caracteres (al menos uno por línea).
    let trozo = '';
    for (const car of Array.from(palabra)) {
      if (trozo && medir(trozo + car) > anchoMax) {
        lineas.push(trozo);
        trozo = car;
      } else {
        trozo += car;
      }
    }
    actual = trozo;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/**
 * Parte `texto` en líneas para que quepa en `anchoMax`, bajando el tamaño de `tamanoMax`
 * hacia `tamanoMin` (pasos de 1 px) hasta que quepa en `altoMax` / `maxLineas`.
 * Nunca devuelve líneas vacías. Deja `ctx.font` en el tamaño final.
 */
export function ajustarTexto(ctx: CanvasRenderingContext2D, texto: string, o: OpcionesTexto): TextoAjustado {
  const peso = o.peso ?? 400;
  const inter = o.interlineado ?? 1.25;
  const max = Math.max(1, Math.round(Math.max(o.tamanoMax, o.tamanoMin)));
  const min = Math.max(1, Math.round(Math.min(o.tamanoMax, o.tamanoMin)));
  let resultado: TextoAjustado | null = null;
  for (let t = max; t >= min; t--) {
    ctx.font = fuente(peso, t, o.familia);
    const lineas = partir(ctx, texto, o.anchoMax);
    const altoLinea = t * inter;
    resultado = { lineas, tamano: t, altoLinea, alto: lineas.length * altoLinea };
    const cabeAlto = o.altoMax === undefined || resultado.alto <= o.altoMax;
    const cabeLineas = o.maxLineas === undefined || lineas.length <= o.maxLineas;
    if (cabeAlto && cabeLineas) break;
  }
  return resultado as TextoAjustado;
}

/** Dibuja las líneas de un TextoAjustado. `y` es el borde superior del bloque. */
export function pintarTexto(
  ctx: CanvasRenderingContext2D,
  t: TextoAjustado,
  x: number,
  y: number,
  alineacion: 'left' | 'center' | 'right' = 'left',
): void {
  ctx.textAlign = alineacion;
  ctx.textBaseline = 'middle';
  for (let i = 0; i < t.lineas.length; i++) {
    ctx.fillText(t.lineas[i], x, y + t.altoLinea * (i + 0.5));
  }
}

/** Traza (sin rellenar) un rectángulo de esquinas redondeadas; acota el radio a la mitad del lado menor. */
export function rectRedondeado(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
): void {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

export interface Rect { x: number; y: number; w: number; h: number }
export function dentro(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/** Curvas de aceleración: t en [0,1] a [0,1]. */
export function salidaExpo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.pow(2, -10 * t);
}
export function entradaSalida(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function acotar(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
export function mezclar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** ¿La persona pidió menos movimiento? */
export function movimientoReducido(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Espera a que estén cargadas las tres familias del tema, con un tope de `limiteMs`. Nunca rechaza. */
export function esperarFuentes(
  tema: TemaLienzo,
  limiteMs = 1500,
  pesos: ReadonlyArray<number | string> = [400, 700, 900],
): Promise<void> {
  return new Promise<void>((resolver) => {
    const fuentes = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fuentes || typeof fuentes.load !== 'function') {
      resolver();
      return;
    }
    const temporizador = setTimeout(resolver, limiteMs);
    const familias = Array.from(new Set([tema.fuenteTitulo, tema.fuenteTexto, tema.fuenteMarca]));
    const cargas: Promise<unknown>[] = [];
    for (const f of familias) {
      for (const p of pesos) {
        try {
          cargas.push(Promise.resolve(fuentes.load(fuente(p, 16, f))).catch(() => []));
        } catch {
          cargas.push(Promise.resolve([]));
        }
      }
    }
    Promise.all(cargas)
      .catch(() => undefined)
      .then(() => {
        clearTimeout(temporizador);
        resolver();
      });
  });
}
