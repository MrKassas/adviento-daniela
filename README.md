# Calendario de Adviento para Daniela

Calendario de adviento del 1 al 24 de diciembre de 2026, con forma de página dominical de historietas. Cada día se entinta una viñeta nueva, y para leer la carta de ese día hay que superar un reto breve contra reloj.

El sitio es estático (Astro) y se publica en GitHub Pages. No tiene servidor ni base de datos: todo corre en el navegador.

## Escribir las cartas

Todas las cartas viven en `src/data/cartas.ts`. Es el único archivo que hay que editar para escribir el contenido.

Cada carta es un objeto dentro del arreglo `CARTAS`:

```ts
{
  dia: 1,
  titulo: 'Tu título aquí',
  texto: `
Tu texto aquí.

Una línea en blanco separa un párrafo del siguiente.
`,
  posdata: 'P. D. Tu posdata aquí', // opcional
},
```

- `dia` identifica la carta (1 a 24). No lo cambies.
- `titulo` es el encabezado corto de la carta.
- `texto` es el cuerpo, entre comillas invertidas. Una línea en blanco crea un párrafo nuevo. Un salto de línea simple se respeta tal cual, útil para versos o listas.
- `posdata` es opcional.

Si una comilla invertida (`` ` ``) o la secuencia `${` aparecen dentro del texto, escríbelas como `` \` `` y `\${` para que el archivo no se rompa.

Los valores generales valen para todas las cartas:

```ts
export const SALUDO = 'Tu saludo:';            // primera línea de cada carta
export const DESPEDIDA = 'Tu despedida,';      // antes de la firma
export const FIRMA = 'Tu firma';               // firma final
```

Una carta concreta puede usar sus propios `saludo`, `despedida` o `firma` añadiéndolos a su objeto. Estos campos tienen prioridad sobre los generales solo en esa carta.

**Marcador de texto pendiente.** Todo lo que empiece por `✎` indica un texto sin escribir. Al compilar, la consola muestra un aviso con los días que todavía tienen marcadores, y otro si falta alguno de `SALUDO`, `DESPEDIDA` o `FIRMA`. Para dar una carta por terminada, sustituye todos los `✎` de ese objeto.

## Puesta en marcha

Requisitos:

- Node.js 22.22 o superior (el proyecto se desarrolló con 22.23).
- `astro` está fijado en la versión exacta 7.4.1, sin `^`, porque las versiones siguientes exigen Node 22.23.4 o más nuevo. Si actualizas Node, puedes actualizar Astro.
- En GitHub Actions se usa la versión de Node que indica `.github/workflows/deploy.yml` (actualmente 24).

Comandos, desde la carpeta del proyecto:

```bash
npm install      # instala las dependencias de package-lock.json
npm run dev      # servidor de desarrollo con recarga en caliente
npm run check    # comprueba tipos y errores de Astro y TypeScript
npm run build    # compila el sitio estático en dist/ y muestra los avisos de cartas
npm run preview  # sirve la carpeta dist/ tal como quedará publicada
```

## Probar cualquier día sin esperar

En desarrollo, la URL acepta parámetros de consulta que fuerzan estados concretos. Están implementados en `src/scripts/desarrollo.ts`, que solo se carga cuando `import.meta.env.DEV` es verdadero. **No existen en la versión publicada.**

| Parámetro | Valores | Efecto |
|---|---|---|
| `hoy` | `AAAA-MM-DD`, p. ej. `2026-12-09` | Fija la fecha de hoy (mediodía en Bogotá) como hora verificada. |
| `leidas` | números o rangos separados por comas, p. ej. `1-7,10` | Marca esos días como leídos, solo en esta sesión. No escribe en `localStorage`. |
| `abrir` | `1` a `24` | Abre el reto de ese día al cargar la página. |
| `reto` | `matematicas`, `cultura`, `memoria`, `atrapar`, `deslizante` | Fuerza el tipo de reto. |
| `empezar` | `1` | Salta la antesala. |
| `carta` | `1` a `24` | Abre directamente esa carta. |
| `aviso` | `fallo`, `tiempo`, `trampa` | Muestra ese aviso de fallo. |
| `cartela` | `1` a `24` | Muestra la cartela de esa viñeta en boceto. |
| `singuardia` | `1` | Desactiva la guardia anti-trampas. |
| `reloj` | `ninguna`, `memoria` | Simula falta de hora de red (sin referencia, o la última fecha recordada). |

Los parámetros se combinan con `&`. Ejemplo con la base real del proyecto (`/adviento-daniela`) y el puerto por defecto de Astro, que `astro.config.mjs` no cambia:

```text
http://localhost:4321/adviento-daniela/?hoy=2026-12-09&abrir=9&reto=memoria
```

Si `npm run dev` muestra otro puerto, usa ese.

## Cómo funciona el candado de fechas

- **La hora sale de la red.** Al cargar, el sitio consulta en paralelo `timeapi.io`, `time.now`, `worldtimeapi.org` y la cabecera `Date` del propio sitio. Gana la primera respuesta válida. Cada consulta tiene un límite de 5 segundos.
- **Zona horaria fija.** La fecha se calcula en `America/Bogota` (UTC−5, sin horario de verano). Un día se puede abrir cuando la fecha en Bogotá es igual o posterior a su fecha.
- **El reloj del dispositivo nunca desbloquea nada.** `Date.now()` no se usa para decidir la fecha. Después de la consulta, la hora avanza con `performance.now()`, así que cambiar la hora del sistema no altera el resultado.
- **Sin conexión.** Si ninguna fuente responde, se usa la última hora verificada guardada. Esa hora se guarda como máximo visto, por lo que nunca retrocede. Si tampoco existe, ningún día nuevo se desbloquea.
- **Almacenamiento de la hora.** Clave `adviento-daniela:ultima-hora-verificada` en `localStorage`.
- **Progreso.** Clave `adviento-daniela:progreso:v1` en `localStorage`. Guarda los días abiertos, los retos ya presentados y el número de intentos fallidos por día.

Para reiniciar el progreso, abre las herramientas de desarrollador del navegador en la página del calendario, ve a la consola y ejecuta:

```js
localStorage.removeItem('adviento-daniela:progreso:v1');
localStorage.removeItem('adviento-daniela:ultima-hora-verificada');
```

Recarga la página después. El sitio no tiene botón de reinicio.

## Los retos

Antes de cada intento se sortea un reto entre tres familias:

- **Matemáticas.** Ocho variantes de cálculo mental: suma, resta, multiplicación, división, porcentajes, secuencias, operaciones combinadas y número faltante. El tiempo va de 12 segundos (suma, resta, multiplicación, división y número faltante) a 15 segundos (secuencias), con 14 para porcentajes y operaciones combinadas.
- **Cultura general.** Preguntas de opción múltiple de un banco de 150 entradas en `src/data/trivia.ts`. Tiempo límite de 13 o 15 segundos según la longitud de la pregunta.
- **Minijuegos en canvas.** Tres juegos, cada uno con su ficha en `src/lib/retos/juegos/`:
  - **Memoria de viñetas** (`memoria.ts`, 10 segundos): mira en qué orden se encienden las viñetas y repítelo. Los 10 segundos corren en la fase de respuesta, después de ver la secuencia.
  - **Lluvia de estrellas** (`atrapar.ts`, 18 segundos): atrapa 8 estrellas con la cesta. Cada mancha de tinta que caiga dentro te quita una.
  - **La tira desordenada** (`deslizante.ts`, 40 segundos): desliza las viñetas hasta que la tira quede en orden, del 1 al 8.

El sorteo nunca repite el minijuego del intento anterior, ni la misma variante de matemáticas, ni el mismo tema de cultura general. Si el reto falla, se agota el tiempo o se abandona, la carta sigue cerrada. Se puede volver a intentar cuantas veces haga falta, y cada intento sortea un reto distinto.

Mientras hay un reto en curso, `src/lib/guardia.ts` vigila lo siguiente:

- **Salida de pantalla.** Si la pestaña se oculta, la app pasa a segundo plano o la página se congela, el intento se anula.
- **Pérdida de foco.** Si la ventana pierde el foco (otra app, otra ventana, herramientas de desarrollador), el intento se anula. Hay un margen de 400 ms al empezar.
- **Capturas e impresión.** Impr Pant, los atajos de captura de macOS (Cmd+Mayús+3, 4, 5 o S) y la impresión anulan el intento.
- **Bloqueo de atajos y menús.** Se bloquean el menú contextual, copiar, cortar, seleccionar, arrastrar, F12 y los atajos de copia e inspección habituales.

Al anular un intento, el contenido del reto se desenfoca de inmediato.

## Límites que conviene conocer

- **La guardia disuade, no protege.** Todo corre en el navegador, y quien quiera saltársela puede hacerlo. Su función es hacer el juego más justo, no impedir el acceso.
- **El repositorio es público.** `src/data/cartas.ts` se puede leer en GitHub. El sitio publicado guarda las cartas ofuscadas: al compilar, cada carta se convierte en un bloque ilegible y el navegador solo descifra la del día ganado. Esto evita verlas en el código fuente de la página, pero no oculta el contenido del repositorio. Si el contenido debe ser privado, el repositorio tendría que ser privado.
- **Las preguntas se pintan en `<canvas>` a propósito.** Así los enunciados no aparecen como texto del DOM. La consecuencia es que los lectores de pantalla no pueden leerlos.

## Publicar en GitHub Pages

El workflow `.github/workflows/deploy.yml` compila y publica en cada push a `main`. También se puede lanzar a mano desde la pestaña Actions.

Antes del primer despliegue, en el repositorio de GitHub ve a **Settings → Pages → Source** y elige **GitHub Actions**.

La URL del sitio depende de `astro.config.mjs`:

- `site`: `https://mrkassas.github.io`
- `base`: `/adviento-daniela`

Si cambia el usuario de GitHub o el nombre del repositorio, actualiza estas dos constantes. Usa `base: '/'` si se publica en un dominio propio o en un repositorio `<usuario>.github.io`.

## Estructura del proyecto

- `src/data/`: contenido editable (`cartas.ts`), banco de cultura general (`trivia.ts`) y garabatos de las viñetas (`garabatos.ts`).
- `src/pages/`: página principal (`index.astro`).
- `src/layouts/`: plantilla de la página (`Plana.astro`).
- `src/components/`: piezas de la interfaz: cabecera, viñetas, diálogos de carta y de reto, cartas selladas.
- `src/lib/`: lógica sin interfaz: tiempo, progreso, guardia, cifrado y tipos.
- `src/lib/retos/`: generación de retos (matemáticas, cultura, sorteo) y su pintura en canvas.
- `src/lib/retos/juegos/`: los tres minijuegos (memoria, atrapar y puzle deslizante).
- `src/scripts/`: código del navegador que une la interfaz con la lógica, incluido `desarrollo.ts`.
- `src/styles/`: hojas de estilo (tokens, base, página, viñetas, reto y carta).
- `public/`: archivos estáticos: icono (`favicon.svg`) y fuentes tipográficas.
- `.github/workflows/`: despliegue automático a GitHub Pages.
