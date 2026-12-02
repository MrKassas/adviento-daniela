import { defineConfig } from 'astro/config';

/**
 * Despliegue estático en GitHub Pages.
 *
 * Si cambias de cuenta o de nombre de repositorio, ajusta estas dos líneas:
 *   - `site`: https://<tu-usuario>.github.io   (en minúsculas)
 *   - `base`: '/<nombre-del-repositorio>'      ('/' si usas dominio propio o un repo <usuario>.github.io)
 */
const SITIO = 'https://mrkassas.github.io';
const BASE = '/adviento-daniela';

export default defineConfig({
  output: 'static',
  site: SITIO,
  base: BASE,
  trailingSlash: 'ignore',
  devToolbar: { enabled: false },
  vite: {
    build: { sourcemap: false },
  },
});
