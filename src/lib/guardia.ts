// Guardia anti-trampas lúdica: vigila mientras hay un reto en curso.

export type MotivoInfraccion =
  | 'salio-de-pantalla' // pestaña oculta, app en segundo plano, página congelada
  | 'perdio-foco' // la ventana perdió el foco (otra app, otra ventana, DevTools)
  | 'captura'; // Impr Pant o atajo de captura de pantalla

export interface OpcionesGuardia {
  /** Contenedor del reto: se desenfoca al instante cuando hay infracción. */
  contenedor: HTMLElement;
  /** Se llama UNA sola vez, de forma síncrona tras aplicar el velo, cuando el intento queda anulado. */
  alInfringir(motivo: MotivoInfraccion): void;
  /** ms iniciales durante los que se ignora la pérdida de foco. Por defecto 400. */
  graciaMs?: number;
}

export interface Guardia {
  readonly activa: boolean;
  /** Quita todos los escuchas y temporizadores. No quita el velo. Idempotente. */
  desactivar(): void;
}

// Estilos previos al velo, para poder revertirlos exactamente.
interface Previo {
  filter: string;
  transition: string;
  pointerEvents: string;
  ariaHidden: string | null;
}
const previos = new WeakMap<HTMLElement, Previo>();

/** Aplica el desenfoque al contenedor (también lo usa activarGuardia). */
export function ponerVelo(contenedor: HTMLElement): void {
  if (!previos.has(contenedor)) {
    previos.set(contenedor, {
      filter: contenedor.style.filter,
      transition: contenedor.style.transition,
      pointerEvents: contenedor.style.pointerEvents,
      ariaHidden: contenedor.getAttribute('aria-hidden'),
    });
  }
  contenedor.style.transition = 'none';
  contenedor.style.filter = 'blur(20px)';
  contenedor.style.pointerEvents = 'none';
  contenedor.dataset.velado = 'si';
  contenedor.setAttribute('aria-hidden', 'true');
}

/** Quita el desenfoque del contenedor. */
export function quitarVelo(contenedor: HTMLElement): void {
  const previo = previos.get(contenedor);
  contenedor.style.filter = previo ? previo.filter : '';
  contenedor.style.transition = previo ? previo.transition : '';
  contenedor.style.pointerEvents = previo ? previo.pointerEvents : '';
  delete contenedor.dataset.velado;
  if (previo && previo.ariaHidden !== null) {
    contenedor.setAttribute('aria-hidden', previo.ariaHidden);
  } else {
    contenedor.removeAttribute('aria-hidden');
  }
  previos.delete(contenedor);
}

// Coincidencia de letra/dígito por event.key y por event.code (cualquier distribución).
function esTecla(e: KeyboardEvent, caracter: string): boolean {
  const c = caracter.toLowerCase();
  const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
  const code = typeof e.code === 'string' ? e.code : '';
  if (key === c) return true;
  if (/^[a-z]$/.test(c)) return code === 'Key' + c.toUpperCase();
  if (/^[0-9]$/.test(c)) return code === 'Digit' + c;
  return false;
}

function algunaDe(e: KeyboardEvent, caracteres: string): boolean {
  for (const c of caracteres) if (esTecla(e, c)) return true;
  return false;
}

function esPrintScreen(e: KeyboardEvent): boolean {
  return e.key === 'PrintScreen' || e.code === 'PrintScreen';
}

function esAtajoCaptura(e: KeyboardEvent): boolean {
  if (esPrintScreen(e)) return true;
  if (e.metaKey && e.shiftKey && algunaDe(e, '3456s')) return true;
  return false;
}

function esAtajoBloqueado(e: KeyboardEvent): boolean {
  if (e.key === 'F12' || e.code === 'F12') return true;
  const ctrlOCmd = e.ctrlKey || e.metaKey;
  if (ctrlOCmd && !e.altKey && algunaDe(e, 'cxaspu')) return true;
  if (e.ctrlKey && e.shiftKey && algunaDe(e, 'ijck')) return true;
  if (e.metaKey && e.altKey && algunaDe(e, 'ijuc')) return true;
  return false;
}

export function activarGuardia(opciones: OpcionesGuardia): Guardia {
  const { contenedor, alInfringir } = opciones;
  const graciaMs = typeof opciones.graciaMs === 'number' ? opciones.graciaMs : 400;
  const control = new AbortController();
  const signal = control.signal;
  // Reloj monótono (no depende del reloj del dispositivo), con respaldo a Date.now
  const reloj = (): number =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  const inicio = reloj();
  const enGracia = (): boolean => reloj() - inicio < graciaMs;

  let activa = true;
  let infringido = false;
  let sondeo: ReturnType<typeof setInterval> | undefined;
  let lecturasSinFoco = 0;
  let armado = false; // el sondeo solo fía si alguna vez leyó true

  const raiz = typeof document !== 'undefined' ? document.documentElement : undefined;
  if (raiz && raiz.classList) raiz.classList.add('reto-activo');

  function desactivar(): void {
    if (!activa) return;
    activa = false;
    control.abort();
    if (sondeo !== undefined) {
      clearInterval(sondeo);
      sondeo = undefined;
    }
    if (raiz && raiz.classList) raiz.classList.remove('reto-activo');
  }

  function infringir(motivo: MotivoInfraccion): void {
    if (!activa || infringido) return;
    infringido = true;
    ponerVelo(contenedor);
    desactivar();
    alInfringir(motivo);
  }

  const opt = { capture: true, signal };
  const bloquear = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
  };

  // Salida de pantalla
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState !== 'visible') infringir('salio-de-pantalla');
    },
    { signal },
  );
  window.addEventListener('pagehide', () => infringir('salio-de-pantalla'), { signal });
  document.addEventListener('freeze', () => infringir('salio-de-pantalla'), { signal });

  // Pérdida de foco
  window.addEventListener(
    'blur',
    () => {
      if (!enGracia()) infringir('perdio-foco');
    },
    { signal },
  );
  if (typeof document.hasFocus === 'function') {
    sondeo = setInterval(() => {
      if (enGracia()) {
        lecturasSinFoco = 0;
        return;
      }
      let tieneFoco = true;
      try {
        tieneFoco = document.hasFocus();
      } catch {
        tieneFoco = true;
      }
      if (tieneFoco) armado = true;
      lecturasSinFoco = tieneFoco ? 0 : lecturasSinFoco + 1;
      if (armado && lecturasSinFoco >= 2) infringir('perdio-foco');
    }, 400);
  }

  // Capturas e impresión
  window.addEventListener('beforeprint', () => infringir('captura'), { signal });

  // Teclado: capturas anulan; atajos de inspección/copia se bloquean
  const alTeclado = (evento: Event, esKeydown: boolean): void => {
    const e = evento as KeyboardEvent;
    if (esAtajoCaptura(e)) {
      infringir('captura');
      return;
    }
    if (esKeydown && esAtajoBloqueado(e)) bloquear(e);
  };
  window.addEventListener('keydown', (e) => alTeclado(e, true), opt);
  window.addEventListener('keyup', (e) => alTeclado(e, false), opt);

  // Eventos del navegador que se bloquean sin anular
  for (const nombre of ['contextmenu', 'copy', 'cut', 'selectstart', 'dragstart']) {
    document.addEventListener(nombre, bloquear, opt);
  }

  return {
    get activa() {
      return activa;
    },
    desactivar,
  };
}
