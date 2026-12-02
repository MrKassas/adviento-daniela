/**
 * Cartela de narración junto a una viñeta en boceto: «Todavía en boceto…».
 * Se cierra sola, con Escape, o al tocar cualquier otra cosa.
 */

export interface Cartela {
  mostrar(junto: HTMLElement, principal: string, plazo: string): void;
  ocultar(): void;
}

const VISIBLE_MS = 5200;

export function crearCartela(el: HTMLElement, zona: HTMLElement): Cartela {
  const principal = el.querySelector<HTMLElement>('[data-cartela-principal]')!;
  const plazo = el.querySelector<HTMLElement>('[data-cartela-plazo]')!;
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let control: AbortController | null = null;
  let actual: HTMLElement | null = null;

  function ocultar(): void {
    if (temporizador !== undefined) clearTimeout(temporizador);
    temporizador = undefined;
    control?.abort();
    control = null;
    if (actual) delete actual.dataset.senalada;
    actual = null;
    el.hidden = true;
  }

  function colocar(junto: HTMLElement): void {
    const caja = zona.getBoundingClientRect();
    const v = junto.getBoundingClientRect();
    const ancho = el.offsetWidth;
    const alto = el.offsetHeight;
    const calle = 10;
    // A la izquierda alineada con la viñeta, sin salirse de la plana.
    let x = v.left - caja.left + Math.min(16, v.width * 0.1);
    x = Math.max(0, Math.min(x, caja.width - ancho));
    // Debajo si cabe en la ventana; si no, encima.
    let y = v.bottom - caja.top + calle;
    if (v.bottom + calle + alto > window.innerHeight && v.top - calle - alto > 0) {
      y = v.top - caja.top - calle - alto;
    }
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function mostrar(junto: HTMLElement, textoPrincipal: string, textoPlazo: string): void {
    const misma = actual === junto && !el.hidden;
    ocultar();
    principal.textContent = textoPrincipal;
    plazo.textContent = textoPlazo;
    el.hidden = false;
    actual = junto;
    junto.dataset.senalada = '';
    colocar(junto);
    if (!misma && typeof el.animate === 'function') {
      const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.animate(
        reducido ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }],
        { duration: reducido ? 120 : 200, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
    temporizador = setTimeout(ocultar, VISIBLE_MS);
    control = new AbortController();
    const { signal } = control;
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') ocultar();
      },
      { signal },
    );
    // Cualquier otro toque la cierra (el de la propia viñeta la vuelve a abrir).
    setTimeout(() => {
      if (signal.aborted) return;
      document.addEventListener(
        'pointerdown',
        (e) => {
          if (!(e.target instanceof Node) || !junto.contains(e.target)) ocultar();
        },
        { signal },
      );
    }, 0);
    window.addEventListener('resize', () => ocultar(), { signal });
  }

  return { mostrar, ocultar };
}
