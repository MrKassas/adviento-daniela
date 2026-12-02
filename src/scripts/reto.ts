/**
 * Controlador del diálogo del reto: antesala → en curso → aviso o éxito.
 * Sortea y registra el reto, monta el lienzo, arma la guardia y cuenta los
 * intentos fallidos. Nunca escribe el texto de una pregunta en el DOM.
 */
import type { ContextoReto, MotivoFallo, ResultadoReto, RetoMontado } from '../lib/tipos';
import type { IdJuego, Reto } from '../lib/retos/sorteo';
import { activarGuardia, ponerVelo, quitarVelo, type Guardia, type MotivoInfraccion } from '../lib/guardia';
import { leerProgreso, marcarAbierto, registrarIntentoFallido, registrarReto } from '../lib/progreso';
import { azarDelSistema } from '../lib/azar';
import { leerTema } from '../lib/retos/lienzo';
import { crearCronometro } from './cronometro';
import type { Ficha, RetoCargado } from './montadores';
import { movimientoReducido } from './imprenta';

export type TipoForzado = 'matematicas' | 'cultura' | IdJuego;
export type AvisoForzado = 'fallo' | 'tiempo' | 'trampa';

export interface OpcionesReto {
  /** Solo desarrollo: no activa la guardia (para capturas sin foco). */
  sinGuardia?: boolean;
  /** Solo desarrollo: fuerza el tipo de reto. */
  forzar?: TipoForzado;
}

export interface AperturaReto {
  /** Solo desarrollo: salta la antesala. */
  empezar?: boolean;
  /** Solo desarrollo: muestra directamente un aviso. */
  aviso?: AvisoForzado;
}

export interface ControladorReto {
  abrir(dia: number, origen: HTMLElement, apertura?: AperturaReto): Promise<void>;
  readonly abierto: boolean;
}

type Fase = 'antesala' | 'curso' | 'aviso' | 'exito';
type TipoAviso = MotivoFallo | 'carga';

interface Sesion {
  dia: number;
  reto: Reto | null;
  cargado: RetoCargado | null;
  montado: RetoMontado | null;
  guardia: Guardia | null;
  lienzo: HTMLCanvasElement | null;
  terminado: boolean;
}

const AVISOS: Record<TipoAviso, { onomatopeya: string; titulo: string; motivo: string }> = {
  fallo: {
    onomatopeya: '¡PLAF!',
    titulo: '¡Uy! Esa no era.',
    motivo: 'La carta se hizo la difícil esta vez. Otro reto te espera, y será distinto.',
  },
  tiempo: {
    onomatopeya: '¡RIIIN!',
    titulo: '¡Se acabó el tiempo!',
    motivo: 'El reloj ganó esta ronda. Prueba con otro reto: nunca se repite el anterior.',
  },
  abandono: {
    onomatopeya: '¡FIUU!',
    titulo: 'Reto abandonado.',
    motivo: 'Tranquila, la carta sigue aquí. Cuando quieras, sortea otro reto.',
  },
  trampa: {
    onomatopeya: '¡ZAS!',
    titulo: '¡Intento anulado!',
    motivo: 'Para ganar la carta hay que quedarse en la viñeta hasta el final.',
  },
  carga: {
    onomatopeya: '¡CRAC!',
    titulo: 'No pude preparar el reto.',
    motivo: 'Revisa tu conexión y vuelve a intentarlo. Este intento no cuenta.',
  },
};

const INFRACCION: Record<MotivoInfraccion, string> = {
  'salio-de-pantalla': 'Saliste de la pantalla durante el reto.',
  'perdio-foco': 'La ventana perdió el foco.',
  captura: 'Nada de capturas de pantalla.',
};

function tituloDe(reto: Reto, ficha: Ficha | null): string {
  // El nombre de cada minijuego sale solo de su FICHA; mientras llega, un rótulo neutro.
  if (reto.tipo === 'minijuego') return ficha?.nombre || 'Reto del día';
  return reto.categoria === 'matematicas' ? 'Matemáticas' : 'Cultura general';
}

function coincide(reto: Reto, forzar: TipoForzado): boolean {
  return reto.tipo === 'minijuego' ? reto.juego === forzar : reto.categoria === forzar;
}

export function crearControladorReto(
  dialogo: HTMLDialogElement,
  alGanar: (dia: number, origen: HTMLElement) => void,
  opciones: OpcionesReto = {},
): ControladorReto {
  const q = <T extends Element>(sel: string): T => dialogo.querySelector<T>(sel)!;
  const diaEl = q<HTMLElement>('[data-reto-dia]');
  const tituloEl = q<HTMLElement>('[data-reto-titulo]');
  const etiquetaEl = q<HTMLElement>('[data-reto-etiqueta]');
  const tiempoEl = q<HTMLElement>('[data-reto-tiempo]');
  const reglaEl = q<HTMLElement>('[data-reto-regla]');
  const empezarBtn = q<HTMLButtonElement>('[data-accion="empezar"]');
  const empezarTexto = q<HTMLElement>('[data-empezar-texto]');
  const contenedor = q<HTMLElement>('[data-contenedor]');
  const marcoLienzo = q<HTMLElement>('[data-marco-lienzo]');
  const instruccion = q<HTMLElement>('[data-instruccion]');
  const onomatopeya = q<HTMLElement>('[data-onomatopeya]');
  const avisoTitulo = q<HTMLElement>('[data-aviso-titulo]');
  const avisoMotivo = q<HTMLElement>('[data-aviso-motivo]');
  const otroBtn = q<HTMLButtonElement>('[data-accion="otro"]');
  const otroTexto = q<HTMLElement>('[data-otro-texto]');
  const exitoEl = q<HTMLElement>('[data-exito]');

  const cronometro = crearCronometro({
    raiz: q<HTMLElement>('[data-crono]'),
    cifra: q<HTMLElement>('[data-crono-cifra]'),
    tinta: q<HTMLElement>('[data-crono-tinta]'),
  });

  let fase: Fase = 'antesala';
  let sesion: Sesion | null = null;
  let origen: HTMLElement | null = null;
  let ultimoAviso: TipoAviso | null = null;
  let cerrandoPorExito = false;

  function ponerFase(f: Fase, motivo?: TipoAviso): void {
    fase = f;
    dialogo.dataset.fase = f;
    if (motivo) dialogo.dataset.motivo = motivo;
    else delete dialogo.dataset.motivo;
  }

  function prepararBotonEmpezar(listo: boolean, texto: string): void {
    empezarBtn.disabled = !listo;
    empezarTexto.textContent = texto;
  }

  /** Detiene todo lo que corre en un reto. No quita el velo. */
  function desmontar(s: Sesion): void {
    cronometro.detener();
    s.guardia?.desactivar();
    s.guardia = null;
    if (s.montado) {
      try {
        s.montado.destruir();
      } catch {
        /* el reto ya estaba desmontado */
      }
      s.montado = null;
    }
    if (s.lienzo) s.lienzo.tabIndex = -1;
  }

  function limpiarJuego(): void {
    quitarVelo(contenedor);
    marcoLienzo.replaceChildren();
    instruccion.textContent = '';
    cronometro.reiniciar();
  }

  function crearLienzo(): HTMLCanvasElement {
    const lienzo = document.createElement('canvas');
    lienzo.className = 'reto__lienzo';
    lienzo.tabIndex = 0;
    lienzo.setAttribute('role', 'application');
    lienzo.setAttribute('aria-label', 'Reto del día: se muestra solo de forma visual');
    return lienzo;
  }

  async function sortear(): Promise<Reto> {
    const { sortearReto } = await import('../lib/retos/sorteo');
    const p = leerProgreso();
    if (!opciones.forzar) return sortearReto(azarDelSistema, { ultimoReto: p.ultimoReto, vistos: p.vistos });
    const historial = { ultimoReto: null, vistos: p.vistos };
    let reto = sortearReto(azarDelSistema, historial);
    for (let i = 0; i < 400 && !coincide(reto, opciones.forzar); i++) reto = sortearReto(azarDelSistema, historial);
    return reto;
  }

  /** Las preguntas se presentan con sus propios datos; los minijuegos, con su FICHA cuando llega. */
  function rellenarAntesala(reto: Reto, ficha: Ficha | null): void {
    tituloEl.textContent = tituloDe(reto, ficha);
    // La etiqueta de una pregunta («Cine», «Porcentajes») es su tema, nunca su enunciado.
    etiquetaEl.textContent = reto.tipo === 'pregunta' ? reto.pregunta.etiqueta : '';
    etiquetaEl.hidden = !etiquetaEl.textContent;
    reglaEl.textContent = reto.tipo === 'minijuego' ? (ficha?.regla ?? '') : '';
    reglaEl.hidden = !reglaEl.textContent;
    const segundos = reto.tipo === 'pregunta' ? reto.pregunta.segundos : ficha?.segundos;
    if (typeof segundos === 'number' && segundos > 0) {
      const cifra = document.createElement('span');
      cifra.className = 'globo__tiempo';
      cifra.textContent = String(segundos);
      tiempoEl.replaceChildren('Tienes ', cifra, reto.tipo === 'pregunta' ? ' segundos para responder.' : ' segundos.');
    } else {
      tiempoEl.textContent = reto.tipo === 'minijuego' && !ficha ? 'Preparando el juego…' : 'El reloj arranca en cuanto empiece el juego.';
    }
  }

  /** Antesala de un reto nuevo (o del mismo, si `repetir`). */
  async function presentar(s: Sesion, repetir = false): Promise<void> {
    limpiarJuego();
    ponerFase('antesala');
    ultimoAviso = null;
    if (!repetir || !s.reto) {
      prepararBotonEmpezar(false, 'Barajando…');
      try {
        s.reto = await sortear();
      } catch {
        if (s === sesion) mostrarAviso(s, 'carga');
        return;
      }
      if (s !== sesion) return;
      registrarReto(s.reto.id);
      s.cargado = null;
    }
    s.terminado = false;
    rellenarAntesala(s.reto, s.cargado?.ficha ?? null);
    // El código del reto se descarga aquí: así su ficha se puede mostrar y «¡Empezar!» es inmediato.
    if (!s.cargado) {
      prepararBotonEmpezar(false, 'Preparando…');
      const reto = s.reto;
      try {
        // El cargador también es perezoso: nada del código de los retos viaja con la plana.
        const { cargarReto } = await import('./montadores');
        s.cargado = await cargarReto(reto);
      } catch {
        if (s === sesion) mostrarAviso(s, 'carga');
        return;
      }
      if (s !== sesion || s.reto !== reto) return;
    }
    rellenarAntesala(s.reto, s.cargado.ficha);
    prepararBotonEmpezar(true, '¡Empezar!');
    empezarBtn.focus({ preventScroll: true });
  }

  async function empezar(s: Sesion): Promise<void> {
    if (s !== sesion || fase !== 'antesala' || !s.reto || !s.cargado || !dialogo.open) return;
    const montar = s.cargado.montar;

    ponerFase('curso');
    const lienzo = crearLienzo();
    marcoLienzo.replaceChildren(lienzo);
    s.lienzo = lienzo;
    s.terminado = false;
    instruccion.textContent = '';
    cronometro.reiniciar();
    lienzo.focus({ preventScroll: true });

    if (!opciones.sinGuardia) {
      s.guardia = activarGuardia({ contenedor, alInfringir: (motivo) => infringir(s, motivo) });
    }

    const contexto: ContextoReto = {
      lienzo,
      tema: leerTema(lienzo),
      azar: azarDelSistema,
      cronometro,
      anunciar: (mensaje) => {
        if (s === sesion && !s.terminado) instruccion.textContent = mensaje;
      },
      alTerminar: (resultado) => terminar(s, resultado),
    };

    try {
      const montado = montar(contexto);
      if (s.terminado || s !== sesion) {
        montado.destruir();
      } else {
        s.montado = montado;
      }
    } catch {
      if (s === sesion && !s.terminado) {
        s.terminado = true;
        desmontar(s);
        mostrarAviso(s, 'carga');
      }
    }
  }

  function terminar(s: Sesion, resultado: ResultadoReto): void {
    if (s !== sesion || s.terminado) return;
    s.terminado = true;
    desmontar(s);
    if (resultado.superado) {
      celebrar(s);
    } else {
      registrarIntentoFallido(s.dia);
      mostrarAviso(s, resultado.motivo);
    }
  }

  function infringir(s: Sesion, motivo: MotivoInfraccion): void {
    if (s !== sesion || s.terminado) return;
    s.terminado = true;
    desmontar(s);
    registrarIntentoFallido(s.dia);
    mostrarAviso(s, 'trampa', motivo);
  }

  function abandonar(s: Sesion): void {
    if (s !== sesion || s.terminado || fase !== 'curso') return;
    s.terminado = true;
    desmontar(s);
    registrarIntentoFallido(s.dia);
  }

  function mostrarAviso(s: Sesion, tipo: TipoAviso, infraccion?: MotivoInfraccion): void {
    if (s !== sesion) return;
    const aviso = AVISOS[tipo];
    ultimoAviso = tipo;
    ponerFase('aviso', tipo);
    onomatopeya.textContent = aviso.onomatopeya;
    avisoTitulo.textContent = aviso.titulo;
    avisoMotivo.textContent = infraccion ? `${INFRACCION[infraccion]} ${aviso.motivo}` : aviso.motivo;
    otroTexto.textContent = tipo === 'carga' ? 'Reintentar' : 'Otro reto';
    otroBtn.disabled = false;
    otroBtn.focus({ preventScroll: true });
  }

  function celebrar(s: Sesion): void {
    marcarAbierto(s.dia);
    ponerFase('exito');
    exitoEl.textContent = '¡Lo lograste!';
    setTimeout(
      () => {
        if (s !== sesion || !dialogo.open) return;
        cerrandoPorExito = true;
        const desde = origen;
        dialogo.close();
        if (desde) alGanar(s.dia, desde);
      },
      movimientoReducido() ? 700 : 1150,
    );
  }

  // ── Acciones ────────────────────────────────────────────────
  dialogo.addEventListener('click', (e) => {
    const boton = (e.target as Element).closest<HTMLButtonElement>('button[data-accion]');
    if (!boton || boton.disabled || !sesion) return;
    const s = sesion;
    switch (boton.dataset.accion) {
      case 'empezar':
        void empezar(s);
        break;
      case 'abandonar':
        abandonar(s);
        mostrarAviso(s, 'abandono');
        break;
      case 'otro':
        otroBtn.disabled = true;
        void presentar(s, ultimoAviso === 'carga');
        break;
      case 'cerrar':
        dialogo.close();
        break;
    }
  });

  // Escape: durante un reto en curso cuenta como abandono; durante el éxito no cierra.
  dialogo.addEventListener('cancel', (e) => {
    if (fase === 'exito') {
      e.preventDefault();
      return;
    }
    if (sesion && fase === 'curso') abandonar(sesion);
  });

  dialogo.addEventListener('close', () => {
    const s = sesion;
    if (s) {
      if (fase === 'curso') abandonar(s);
      desmontar(s);
    }
    sesion = null;
    limpiarJuego();
    ponerFase('antesala');
    if (!cerrandoPorExito) origen?.focus({ preventScroll: true });
    cerrandoPorExito = false;
  });

  async function abrir(dia: number, desde: HTMLElement, apertura: AperturaReto = {}): Promise<void> {
    if (dialogo.open) return;
    origen = desde;
    const s: Sesion = { dia, reto: null, cargado: null, montado: null, guardia: null, lienzo: null, terminado: false };
    sesion = s;
    diaEl.textContent = String(dia);
    tituloEl.textContent = `Reto del día ${dia}`;
    tiempoEl.textContent = '';
    etiquetaEl.hidden = true;
    reglaEl.hidden = true;
    ponerFase('antesala');
    dialogo.showModal();
    await presentar(s);

    if (apertura.aviso && s === sesion && s.reto) {
      // Solo desarrollo: enseñar un aviso sin contar ningún intento.
      if (apertura.aviso === 'trampa') {
        ponerFase('curso');
        marcoLienzo.replaceChildren(crearLienzo());
        instruccion.textContent = '';
        ponerVelo(contenedor);
        s.terminado = true;
        mostrarAviso(s, 'trampa', 'salio-de-pantalla');
      } else {
        s.terminado = true;
        mostrarAviso(s, apertura.aviso);
      }
      return;
    }
    if (apertura.empezar) await empezar(s);
  }

  return {
    abrir,
    get abierto() {
      return dialogo.open;
    },
  };
}
