/** Convierte una entrada del banco de trivia en una pregunta lista para el lienzo. */
import type { FuenteAzar, Pregunta, TemaCultura } from '../tipos';
import { TRIVIA } from '../../data/trivia';
import { barajar, elegir } from '../azar';

const ETIQUETAS: Record<TemaCultura, string> = {
  ciencia: 'Ciencia',
  historia: 'Historia',
  arte: 'Arte',
  cine: 'Cine',
  geografia: 'Geografía',
  musica: 'Música',
};

/**
 * Elige una pregunta de cultura general que no esté en `vistos`.
 * Si ya se vieron todas, vuelve a empezar evitando solo la última.
 * `evitarTema` impide repetir el tema del intento anterior.
 */
export function preguntaDeCultura(
  azar: FuenteAzar,
  vistos: readonly string[] = [],
  evitarTema?: string,
): Pregunta {
  const yaVistas = new Set(vistos);
  const ultima = vistos[vistos.length - 1];

  let candidatas = TRIVIA.filter((e) => !yaVistas.has(e.id) && e.tema !== evitarTema);
  if (candidatas.length === 0) candidatas = TRIVIA.filter((e) => !yaVistas.has(e.id));
  if (candidatas.length === 0) candidatas = TRIVIA.filter((e) => e.id !== ultima && e.tema !== evitarTema);
  if (candidatas.length === 0) candidatas = TRIVIA.filter((e) => e.id !== ultima);

  const entrada = elegir(azar, candidatas);
  const opciones = barajar(azar, [entrada.correcta, ...entrada.distractores]) as Pregunta['opciones'];

  return {
    id: entrada.id,
    categoria: 'cultura',
    variante: entrada.tema,
    etiqueta: ETIQUETAS[entrada.tema],
    enunciado: entrada.pregunta,
    opciones,
    correcta: opciones.indexOf(entrada.correcta) as Pregunta['correcta'],
    // Las preguntas largas se leen más despacio: 15 s; el resto, 13 s.
    segundos: entrada.pregunta.length > 52 ? 15 : 13,
  };
}
