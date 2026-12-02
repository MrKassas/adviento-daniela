/** Utilidades de azar. Toda la aleatoriedad del calendario pasa por una FuenteAzar. */
import type { FuenteAzar } from './tipos';

/** Fuente por defecto: criptográfica si existe, Math.random si no. */
export const azarDelSistema: FuenteAzar = () => {
  try {
    const caja = new Uint32Array(1);
    globalThis.crypto.getRandomValues(caja);
    return caja[0]! / 2 ** 32;
  } catch {
    return Math.random();
  }
};

/** Entero uniforme en [min, max], ambos incluidos. */
export function entero(azar: FuenteAzar, min: number, max: number): number {
  return min + Math.floor(azar() * (max - min + 1));
}

/** Un elemento al azar de una lista no vacía. */
export function elegir<T>(azar: FuenteAzar, lista: readonly T[]): T {
  return lista[Math.floor(azar() * lista.length)]!;
}

/** Copia barajada (Fisher-Yates). */
export function barajar<T>(azar: FuenteAzar, lista: readonly T[]): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j]!, copia[i]!];
  }
  return copia;
}
