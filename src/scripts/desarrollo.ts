/**
 * Parámetros de URL SOLO para desarrollo (probar y capturar estados).
 * Este módulo se importa dentro de `if (import.meta.env.DEV)`, así que no
 * llega al sitio publicado.
 *
 *   ?hoy=2026-12-09        mediodía de ese día en Bogotá, como hora verificada
 *   &leidas=1-7,10         días tratados como leídos en esta sesión (sin escribir en localStorage)
 *   &abrir=9               abre el reto de ese día al cargar
 *   &reto=matematicas|cultura|memoria|atrapar|deslizante
 *   &empezar=1             salta la antesala
 *   &carta=3               abre esa carta
 *   &aviso=fallo|tiempo|trampa
 *   &cartela=12            muestra la cartela de esa viñeta en boceto
 *   &singuardia=1          no activa la guardia anti-trampas
 *   &reloj=ninguna|memoria sin hora de red (ninguna referencia, o la fecha recordada)
 */
import type { AvisoForzado, TipoForzado } from './reto';

export interface OpcionesDesarrollo {
  simularMs?: number;
  leidas: Set<number>;
  abrir?: number;
  reto?: TipoForzado;
  empezar: boolean;
  carta?: number;
  cartela?: number;
  aviso?: AvisoForzado;
  sinGuardia: boolean;
  reloj?: 'ninguna' | 'memoria';
}

const RETOS: readonly TipoForzado[] = ['matematicas', 'cultura', 'memoria', 'atrapar', 'deslizante'];
const AVISOS: readonly AvisoForzado[] = ['fallo', 'tiempo', 'trampa'];

function dia(valor: string | null): number | undefined {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= 24 ? n : undefined;
}

function rangos(valor: string | null): Set<number> {
  const dias = new Set<number>();
  for (const parte of (valor ?? '').split(',')) {
    const [a, b] = parte.split('-').map((x) => Number(x.trim()));
    if (!Number.isInteger(a)) continue;
    const fin = Number.isInteger(b) ? b! : a!;
    for (let d = Math.max(1, a!); d <= Math.min(24, fin); d++) dias.add(d);
  }
  return dias;
}

export function leerOpcionesDesarrollo(busqueda: string): OpcionesDesarrollo {
  const p = new URLSearchParams(busqueda);
  const opciones: OpcionesDesarrollo = {
    leidas: rangos(p.get('leidas')),
    empezar: p.get('empezar') === '1',
    sinGuardia: p.get('singuardia') === '1',
  };

  const hoy = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.get('hoy') ?? '');
  if (hoy) {
    // Mediodía en Bogotá (UTC−5) = 17:00 UTC.
    opciones.simularMs = Date.UTC(Number(hoy[1]), Number(hoy[2]) - 1, Number(hoy[3]), 17, 0, 0);
  }

  const abrir = dia(p.get('abrir'));
  if (abrir !== undefined) opciones.abrir = abrir;
  const carta = dia(p.get('carta'));
  if (carta !== undefined) opciones.carta = carta;
  const cartela = dia(p.get('cartela'));
  if (cartela !== undefined) opciones.cartela = cartela;

  const reto = p.get('reto') as TipoForzado | null;
  if (reto && RETOS.includes(reto)) opciones.reto = reto;
  const aviso = p.get('aviso') as AvisoForzado | null;
  if (aviso && AVISOS.includes(aviso)) opciones.aviso = aviso;

  const reloj = p.get('reloj');
  if (reloj === 'ninguna' || reloj === 'memoria') opciones.reloj = reloj;
  return opciones;
}
