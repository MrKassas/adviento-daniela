# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Astro (elegido por el autor), salida estática, TypeScript, sin framework de UI: los retos se pintan en `<canvas>` con JavaScript propio. Despliegue en GitHub Pages mediante GitHub Actions en cada push a `main`. Repositorio público `MrKassas/adviento-daniela`.

## Users

Una sola persona: Daniela. Abre el calendario una vez al día, del 1 al 24 de diciembre de 2026, desde su móvil o su computador, en Colombia (zona `America/Bogota`). Sesiones cortas, de uno o dos minutos. Sus gustos declarados por el autor: Snoopy y Harry Potter.

El segundo usuario es el autor: escribe él mismo las 24 cartas editando `src/data/cartas.ts` antes de publicar.

## Product Purpose

Un regalo en forma de ritual diario: una carta escrita a mano por el autor para cada día de Adviento. Cada carta se gana superando un reto breve y solo puede intentarse cuando su fecha real ya llegó. Tiene éxito si Daniela vuelve cada día y siente que alguien lo hizo para ella.

## Positioning

Las cartas no son contenido genérico: las escribe una persona concreta para otra. El bloqueo por fecha real y el reto imposible de delegar hacen que cada carta sea esperada y ganada, no simplemente leída.

## Operating Context

- Título: "Calendario de Adviento para Daniela".
- 24 días, del 1 al 24 de diciembre de 2026. Un día se puede intentar si la fecha real en Bogotá es igual o posterior a la suya; los días pasados siguen disponibles.
- La fecha se consulta en fuentes de red; el reloj del dispositivo nunca desbloquea nada. Sin conexión solo siguen disponibles los días ya verificados antes.
- El progreso vive en `localStorage` del dispositivo de Daniela.

## Capabilities and Constraints

- Antes de cada carta, un reto sorteado al azar entre tres categorías: matemáticas básicas, cultura general de opción múltiple y minijuegos en canvas (memoria de secuencia, reflejos, puzle deslizante).
- Si falla o abandona, no hay carta; el siguiente intento sortea un reto distinto.
- Capa anti-trampas activa solo durante el reto: salir de la pantalla anula el intento; temporizador de 12 a 15 segundos por pregunta; enunciados y opciones pintados en `<canvas>`, nunca como texto del DOM; sin clic derecho, selección ni atajos de copia o inspección; desenfoque inmediato del reto ante Impr Pant o pérdida de foco.
- Sitio totalmente estático: no hay servidor ni secretos. Las protecciones son disuasión, no seguridad.
- Las cartas se guardan en claro en `src/data/cartas.ts`, en un repositorio público.

## Brand Commitments

- Interfaz editorial, cálida, táctil y artesanal, con identidad propia.
- Prohibido: degradados genéricos morado/azul, tarjetas planas repetidas, tipografías por defecto y plantillas navideñas de cliché.
- Animaciones fluidas al abrir cada día. Diseño responsivo para móvil y escritorio.
- Snoopy y Harry Potter son afinidades de Daniela, no material del sitio: no se reproducen personajes, nombres, ilustraciones ni logotipos con derechos.

## Evidence on Hand

- No hay cartas todavía: el autor las escribirá. `cartas.ts` lleva solo marcadores; ningún trabajo futuro debe inventar su contenido.
- No hay fotos, ilustraciones ni otros materiales del autor.
- Banco propio de 150 preguntas de cultura general y generador de matemáticas en el repositorio.

## Product Principles

1. La carta es el regalo; todo lo demás existe para que llegar a ella se sienta ganado.
2. Un día, una apertura: el calendario no se puede adelantar ni resolver por delegación.
3. El reto es un juego, no un examen: breve, justo y distinto cada vez.
4. Hecho para una persona: nada debe parecer una plantilla reutilizable.
5. El autor edita un solo archivo para personalizarlo todo.

## Accessibility & Inclusion

Los enunciados de los retos se pintan en canvas por decisión explícita del autor, así que no son legibles por lectores de pantalla. El resto de la interfaz mantiene semántica, foco visible, contraste suficiente y respeto por `prefers-reduced-motion`.
