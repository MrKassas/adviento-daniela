/**
 * Momento de firma: la viñeta se imprime.
 * Primero se retira el estallido de hoy, después entran la plancha amarilla,
 * la roja y la cian, una tras otra, desplazadas, y caen en registro.
 * Gramática de imprenta: las planchas se deslizan y asientan; nada rebota.
 */
import { PASADAS, paletaDe, variablesPlancha, type IdPlancha } from './tintas';

const SALIDA = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** De dónde llega cada plancha antes de asentarse (px). */
const ENTRADA: Record<IdPlancha, [number, number]> = {
  y: [-22, -12],
  r: [20, -14],
  c: [-14, 18],
  k: [-14, 18],
};

const ESPERA_ENTRE_PASADAS = 280;
const DURACION_PASADA = 520;

async function esperar(animaciones: Animation[]): Promise<void> {
  await Promise.all(animaciones.map((a) => a.finished.catch(() => undefined)));
}

export function movimientoReducido(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Pasa la viñeta a «leída» imprimiéndola. Se resuelve cuando la tinta asienta. */
export async function imprimirVineta(boton: HTMLElement): Promise<void> {
  const dia = Number(boton.dataset.dia);
  const previo = boton.dataset.estado;
  const reducido = movimientoReducido();
  const lamina = boton.querySelector<HTMLElement>('.vineta__lamina');
  if (!lamina || typeof lamina.animate !== 'function') {
    boton.dataset.estado = 'leida';
    return;
  }

  // 1. Se retira lo de hoy (estallido, rayos, bocadillo).
  if (previo === 'hoy') {
    const hoy = Array.from(lamina.querySelectorAll<HTMLElement | SVGElement>('.vineta__rayos, .vineta__estallido, .vineta__bocadillo'));
    await esperar(
      hoy.map((el) =>
        el.animate(
          reducido
            ? [{ opacity: 1 }, { opacity: 0 }]
            : [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.92)' }],
          { duration: reducido ? 120 : 200, easing: 'ease-in', fill: 'forwards' },
        ),
      ),
    );
    hoy.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  }

  // 2. La viñeta pasa a leída; todo lo que trae color empieza oculto.
  boton.dataset.estado = 'leida';
  boton.dataset.imprimiendo = 'si';

  const svg = lamina.querySelector<SVGSVGElement>('svg.garabato');
  const color = svg?.querySelector<SVGGElement>('.g-color') ?? null;
  const reserva = svg?.querySelector<SVGUseElement>('.g-reserva') ?? null;
  const tinta = svg?.querySelector<SVGGElement>('.g-tinta') ?? null;
  const paleta = paletaDe(dia);
  const clones: SVGGElement[] = [];
  const animaciones: Animation[] = [];

  // La tinta del dibujo estampa primero.
  if (tinta && previo !== 'entintada') {
    animaciones.push(
      tinta.animate(
        reducido
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'scale(1)' }],
        { duration: reducido ? 160 : 220, easing: SALIDA, fill: 'backwards' },
      ),
    );
  }

  if (color) color.style.opacity = '0';

  PASADAS.forEach((pasada, i) => {
    const retraso = reducido ? 120 : 160 + i * ESPERA_ENTRE_PASADAS;
    for (const plancha of pasada) {
      const piezas: Element[] = Array.from(lamina.querySelectorAll(`.plancha[data-plancha="${plancha}"]`));

      // El dibujo, separado por planchas: un clon del color con solo esta tinta.
      if (color) {
        const vars = variablesPlancha(paleta, plancha);
        if (Object.values(vars).some((v) => v !== 'none')) {
          const clon = color.cloneNode(true) as SVGGElement;
          clon.removeAttribute('id');
          clon.classList.add('g-plancha');
          for (const [nombre, valor] of Object.entries(vars)) clon.style.setProperty(nombre, valor);
          clon.style.opacity = '1';
          color.after(clon);
          clones.push(clon);
          piezas.push(clon);
        }
      }

      for (const pieza of piezas) {
        const final = getComputedStyle(pieza).transform;
        const asentada = final === 'none' ? 'translate(0px, 0px)' : final;
        const [dx, dy] = ENTRADA[plancha];
        const fotogramas: Keyframe[] = reducido
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: `translate(${dx}px, ${dy}px)` },
              { opacity: 1, offset: 0.18 },
              { opacity: 1, transform: asentada },
            ];
        animaciones.push(
          pieza.animate(fotogramas, {
            duration: reducido ? 200 : DURACION_PASADA,
            delay: retraso,
            easing: reducido ? 'linear' : SALIDA,
            fill: 'backwards',
          }),
        );
      }
    }
  });

  // La reserva en papel aparece con la primera pasada.
  if (reserva) {
    animaciones.push(
      reserva.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 1,
        delay: reducido ? 120 : 160,
        fill: 'backwards',
      }),
    );
  }

  await esperar(animaciones);

  // 3. Las planchas sueltas se funden en el color compuesto, ya en registro.
  for (const clon of clones) clon.remove();
  if (color) color.style.opacity = '';
  delete boton.dataset.imprimiendo;
}
