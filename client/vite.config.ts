
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyConfig = {
  '/api': {
    target: 'http://localhost:3000',
    changeOrigin: true,
  },
  '/ws': {
    target: 'ws://localhost:3000',
    ws: true,
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react()],

  server: {
    port: 5173,
    proxy: proxyConfig,
  },

  preview: {
    port: 4173,
    proxy: proxyConfig,
  },

  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
