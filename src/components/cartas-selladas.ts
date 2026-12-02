/**
 * Prepara las 24 cartas al compilar: las convierte en CartaLista y las sella.
 * Nunca llegan en claro al HTML; el navegador abre solo la que se ganó.
 */
import { CARTAS, DESPEDIDA, FIRMA, MARCADOR, SALUDO, type Carta } from '../data/cartas';
import { sellar, type CartaLista } from '../lib/cifrado';
import { diasSinGarabato } from './garabatos';

/** Párrafos separados por líneas en blanco; los saltos simples se conservan. */
function parrafos(texto: string): string[] {
  return texto
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((p) =>
      p
        .split('\n')
        .map((linea) => linea.trimEnd())
        .join('\n')
        .trim(),
    )
    .filter((p) => p.length > 0);
}

function lista(c: Carta): CartaLista {
  const carta: CartaLista = {
    dia: c.dia,
    titulo: c.titulo.trim(),
    saludo: (c.saludo ?? SALUDO).trim(),
    parrafos: parrafos(c.texto),
    despedida: (c.despedida ?? DESPEDIDA).trim(),
    firma: (c.firma ?? FIRMA).trim(),
  };
  const posdata = c.posdata?.trim();
  if (posdata) carta.posdata = posdata;
  return carta;
}

/** ¿Algo propio de esta carta (título, texto, posdata o sus propios saludo/despedida/firma) sigue sin escribir? */
function tieneMarcador(c: Carta): boolean {
  const propios = [c.titulo, c.texto, c.posdata, c.saludo, c.despedida, c.firma];
  return propios.some((t) => typeof t === 'string' && t.includes(MARCADOR));
}

let avisado = false;

/** Bloques sellados por día ({"1": "…", …}) y avisos de compilación, una vez por proceso. */
export function cartasSelladas(): Record<string, string> {
  const bloques: Record<string, string> = {};
  const pendientes: number[] = [];
  for (const c of CARTAS) {
    if (tieneMarcador(c)) pendientes.push(c.dia);
    bloques[String(c.dia)] = sellar(lista(c));
  }

  if (!avisado) {
    avisado = true;
    if (pendientes.length > 0) {
      console.warn(
        `[adviento] Cartas con texto por escribir (${MARCADOR}): ${pendientes.length === CARTAS.length ? `las ${CARTAS.length}` : 'días ' + pendientes.join(', ')}.`,
      );
    }
    const generales = { SALUDO, DESPEDIDA, FIRMA };
    const sinEscribir = Object.entries(generales)
      .filter(([, valor]) => valor.includes(MARCADOR))
      .map(([nombre]) => nombre);
    if (sinEscribir.length > 0) {
      console.warn(`[adviento] Falta escribir en cartas.ts: ${sinEscribir.join(', ')}.`);
    }
    const sinDibujo = diasSinGarabato();
    if (sinDibujo.length > 0) {
      console.warn(`[adviento] Viñetas sin garabato: días ${sinDibujo.join(', ')}.`);
    }
  }
  return bloques;
}
