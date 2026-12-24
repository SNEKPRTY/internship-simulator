import { svelte } from '@sveltejs/vite-plugin-svelte'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/** A private build may draw the picture with a look of its own. It stays out of this repository, like the finished interns. */
const look = fileURLToPath(new URL(process.env.PRIVATE_LOOK || 'src/view/look.ts', import.meta.url))

export default defineConfig({
  // Relative paths let the build run from any folder, including a preview address.
  base: './',
  plugins: [svelte()],
  resolve: { alias: { '#look': look } },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
})
