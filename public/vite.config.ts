import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const target = process.env.API_URL || 'http://127.0.0.1:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4321,
    proxy: {
      '/api': {
        target,
        changeOrigin: false,
      },
    },
  },
  preview: {
    port: 4322,
    proxy: {
      '/api': {
        target,
        changeOrigin: false,
      },
    },
  },
});
