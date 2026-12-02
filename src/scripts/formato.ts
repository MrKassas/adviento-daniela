/** Fechas y plazos en español de Colombia, sin depender de Intl ni del reloj del dispositivo. */
import type { FechaCivil } from '../lib/tipos';

const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
] as const;

/** "miércoles 9 de diciembre de 2026" */
export function fechaLarga(f: FechaCivil): string {
  const semana = SEMANA[new Date(Date.UTC(f.anio, f.mes - 1, f.dia)).getUTCDay()]!;
  return `${semana} ${f.dia} de ${MESES[f.mes - 1]!} de ${f.anio}`;
}

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** "Faltan 2 días y 5 horas", "Falta 1 hora y 12 minutos", "Falta menos de un minuto". */
export function cuantoFalta(ms: number): string {
  const minutos = Math.ceil(ms / 60000);
  if (minutos <= 1) return 'Falta menos de un minuto.';
  const dias = Math.floor(minutos / 1440);
  const horas = Math.floor((minutos % 1440) / 60);
  const mins = minutos % 60;
  let partes: string[];
  if (dias > 0) {
    partes = [plural(dias, 'día', 'días')];
    if (horas > 0) partes.push(plural(horas, 'hora', 'horas'));
  } else if (horas > 0) {
    partes = [plural(horas, 'hora', 'horas')];
    if (mins > 0) partes.push(plural(mins, 'minuto', 'minutos'));
  } else {
    partes = [plural(mins, 'minuto', 'minutos')];
  }
  const primero = dias > 0 ? dias : horas > 0 ? horas : mins;
  return `${primero === 1 ? 'Falta' : 'Faltan'} ${partes.join(' y ')}.`;
}

/** "1 de 24 cartas leídas" */
export function cuentaLeidas(n: number, total: number): string {
  return `${n} de ${total} cartas leídas`;
}
