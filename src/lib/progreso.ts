/** Progreso del calendario en localStorage (con respaldo en memoria). */

export interface Progreso {
  /** Días (1–24) cuya carta ya se desbloqueó, ordenados. */
  abiertos: number[];
  /** Ids de retos ya presentados (los más recientes al final, máximo 240). */
  vistos: string[];
  /** Id del último reto presentado. */
  ultimoReto: string | null;
  /** Intentos fallidos por día: { "3": 2 }. */
  intentos: Record<string, number>;
}

const CLAVE = 'adviento-daniela:progreso:v1';
const MAX_VISTOS = 240;

function vacio(): Progreso {
  return { abiertos: [], vistos: [], ultimoReto: null, intentos: {} };
}

// Respaldo si localStorage no está disponible.
let enMemoria: Progreso = vacio();

function diaValido(d: unknown): d is number {
  return typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 24;
}

function validar(bruto: unknown): Progreso {
  const p = vacio();
  if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) return p;
  const o = bruto as Record<string, unknown>;
  if (Array.isArray(o.abiertos)) {
    p.abiertos = [...new Set(o.abiertos.filter(diaValido))].sort((a, b) => a - b);
  }
  if (Array.isArray(o.vistos)) {
    p.vistos = o.vistos.filter((x): x is string => typeof x === 'string').slice(-MAX_VISTOS);
  }
  if (typeof o.ultimoReto === 'string') p.ultimoReto = o.ultimoReto;
  if (typeof o.intentos === 'object' && o.intentos !== null && !Array.isArray(o.intentos)) {
    for (const [k, v] of Object.entries(o.intentos as Record<string, unknown>)) {
      if (diaValido(Number(k)) && typeof v === 'number' && Number.isInteger(v) && v > 0) p.intentos[k] = v;
    }
  }
  return p;
}

function almacen(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function leerProgreso(): Progreso {
  try {
    const a = almacen();
    if (!a) return validar(enMemoria);
    const bruto = a.getItem(CLAVE);
    if (bruto === null) return vacio();
    return validar(JSON.parse(bruto));
  } catch {
    return vacio();
  }
}

function guardar(p: Progreso): Progreso {
  enMemoria = p;
  try {
    almacen()?.setItem(CLAVE, JSON.stringify(p));
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
  return p;
}

export function estaAbierto(dia: number): boolean {
  return diaValido(dia) && leerProgreso().abiertos.includes(dia);
}

export function marcarAbierto(dia: number): Progreso {
  const p = leerProgreso();
  if (!diaValido(dia) || p.abiertos.includes(dia)) return p;
  p.abiertos = [...p.abiertos, dia].sort((a, b) => a - b);
  return guardar(p);
}

export function registrarReto(id: string): Progreso {
  const p = leerProgreso();
  if (typeof id !== 'string' || id === '') return p;
  p.vistos = [...p.vistos.filter((x) => x !== id), id].slice(-MAX_VISTOS);
  p.ultimoReto = id;
  return guardar(p);
}

export function registrarIntentoFallido(dia: number): Progreso {
  const p = leerProgreso();
  if (!diaValido(dia)) return p;
  p.intentos[String(dia)] = (p.intentos[String(dia)] ?? 0) + 1;
  return guardar(p);
}

export function reiniciarProgreso(): void {
  enMemoria = vacio();
  try {
    almacen()?.removeItem(CLAVE);
  } catch {
    /* ignorar */
  }
}
