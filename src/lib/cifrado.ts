/**
 * Ofuscación de las cartas dentro del sitio publicado.
 *
 * Al compilar, cada carta se guarda como un bloque ilegible; el navegador solo
 * descifra la del día que se acaba de ganar. Es disuasión, no seguridad: evita
 * que las cartas aparezcan en claro en "ver código fuente" o al buscar en la
 * página, pero el sitio es estático y quien lea este archivo puede revertirlo.
 */

export interface CartaLista {
  dia: number;
  titulo: string;
  saludo: string;
  parrafos: string[];
  despedida: string;
  firma: string;
  posdata?: string;
}

const SAL = 0x5ca1ab1e;

/** Generador determinista (mulberry32) que hace de flujo de claves. */
function flujo(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) & 0xff;
  };
}

function mezclar(bytes: Uint8Array, dia: number): Uint8Array {
  const siguiente = flujo(SAL ^ Math.imul(dia, 0x9e3779b1));
  const salida = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) salida[i] = bytes[i]! ^ siguiente();
  return salida;
}

function aBase64(bytes: Uint8Array): string {
  let binario = '';
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario);
}

function deBase64(texto: string): Uint8Array {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

/** Se usa al compilar. */
export function sellar(carta: CartaLista): string {
  const bytes = new TextEncoder().encode(JSON.stringify(carta));
  return aBase64(mezclar(bytes, carta.dia));
}

/** Se usa en el navegador, solo para la carta recién ganada o ya abierta. */
export function abrir(bloque: string, dia: number): CartaLista | null {
  try {
    const texto = new TextDecoder().decode(mezclar(deBase64(bloque), dia));
    const carta = JSON.parse(texto) as CartaLista;
    return carta.dia === dia ? carta : null;
  } catch {
    return null;
  }
}
