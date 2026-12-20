/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// Ports are fixed by the mission (dev 5317, preview 5318) and must never fall back.
export default defineConfig({
  base: './',
  server: {
    port: 5317,
    strictPort: true,
  },
  build: {
    // The only large chunk is the lazily loaded 3D view (Three.js, ~550 kB min / ~140 kB gzip), fetched on the
    // first switch to 3D; the initial 2D bundle stays small.
    chunkSizeWarningLimit: 700,
  },
  preview: {
    port: 5318,
    strictPort: true,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
