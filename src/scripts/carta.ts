/**
 * Lector de cartas. Abre (descifra) solo la carta que se acaba de ganar o
 * una ya leída, la pinta con textContent y la despliega desde su viñeta
 * como una viñeta a toda plana.
 */
import { abrir as abrirSellada, type CartaLista } from '../lib/cifrado';
import { movimientoReducido } from './imprenta';

const SALIDA = 'cubic-bezier(0.16, 1, 0.3, 1)';

export interface LectorCartas {
  /** Devuelve false si la carta no se pudo abrir. */
  abrir(dia: number, desde: HTMLElement | null): boolean;
  readonly abierta: boolean;
}

function leerBloques(): Record<string, string> {
  const nodo = document.getElementById('cartas-selladas');
  try {
    const datos: unknown = JSON.parse(nodo?.textContent ?? '{}');
    return typeof datos === 'object' && datos !== null ? (datos as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function crearLectorCartas(dialogo: HTMLDialogElement, alCerrar: (dia: number) => void): LectorCartas {
  const bloques = leerBloques();
  const q = <T extends Element>(sel: string): T => dialogo.querySelector<T>(sel)!;
  const plana = q<HTMLElement>('[data-carta-plana]');
  const arte = q<HTMLElement>('[data-carta-arte]');
  const titulo = q<HTMLElement>('[data-carta-titulo]');
  const saludo = q<HTMLElement>('[data-carta-saludo]');
  const cuerpo = q<HTMLElement>('[data-carta-cuerpo]');
  const despedida = q<HTMLElement>('[data-carta-despedida]');
  const firma = q<HTMLElement>('[data-carta-firma]');
  const posdata = q<HTMLElement>('[data-carta-posdata]');
  const volver = q<HTMLButtonElement>('[data-carta-volver]');

  let diaAbierto = 0;
  let origen: HTMLElement | null = null;
  let cerrando = false;

  function pintar(carta: CartaLista, desde: HTMLElement | null): void {
    titulo.textContent = carta.titulo;
    saludo.textContent = carta.saludo;
    cuerpo.replaceChildren(
      ...carta.parrafos.map((texto) => {
        const p = document.createElement('p');
        p.textContent = texto;
        return p;
      }),
    );
    despedida.textContent = carta.despedida;
    firma.textContent = carta.firma;
    posdata.hidden = !carta.posdata;
    posdata.textContent = carta.posdata ?? '';

    // El arte es la lámina de la propia viñeta, impresa en grande.
    const vineta = desde ?? document.querySelector<HTMLElement>(`.vineta[data-dia="${carta.dia}"]`);
    const lamina = vineta?.querySelector('.vineta__lamina');
    if (lamina) {
      const copia = lamina.cloneNode(true) as HTMLElement;
      copia.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      copia.querySelectorAll('.g-plancha').forEach((n) => n.remove());
      arte.replaceChildren(copia);
      arte.setAttribute('style', vineta?.getAttribute('style') ?? '');
    } else {
      arte.replaceChildren();
    }
  }

  /** Recorte que coincide con la viñeta de origen, relativo al diálogo. */
  function recorteDesde(desde: HTMLElement | null): string | null {
    if (!desde) return null;
    const v = desde.getBoundingClientRect();
    const d = dialogo.getBoundingClientRect();
    if (v.width === 0 || d.width === 0) return null;
    const arriba = Math.max(0, v.top - d.top);
    const derecha = Math.max(0, d.right - v.right);
    const abajo = Math.max(0, d.bottom - v.bottom);
    const izquierda = Math.max(0, v.left - d.left);
    return `inset(${arriba}px ${derecha}px ${abajo}px ${izquierda}px)`;
  }

  function abrir(dia: number, desde: HTMLElement | null): boolean {
    const bloque = bloques[String(dia)];
    if (!bloque) return false;
    const carta = abrirSellada(bloque, dia);
    if (!carta) return false;

    diaAbierto = dia;
    origen = desde;
    cerrando = false;
    pintar(carta, desde);
    plana.scrollTop = 0;
    dialogo.showModal();
    titulo.focus({ preventScroll: true });

    const reducido = movimientoReducido();
    const recorte = reducido ? null : recorteDesde(desde);
    if (recorte && typeof dialogo.animate === 'function') {
      dialogo.animate([{ clipPath: recorte }, { clipPath: 'inset(0px 0px 0px 0px)' }], {
        duration: 520,
        easing: SALIDA,
      });
      // El papel es opaco desde el primer cuadro; solo el contenido aparece después.
      for (const hijo of Array.from(plana.children)) {
        hijo.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { duration: 520, easing: 'linear' });
      }
    } else if (typeof dialogo.animate === 'function') {
      dialogo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'linear' });
    }
    return true;
  }

  async function cerrar(): Promise<void> {
    if (cerrando || !dialogo.open) return;
    cerrando = true;
    const reducido = movimientoReducido();
    const recorte = reducido ? null : recorteDesde(origen);
    if (typeof dialogo.animate === 'function') {
      const salida = recorte
        ? dialogo.animate([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: recorte }], {
            duration: 320,
            easing: 'cubic-bezier(0.7, 0, 0.84, 0)',
            fill: 'forwards',
          })
        : dialogo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'linear', fill: 'forwards' });
      await salida.finished.catch(() => undefined);
      dialogo.close();
      salida.cancel();
    } else {
      dialogo.close();
    }
  }

  volver.addEventListener('click', () => void cerrar());
  dialogo.addEventListener('cancel', (e) => {
    e.preventDefault();
    void cerrar();
  });
  dialogo.addEventListener('close', () => {
    cerrando = false;
    const dia = diaAbierto;
    diaAbierto = 0;
    origen?.focus({ preventScroll: true });
    alCerrar(dia);
  });

  return {
    abrir,
    get abierta() {
      return dialogo.open;
    },
  };
}
