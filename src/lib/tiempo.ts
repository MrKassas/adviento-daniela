/**
 * Hora real a prueba de adelantar el reloj del dispositivo.
 * La fecha de hoy sale de una fuente de red; Date.now() nunca se usa para decidirla.
 */
import type { FechaCivil } from './tipos';

export const ANIO_CALENDARIO = 2026;
export const MES_CALENDARIO = 12;
export const DIAS_CALENDARIO = 24;

export type FuenteHora = 'timeapi' | 'timenow' | 'worldtimeapi' | 'servidor' | 'memoria' | 'ninguna';

export interface Reloj {
  /** true si la hora salió de una fuente de red en esta sesión. */
  verificado: boolean;
  fuente: FuenteHora;
  /** Instante real actual en ms epoch, o null si no hay referencia. Avanza con performance.now(). */
  ahoraMs(): number | null;
  /** Fecha civil actual en America/Bogota, o null si no hay referencia. */
  hoy(): FechaCivil | null;
}

export interface OpcionesReloj {
  /** URL del mismo origen a la que hacer HEAD para leer la cabecera Date. */
  urlServidor?: string;
  /** Tiempo límite por fuente, en ms. Por defecto 5000. */
  tiempoLimiteMs?: number;
  /** Solo pruebas / desarrollo: fuerza un instante y lo marca como verificado. */
  simularMs?: number;
}

const CLAVE_HORA = 'adviento-daniela:ultima-hora-verificada';
const DESFASE_BOGOTA_MS = -5 * 3600 * 1000; // UTC−5 fijo, sin horario de verano
const MIN_VALIDO = Date.UTC(2026, 0, 1);
const MAX_VALIDO = Date.UTC(2031, 0, 1);

function razonable(ms: number): boolean {
  return typeof ms === 'number' && Number.isFinite(ms) && ms >= MIN_VALIDO && ms < MAX_VALIDO;
}

/** Fecha civil en Bogotá para un instante en ms epoch. */
export function fechaEnBogota(ms: number): FechaCivil {
  const d = new Date(ms + DESFASE_BOGOTA_MS);
  return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
}

/** ¿El día `dia` (1–24) de diciembre de 2026 ya llegó según `hoy`? */
export function diaDisponible(dia: number, hoy: FechaCivil | null): boolean {
  if (!hoy || !Number.isInteger(dia) || dia < 1 || dia > DIAS_CALENDARIO) return false;
  if (hoy.anio !== ANIO_CALENDARIO) return hoy.anio > ANIO_CALENDARIO;
  if (hoy.mes !== MES_CALENDARIO) return hoy.mes > MES_CALENDARIO;
  return hoy.dia >= dia;
}

/** Ms que faltan para la medianoche de Bogotá en que se abre `dia`; 0 si ya llegó; null sin referencia. */
export function faltaParaDia(dia: number, ahoraMs: number | null): number | null {
  if (ahoraMs === null || !Number.isFinite(ahoraMs)) return null;
  if (!Number.isInteger(dia) || dia < 1 || dia > DIAS_CALENDARIO) return null;
  const apertura = Date.UTC(ANIO_CALENDARIO, MES_CALENDARIO - 1, dia) - DESFASE_BOGOTA_MS;
  return Math.max(0, apertura - ahoraMs);
}

// ---------- almacenamiento ----------

function leerGuardado(): number | null {
  try {
    const bruto = globalThis.localStorage?.getItem(CLAVE_HORA);
    if (bruto == null) return null;
    const n = Number(bruto);
    return razonable(n) ? n : null;
  } catch {
    return null;
  }
}

function guardarMaximo(ms: number): void {
  try {
    const previo = leerGuardado();
    const nuevo = previo !== null && previo > ms ? previo : ms;
    globalThis.localStorage?.setItem(CLAVE_HORA, String(Math.floor(nuevo)));
  } catch {
    /* almacenamiento no disponible: se ignora */
  }
}

// ---------- fuentes de red ----------

type Fuente = { nombre: FuenteHora; leer: (señal: AbortSignal) => Promise<number> };

async function pedirJson(url: string, señal: AbortSignal): Promise<any> {
  const res = await fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: señal });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/** timeapi.io: devuelve hora LOCAL de Bogotá por componentes; se suma 5 h para obtener UTC. */
export function parsearTimeApi(c: any): number {
  const ms = Date.UTC(
    Number(c.year), Number(c.month) - 1, Number(c.day),
    Number(c.hour), Number(c.minute), Number(c.seconds), Number(c.milliSeconds ?? 0),
  ) - DESFASE_BOGOTA_MS;
  return ms;
}

/** Formato worldtimeapi / time.now: `utc_datetime` o `unixtime` (segundos). */
export function parsearUnix(c: any): number {
  if (typeof c?.utc_datetime === 'string') {
    const t = Date.parse(c.utc_datetime);
    if (Number.isFinite(t)) return t;
  }
  return Number(c?.unixtime) * 1000;
}

function fuentesDeRed(urlServidor?: string): Fuente[] {
  const lista: Fuente[] = [
    {
      nombre: 'timeapi',
      leer: async (s) => parsearTimeApi(await pedirJson('https://timeapi.io/api/time/current/zone?timeZone=America%2FBogota', s)),
    },
    {
      nombre: 'timenow',
      leer: async (s) => parsearUnix(await pedirJson('https://time.now/developer/api/timezone/America/Bogota', s)),
    },
    {
      nombre: 'worldtimeapi',
      leer: async (s) => parsearUnix(await pedirJson('https://worldtimeapi.org/api/timezone/America/Bogota', s)),
    },
  ];
  if (urlServidor) {
    lista.push({
      nombre: 'servidor',
      leer: async (s) => {
        const sep = urlServidor.includes('?') ? '&' : '?';
        const url = urlServidor + sep + 'nc=' + Math.random().toString(36).slice(2);
        const res = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: s });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const cabecera = res.headers.get('date');
        if (!cabecera) throw new Error('sin cabecera Date');
        return Date.parse(cabecera);
      },
    });
  }
  return lista;
}

/** Lanza una fuente con límite de tiempo; rechaza si falla, es lenta o da un valor absurdo. */
function consultar(f: Fuente, limiteMs: number, controladores: AbortController[]): Promise<{ ms: number; nombre: FuenteHora }> {
  const ctl = new AbortController();
  controladores.push(ctl);
  return new Promise((resolver, rechazar) => {
    const temporizador = setTimeout(() => {
      ctl.abort();
      rechazar(new Error('tiempo agotado'));
    }, limiteMs);
    f.leer(ctl.signal).then(
      (ms) => {
        clearTimeout(temporizador);
        if (razonable(ms)) resolver({ ms, nombre: f.nombre });
        else rechazar(new Error('instante absurdo'));
      },
      (e) => {
        clearTimeout(temporizador);
        rechazar(e);
      },
    );
  });
}

// ---------- relojes ----------

function relojAnclado(base: number, fuente: FuenteHora): Reloj {
  const ancla = performance.now();
  const ahoraMs = () => base + (performance.now() - ancla);
  return { verificado: true, fuente, ahoraMs, hoy: () => fechaEnBogota(ahoraMs()) };
}

function relojCongelado(ms: number | null): Reloj {
  if (ms === null) {
    return { verificado: false, fuente: 'ninguna', ahoraMs: () => null, hoy: () => null };
  }
  return { verificado: false, fuente: 'memoria', ahoraMs: () => ms, hoy: () => fechaEnBogota(ms) };
}

export async function sincronizarReloj(opciones: OpcionesReloj = {}): Promise<Reloj> {
  try {
    if (typeof opciones.simularMs === 'number' && Number.isFinite(opciones.simularMs)) {
      return relojAnclado(opciones.simularMs, 'servidor');
    }
    const limite = opciones.tiempoLimiteMs ?? 5000;
    const controladores: AbortController[] = [];
    try {
      const ganadora = await Promise.any(
        fuentesDeRed(opciones.urlServidor).map((f) => consultar(f, limite, controladores)),
      );
      const reloj = relojAnclado(ganadora.ms, ganadora.nombre);
      guardarMaximo(ganadora.ms);
      return reloj;
    } catch {
      return relojCongelado(leerGuardado());
    } finally {
      for (const c of controladores) c.abort();
    }
  } catch {
    return relojCongelado(null);
  }
}
