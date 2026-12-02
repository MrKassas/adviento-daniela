/**
 * Carga perezosa del código de cada reto: solo se descarga al jugar.
 * Se carga en la antesala, así el reto queda listo y su ficha se puede mostrar.
 *
 * Cada módulo se resuelve por separado con `import.meta.glob`: si uno falta,
 * solo ese reto falla (aviso «No pude preparar el reto») y los demás siguen
 * funcionando. Los tipos sí se importan de forma estricta, así que
 * `astro check` avisa si un módulo falta o cambia su firma, y el componente
 * DialogoReto lo advierte también al compilar.
 */
import type { ContextoReto, RetoMontado } from '../lib/tipos';
import type { Reto } from '../lib/retos/sorteo';

type ModuloPregunta = typeof import('../lib/retos/pregunta-lienzo');
type ModuloMemoria = typeof import('../lib/retos/juegos/memoria');
type ModuloAtrapar = typeof import('../lib/retos/juegos/atrapar');
type ModuloDeslizante = typeof import('../lib/retos/juegos/deslizante');

export type Montador = (contexto: ContextoReto) => RetoMontado;

/** Ficha que exporta cada minijuego (`FICHA`) para presentarlo en la antesala. */
export interface Ficha {
  nombre: string;
  segundos: number;
  regla: string;
}

export interface RetoCargado {
  montar: Montador;
  /** Solo los minijuegos traen ficha; las preguntas se presentan con su categoría. */
  ficha: Ficha | null;
}

const MODULOS = import.meta.glob([
  '../lib/retos/pregunta-lienzo.ts',
  '../lib/retos/juegos/memoria.ts',
  '../lib/retos/juegos/atrapar.ts',
  '../lib/retos/juegos/deslizante.ts',
]);

async function cargar<T>(ruta: string): Promise<T> {
  const importar = MODULOS[ruta];
  if (!importar) throw new Error('Reto no disponible');
  return (await importar()) as T;
}

export async function cargarReto(reto: Reto): Promise<RetoCargado> {
  if (reto.tipo === 'pregunta') {
    const { montarPregunta } = await cargar<ModuloPregunta>('../lib/retos/pregunta-lienzo.ts');
    const pregunta = reto.pregunta;
    return { montar: (contexto) => montarPregunta(contexto, pregunta), ficha: null };
  }
  switch (reto.juego) {
    case 'memoria': {
      const m = await cargar<ModuloMemoria>('../lib/retos/juegos/memoria.ts');
      return { montar: m.montarMemoria, ficha: m.FICHA };
    }
    case 'atrapar': {
      const m = await cargar<ModuloAtrapar>('../lib/retos/juegos/atrapar.ts');
      return { montar: m.montarAtrapar, ficha: m.FICHA };
    }
    case 'deslizante': {
      const m = await cargar<ModuloDeslizante>('../lib/retos/juegos/deslizante.ts');
      return { montar: m.montarDeslizante, ficha: m.FICHA };
    }
  }
}
