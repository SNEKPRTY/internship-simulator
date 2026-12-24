import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative paths let the build run from any folder, including a preview address.
  base: './',
  plugins: [svelte()],
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
})
