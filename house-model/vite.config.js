import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',          // src/config/house.js picks the house with a top-level await
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        plans: resolve(__dirname, 'plans.html'),
      },
    },
  },
});
