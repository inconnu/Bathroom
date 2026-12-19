/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// Ports are fixed by the mission (dev 5317, preview 5318) and must never fall back.
export default defineConfig({
  base: './',
  server: {
    port: 5317,
    strictPort: true,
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
