/**
 * Contratos compartidos del Calendario de Adviento.
 * Solo tipos: este archivo no emite JavaScript.
 */

export type CategoriaReto = 'matematicas' | 'cultura' | 'minijuego';

export type TemaCultura = 'ciencia' | 'historia' | 'arte' | 'cine' | 'geografia' | 'musica';

/** Generador de números en [0, 1). En producción es Math.random; en pruebas, uno con semilla. */
export type FuenteAzar = () => number;

/** Pregunta de opción múltiple lista para pintarse en el lienzo. */
export interface Pregunta {
  /** Identificador estable: sirve para no repetir la misma pregunta dos veces seguidas. */
  id: string;
  categoria: 'matematicas' | 'cultura';
  /** Subtipo (p. ej. 'porcentaje', 'cine'): evita repetir el mismo tipo de pregunta al reintentar. */
  variante: string;
  /** Rótulo corto y legible que se muestra sobre la pregunta, p. ej. "Porcentajes" o "Cine". */
  etiqueta: string;
  enunciado: string;
  /** Siempre cuatro opciones, ya barajadas. */
  opciones: [string, string, string, string];
  /** Índice de la opción correcta dentro de `opciones`. */
  correcta: 0 | 1 | 2 | 3;
  /** Tiempo límite en segundos (entre 12 y 15). */
  segundos: number;
}

export type MotivoFallo = 'fallo' | 'tiempo' | 'abandono' | 'trampa';

export type ResultadoReto =
  | { superado: true }
  | { superado: false; motivo: MotivoFallo };

/** Fecha civil (sin hora) en la zona del calendario, America/Bogota. `mes` va de 1 a 12. */
export interface FechaCivil {
  anio: number;
  mes: number;
  dia: number;
}

/** Colores y fuentes del mundo visual, ya resueltos a cadenas que el canvas entiende. */
export interface TemaLienzo {
  fondo: string;              // fondo del lienzo
  superficie: string;         // superficie de piezas y opciones
  superficieAlta: string;     // superficie resaltada (foco, pulsación)
  tinta: string;              // texto principal sobre el fondo
  tintaSuave: string;         // texto secundario sobre el fondo
  tintaSuperficie: string;    // texto sobre una superficie
  linea: string;              // filetes y contornos
  acento: string;             // color caliente reservado
  acierto: string;
  error: string;
  paleta: string[];           // de 3 a 5 colores de material para piezas de juego
  fuenteTitulo: string;       // familia CSS para numerales y titulares
  fuenteTexto: string;        // familia CSS para enunciados y opciones
  fuenteMarca: string;        // familia CSS para rótulos pequeños en versales
}

/** Cuenta atrás que gestiona la página (se muestra fuera del lienzo). */
export interface Cronometro {
  /** Arranca la cuenta atrás. `alAgotarse` se llama una sola vez si llega a cero. */
  iniciar(segundos: number, alAgotarse: () => void): void;
  /** Detiene la cuenta atrás sin llamar a `alAgotarse`. */
  detener(): void;
  /** Segundos que quedan (0 si no está en marcha). */
  restante(): number;
}

/** Lo que recibe cualquier reto al montarse. */
export interface ContextoReto {
  /** Lienzo ya insertado en la página; su tamaño lo decide el CSS y puede cambiar. */
  lienzo: HTMLCanvasElement;
  tema: TemaLienzo;
  azar: FuenteAzar;
  cronometro: Cronometro;
  /** Muestra una instrucción breve fuera del lienzo ("Tu turno"). Nunca se usa para el enunciado de una pregunta. */
  anunciar(mensaje: string): void;
  /** Se llama exactamente una vez, cuando el reto termina. */
  alTerminar(resultado: ResultadoReto): void;
}

export interface RetoMontado {
  /** Libera escuchas, animaciones y temporizadores. Idempotente. No llama a `alTerminar`. */
  destruir(): void;
}
