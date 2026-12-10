import { defineConfig } from 'vite'

// React without @vitejs/plugin-react: esbuild's automatic JSX runtime is all this app needs.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  worker: { format: 'es' },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, target: 'es2022' },
})
