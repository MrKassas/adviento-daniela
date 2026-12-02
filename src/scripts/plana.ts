/**
 * Orquestador de la plana: une la hora verificada, el progreso, las viñetas,
 * la cartela de boceto, el reto y la carta.
 *
 * Estado de cada viñeta:
 *   leida     → está en el progreso (se relee siempre, haya o no hora)
 *   hoy       → ya llegó, es la fecha verificada de hoy y no se ha abierto
 *   entintada → ya llegó y no se ha abierto
 *   boceto    → todavía no llega (o no hay hora con qué saberlo)
 */
import {
  ANIO_CALENDARIO,
  DIAS_CALENDARIO,
  MES_CALENDARIO,
  diaDisponible,
  faltaParaDia,
  fechaEnBogota,
  sincronizarReloj,
  type Reloj,
} from '../lib/tiempo';
import { leerProgreso } from '../lib/progreso';
import { cuantoFalta, cuentaLeidas, fechaLarga } from './formato';
import { crearCartela } from './cartela';
import { crearLectorCartas } from './carta';
import { crearControladorReto } from './reto';
import { imprimirVineta, movimientoReducido } from './imprenta';
import type { OpcionesDesarrollo } from './desarrollo';

type Estado = 'boceto' | 'entintada' | 'hoy' | 'leida';

const CINCO_MINUTOS = 5 * 60 * 1000;
const DIA_MS = 24 * 3600 * 1000;
const DESFASE_BOGOTA_MS = 5 * 3600 * 1000;

export function iniciarPlana(): void {
  void arrancar();
}

async function arrancar(): Promise<void> {
  let dev: OpcionesDesarrollo | null = null;
  if (import.meta.env.DEV) {
    const { leerOpcionesDesarrollo } = await import('./desarrollo');
    dev = leerOpcionesDesarrollo(location.search);
  }

  const $ = <T extends Element>(sel: string): T => document.querySelector<T>(sel)!;
  const fechario = $<HTMLElement>('.fechario');
  const numeroEl = $<HTMLElement>('[data-numero]');
  const fechaEl = $<HTMLElement>('[data-fecha]');
  const reintentar = $<HTMLButtonElement>('[data-reintentar]');
  const cuentaEl = $<HTMLElement>('[data-cuenta]');
  const atajo = $<HTMLAnchorElement>('[data-atajo-hoy]');
  const atajoDia = $<HTMLElement>('[data-atajo-dia]');
  const tiras = $<HTMLElement>('[data-tiras]');
  const botones = new Map<number, HTMLButtonElement>();
  tiras.querySelectorAll<HTMLButtonElement>('button.vineta').forEach((b) => botones.set(Number(b.dataset.dia), b));

  const cartela = crearCartela($<HTMLElement>('[data-cartela]'), $<HTMLElement>('.tiras-zona'));
  const lector = crearLectorCartas($<HTMLDialogElement>('[data-carta]'), () => undefined);
  const retos = crearControladorReto($<HTMLDialogElement>('[data-reto]'), (dia, boton) => void alGanar(dia, boton), {
    ...(dev?.sinGuardia ? { sinGuardia: true } : {}),
    ...(dev?.reto ? { forzar: dev.reto } : {}),
  });

  let reloj: Reloj | null = null;
  let ultimaSync = -Infinity;
  let sincronizando: Promise<Reloj> | null = null;
  let medianoche: ReturnType<typeof setTimeout> | undefined;

  // ── Estado ───────────────────────────────────────────────────
  function leidas(): Set<number> {
    const dias = new Set(leerProgreso().abiertos);
    dev?.leidas.forEach((d) => dias.add(d));
    return dias;
  }

  function estadoDe(dia: number, yaLeidas: Set<number>): Estado {
    if (yaLeidas.has(dia)) return 'leida';
    const hoy = reloj?.hoy() ?? null;
    if (!diaDisponible(dia, hoy)) return 'boceto';
    const esHoy = reloj?.verificado && hoy && hoy.anio === ANIO_CALENDARIO && hoy.mes === MES_CALENDARIO && hoy.dia === dia;
    return esHoy ? 'hoy' : 'entintada';
  }

  function etiqueta(dia: number, estado: Estado): string {
    switch (estado) {
      case 'leida':
        return `Día ${dia}: carta leída`;
      case 'hoy':
        return `Día ${dia}, hoy: carta sin abrir`;
      case 'entintada':
        return `Día ${dia}: carta sin abrir`;
      case 'boceto':
        return `Día ${dia}, en boceto: se entinta el ${dia} de diciembre`;
    }
  }

  function pintarPlana(): void {
    const yaLeidas = leidas();
    for (const [dia, boton] of botones) {
      if (boton.dataset.imprimiendo) continue;
      const estado = estadoDe(dia, yaLeidas);
      if (boton.dataset.estado !== estado) boton.dataset.estado = estado;
      const texto = etiqueta(dia, estado);
      if (boton.getAttribute('aria-label') !== texto) boton.setAttribute('aria-label', texto);
    }
  }

  function pintarCabecera(): void {
    cuentaEl.textContent = cuentaLeidas(leidas().size, DIAS_CALENDARIO);
    const hoy = reloj?.hoy() ?? null;
    const modo = !reloj ? 'comprobando' : reloj.verificado ? 'verificado' : reloj.fuente === 'memoria' ? 'memoria' : 'ninguna';
    fechario.dataset.reloj = modo;
    reintentar.hidden = modo !== 'ninguna';
    reintentar.disabled = false;

    if (!hoy) {
      numeroEl.textContent = 'Año I';
      fechaEl.textContent =
        modo === 'comprobando' ? 'Comprobando la fecha de hoy…' : 'No pude comprobar la fecha de hoy. Revisa tu conexión.';
      return;
    }
    if (hoy.anio === ANIO_CALENDARIO && hoy.mes === MES_CALENDARIO) numeroEl.textContent = `Año I · Núm. ${hoy.dia}`;
    else if (diaDisponible(1, hoy)) numeroEl.textContent = 'Año I · Edición completa';
    else numeroEl.textContent = 'Año I · Número cero';
    const coletilla = modo === 'memoria' ? 'sin conexión: fecha del último día comprobado' : 'Suplemento de Adviento';
    fechaEl.textContent = `Bogotá · ${fechaLarga(hoy)} · ${coletilla}`;
  }

  function vinetaDeHoy(): HTMLButtonElement | undefined {
    for (const boton of botones.values()) if (boton.dataset.estado === 'hoy' && !boton.dataset.imprimiendo) return boton;
    return undefined;
  }

  /**
   * Bocadillo «¡HOY!» de la línea de fecha: un enlace a la viñeta de hoy que
   * solo existe mientras está sin abrir y no cabe entera en la primera pantalla.
   */
  function pintarAtajo(): void {
    const boton = vinetaDeHoy();
    let mostrar = false;
    if (boton) {
      const dia = boton.dataset.dia ?? '';
      atajo.href = `#${boton.id}`;
      atajo.setAttribute('aria-label', `¡Hoy! Pasa a la viñeta ${dia}`);
      atajoDia.textContent = dia;
      mostrar = boton.getBoundingClientRect().bottom + window.scrollY > window.innerHeight;
    }
    if (atajo.hidden === mostrar) atajo.hidden = !mostrar;
  }

  function pintarTodo(): void {
    pintarPlana();
    pintarCabecera();
    pintarAtajo();
  }

  // ── Hora ─────────────────────────────────────────────────────
  function relojDeDesarrollo(): Reloj | null {
    if (!dev?.reloj) return null;
    if (dev.reloj === 'ninguna') return { verificado: false, fuente: 'ninguna', ahoraMs: () => null, hoy: () => null };
    const ms = dev.simularMs ?? Date.UTC(ANIO_CALENDARIO, MES_CALENDARIO - 1, 8, 17);
    return { verificado: false, fuente: 'memoria', ahoraMs: () => ms, hoy: () => fechaEnBogota(ms) };
  }

  function programarMedianoche(): void {
    if (medianoche !== undefined) clearTimeout(medianoche);
    const ahora = reloj?.verificado ? reloj.ahoraMs() : null;
    if (ahora === null || ahora === undefined) return;
    const siguiente = (Math.floor((ahora - DESFASE_BOGOTA_MS) / DIA_MS) + 1) * DIA_MS + DESFASE_BOGOTA_MS;
    medianoche = setTimeout(
      () => {
        pintarTodo();
        programarMedianoche();
      },
      Math.min(siguiente - ahora + 500, 2 ** 31 - 1),
    );
  }

  function sincronizar(): Promise<Reloj> {
    if (sincronizando) return sincronizando;
    sincronizando = (async () => {
      const simulado = relojDeDesarrollo();
      const nuevo =
        simulado ??
        (await sincronizarReloj({
          urlServidor: import.meta.env.BASE_URL,
          ...(dev?.simularMs !== undefined ? { simularMs: dev.simularMs } : {}),
        }));
      reloj = nuevo;
      ultimaSync = performance.now();
      programarMedianoche();
      pintarTodo();
      return nuevo;
    })().finally(() => {
      sincronizando = null;
    });
    return sincronizando;
  }

  // ── Viñetas ──────────────────────────────────────────────────
  function explicarBoceto(boton: HTMLElement, dia: number): void {
    const principal = `Todavía en boceto. Se entinta el ${dia} de diciembre.`;
    let plazo = '';
    if (!reloj) plazo = 'Estoy comprobando la fecha de hoy…';
    else if (reloj.fuente === 'ninguna') plazo = 'No pude comprobar la fecha: revisa tu conexión y pulsa «Reintentar».';
    else if (!reloj.verificado) plazo = 'Sin conexión no puedo saber si ya llegó.';
    else {
      const ms = faltaParaDia(dia, reloj.ahoraMs());
      if (ms !== null && ms > 0) plazo = cuantoFalta(ms);
    }
    cartela.mostrar(boton, principal, plazo);
  }

  async function pulsar(boton: HTMLButtonElement): Promise<void> {
    const dia = Number(boton.dataset.dia);
    if (boton.dataset.imprimiendo || boton.getAttribute('aria-busy') === 'true') return;
    const estado = boton.dataset.estado as Estado;

    if (estado === 'leida') {
      cartela.ocultar();
      lector.abrir(dia, boton);
      return;
    }
    if (estado === 'boceto') {
      explicarBoceto(boton, dia);
      return;
    }

    cartela.ocultar();
    if (!reloj || performance.now() - ultimaSync > CINCO_MINUTOS) {
      boton.setAttribute('aria-busy', 'true');
      try {
        await sincronizar();
      } finally {
        boton.removeAttribute('aria-busy');
      }
      if (estadoDe(dia, leidas()) === 'boceto') {
        explicarBoceto(boton, dia);
        return;
      }
    }
    await retos.abrir(dia, boton);
  }

  async function alGanar(dia: number, boton: HTMLElement): Promise<void> {
    boton.focus({ preventScroll: true });
    await imprimirVineta(boton);
    pintarTodo();
    if (typeof cuentaEl.animate === 'function' && !movimientoReducido()) {
      cuentaEl.animate([{ transform: 'scale(1.18)', color: 'var(--rojo-tinta)' }, { transform: 'scale(1)' }], {
        duration: 420,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      });
    }
    setTimeout(() => lector.abrir(dia, boton), movimientoReducido() ? 0 : 220);
  }

  // ── Escuchas ─────────────────────────────────────────────────
  atajo.addEventListener('click', (e) => {
    const boton = vinetaDeHoy();
    if (!boton) return;
    e.preventDefault();
    boton.scrollIntoView({ block: 'center', behavior: movimientoReducido() ? 'auto' : 'smooth' });
    boton.focus({ preventScroll: true });
  });

  let medida = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(medida);
    medida = requestAnimationFrame(pintarAtajo);
  });

  tiras.addEventListener('click', (e) => {
    const boton = (e.target as Element).closest<HTMLButtonElement>('button.vineta');
    if (boton) void pulsar(boton);
  });

  // El código del sorteo se pide en cuanto la mano se acerca a una viñeta jugable.
  let precargado = false;
  const precargar = (e: Event): void => {
    if (precargado) return;
    const boton = (e.target as Element).closest<HTMLElement>('button.vineta');
    if (boton && (boton.dataset.estado === 'hoy' || boton.dataset.estado === 'entintada')) {
      precargado = true;
      void import('../lib/retos/sorteo').catch(() => {
        precargado = false;
      });
    }
  };
  tiras.addEventListener('pointerover', precargar);
  tiras.addEventListener('focusin', precargar);

  reintentar.addEventListener('click', () => {
    reintentar.disabled = true;
    fechario.dataset.reloj = 'comprobando';
    fechaEl.textContent = 'Comprobando la fecha de hoy…';
    void sincronizar();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !retos.abierto) void sincronizar();
  });

  // ── Arranque ─────────────────────────────────────────────────
  pintarTodo();
  await sincronizar();

  if (dev?.carta) {
    const boton = botones.get(dev.carta);
    if (boton) lector.abrir(dev.carta, boton);
  } else if (dev?.abrir || dev?.aviso) {
    const hoy = Array.from(botones.values()).find((b) => b.dataset.estado === 'hoy');
    const dia = dev.abrir ?? (hoy ? Number(hoy.dataset.dia) : 1);
    const boton = botones.get(dia);
    if (boton) {
      void retos.abrir(dia, boton, {
        ...(dev.empezar ? { empezar: true } : {}),
        ...(dev.aviso ? { aviso: dev.aviso } : {}),
      });
    }
  } else if (dev?.cartela) {
    const boton = botones.get(dev.cartela);
    if (boton) {
      boton.scrollIntoView({ block: 'center' });
      explicarBoceto(boton, dev.cartela);
    }
  }
}
