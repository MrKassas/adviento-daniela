/**
 * Aviso de compilación: qué módulos de retos faltan todavía. Solo mira las
 * rutas (no carga los módulos). Sin ellos la plana funciona, pero ese reto
 * mostrará «No pude preparar el reto» al sortearse.
 */
const MODULOS = import.meta.glob([
  '../lib/retos/pregunta-lienzo.ts',
  '../lib/retos/juegos/memoria.ts',
  '../lib/retos/juegos/atrapar.ts',
  '../lib/retos/juegos/deslizante.ts',
]);

const ESPERADOS = [
  '../lib/retos/pregunta-lienzo.ts',
  '../lib/retos/juegos/memoria.ts',
  '../lib/retos/juegos/atrapar.ts',
  '../lib/retos/juegos/deslizante.ts',
];

let avisado = false;

export function avisarRetosAusentes(): void {
  if (avisado) return;
  avisado = true;
  const faltan = ESPERADOS.filter((ruta) => !(ruta in MODULOS));
  if (faltan.length === 0) return;
  const nombres = faltan.map((ruta) => ruta.replace('../lib/', 'src/lib/')).join(', ');
  console.warn(`[adviento] Faltan módulos de retos: ${nombres}. Esos retos no se podrán jugar.`);
}
