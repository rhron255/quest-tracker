import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from https://<user>.github.io/quest-tracker/
export default defineConfig({
  base: '/quest-tracker/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
