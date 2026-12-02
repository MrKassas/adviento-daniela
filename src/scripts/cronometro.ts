/**
 * Cronómetro del reto: una barra de tinta que se consume y los segundos
 * rotulados. Cuenta con performance.now() (no con el reloj del dispositivo)
 * y pinta con requestAnimationFrame; un temporizador de respaldo garantiza
 * que el tiempo se agote aunque el navegador deje de pintar.
 */
import type { Cronometro } from '../lib/tipos';

export interface VistaCronometro {
  raiz: HTMLElement;
  cifra: HTMLElement;
  tinta: HTMLElement;
}

export interface CronometroPlana extends Cronometro {
  /** Deja la vista en reposo: barra llena y sin cifra. */
  reiniciar(): void;
}

const UMBRAL_URGENTE_MS = 5000;

export function crearCronometro(vista: VistaCronometro): CronometroPlana {
  let enMarcha = false;
  let inicio = 0;
  let totalMs = 0;
  let cuadro = 0;
  let respaldo: ReturnType<typeof setTimeout> | undefined;
  let alAgotarse: (() => void) | null = null;
  let ultimaCifra = -1;

  const restanteMs = (): number => (enMarcha ? Math.max(0, totalMs - (performance.now() - inicio)) : 0);

  function pintar(ms: number): void {
    const fraccion = totalMs > 0 ? ms / totalMs : 0;
    vista.tinta.style.transform = `scaleX(${fraccion.toFixed(4)})`;
    const segundos = Math.ceil(ms / 1000);
    if (segundos !== ultimaCifra) {
      ultimaCifra = segundos;
      vista.cifra.textContent = String(segundos);
      vista.raiz.setAttribute('aria-label', `Tiempo restante: ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}`);
      vista.raiz.dataset.urgente = ms > 0 && ms < UMBRAL_URGENTE_MS ? 'si' : 'no';
    }
  }

  function parar(): void {
    enMarcha = false;
    cancelAnimationFrame(cuadro);
    if (respaldo !== undefined) clearTimeout(respaldo);
    respaldo = undefined;
  }

  function agotar(): void {
    if (!enMarcha) return;
    pintar(0);
    parar();
    const aviso = alAgotarse;
    alAgotarse = null;
    aviso?.();
  }

  function paso(): void {
    if (!enMarcha) return;
    const ms = restanteMs();
    pintar(ms);
    if (ms <= 0) {
      agotar();
      return;
    }
    cuadro = requestAnimationFrame(paso);
  }

  return {
    iniciar(segundos: number, alAgotar: () => void): void {
      parar();
      totalMs = Math.max(0, Number.isFinite(segundos) ? segundos : 0) * 1000;
      inicio = performance.now();
      alAgotarse = alAgotar;
      ultimaCifra = -1;
      enMarcha = true;
      vista.raiz.dataset.estado = 'marcha';
      pintar(totalMs);
      cuadro = requestAnimationFrame(paso);
      respaldo = setTimeout(() => agotar(), totalMs + 60);
    },
    detener(): void {
      if (enMarcha) pintar(restanteMs());
      parar();
      alAgotarse = null;
      vista.raiz.dataset.estado = 'detenido';
    },
    restante(): number {
      return restanteMs() / 1000;
    },
    reiniciar(): void {
      parar();
      alAgotarse = null;
      totalMs = 0;
      ultimaCifra = -1;
      vista.tinta.style.transform = 'scaleX(1)';
      vista.cifra.textContent = '';
      vista.raiz.dataset.urgente = 'no';
      vista.raiz.dataset.estado = 'reposo';
      vista.raiz.setAttribute('aria-label', 'Tiempo restante');
    },
  };
}
