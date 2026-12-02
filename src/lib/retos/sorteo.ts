/**
 * Sorteo del reto: una de tres categorías al azar, y nunca el mismo reto
 * (ni el mismo tipo de pregunta, ni el mismo minijuego) que en el intento anterior.
 */
import type { CategoriaReto, FuenteAzar, Pregunta } from '../tipos';
import { elegir } from '../azar';
import { generarMatematicas } from './matematicas';
import { preguntaDeCultura } from './cultura';

export const JUEGOS = ['memoria', 'atrapar', 'deslizante'] as const;
export type IdJuego = (typeof JUEGOS)[number];

export type Reto =
  | { tipo: 'pregunta'; id: string; categoria: 'matematicas' | 'cultura'; pregunta: Pregunta }
  | { tipo: 'minijuego'; id: string; categoria: 'minijuego'; juego: IdJuego };

export interface Historial {
  /** Id del último reto presentado, o null si no hubo ninguno. */
  ultimoReto: string | null;
  /** Ids ya presentados, los más recientes al final. */
  vistos: readonly string[];
}

const CATEGORIAS: readonly CategoriaReto[] = ['matematicas', 'cultura', 'minijuego'];

/** 'mat:porcentaje:…' → 'porcentaje';  'juego:memoria' → 'memoria';  'cin-07' → 'cin'. */
function rasgoDe(id: string | null): { categoria: CategoriaReto | null; rasgo: string | null } {
  if (!id) return { categoria: null, rasgo: null };
  if (id.startsWith('mat:')) return { categoria: 'matematicas', rasgo: id.split(':')[1] ?? null };
  if (id.startsWith('juego:')) return { categoria: 'minijuego', rasgo: id.slice('juego:'.length) };
  return { categoria: 'cultura', rasgo: id.split('-')[0] ?? null };
}

const TEMA_POR_PREFIJO: Record<string, string> = {
  cie: 'ciencia',
  his: 'historia',
  art: 'arte',
  cin: 'cine',
  geo: 'geografia',
  mus: 'musica',
};

export function sortearReto(azar: FuenteAzar, historial: Historial): Reto {
  const anterior = rasgoDe(historial.ultimoReto);
  const categoria = elegir(azar, CATEGORIAS);

  if (categoria === 'minijuego') {
    const disponibles = JUEGOS.filter((j) => !(anterior.categoria === 'minijuego' && j === anterior.rasgo));
    const juego = elegir(azar, disponibles);
    return { tipo: 'minijuego', id: `juego:${juego}`, categoria, juego };
  }

  if (categoria === 'matematicas') {
    const evitar = anterior.categoria === 'matematicas' ? (anterior.rasgo ?? undefined) : undefined;
    let pregunta = generarMatematicas(azar, evitar);
    // Por si el azar repite exactamente el último enunciado.
    for (let i = 0; i < 5 && pregunta.id === historial.ultimoReto; i++) {
      pregunta = generarMatematicas(azar, evitar);
    }
    return { tipo: 'pregunta', id: pregunta.id, categoria, pregunta };
  }

  const evitarTema =
    anterior.categoria === 'cultura' && anterior.rasgo ? TEMA_POR_PREFIJO[anterior.rasgo] : undefined;
  const pregunta = preguntaDeCultura(azar, historial.vistos, evitarTema);
  return { tipo: 'pregunta', id: pregunta.id, categoria: 'cultura', pregunta };
}
