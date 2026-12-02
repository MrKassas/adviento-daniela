/**
 * Acceso a los garabatos de cada día (src/data/garabatos.ts).
 * Contrato: `GARABATOS: readonly { dia; nombre; svg; escena? }[]`, donde `svg`
 * es el contenido de un <svg viewBox="0 0 120 120"> (dibujo suelto) y
 * `escena`, en los días que la tienen, el de un <svg viewBox="0 0 300 120">
 * (escena panorámica). Ambos traen <g class="g-color"> y <g class="g-tinta">.
 */
import { GARABATOS, type Garabato } from '../data/garabatos';

const porDia = new Map<number, Garabato>();
for (const g of GARABATOS) porDia.set(g.dia, g);

export function garabatoDe(dia: number): Garabato | null {
  return porDia.get(dia) ?? null;
}

export function diasSinGarabato(): number[] {
  const faltan: number[] = [];
  for (let d = 1; d <= 24; d++) if (!porDia.has(d)) faltan.push(d);
  return faltan;
}
