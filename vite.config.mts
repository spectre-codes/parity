import { defineConfig } from 'vite';
export default defineConfig({ root: 'ui', base: './', build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', modulePreload: { polyfill: false } } });
