// VERIFIED: No hardcoded prod URLs — dev proxy target comes from VITE_BACKEND_URL env var
// (defaults to localhost only for local dev); /api is proxied to the backend in dev.
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendUrl = env.VITE_BACKEND_URL || 'http://localhost:3001';

  return {
    plugins: [react()],
    // GitHub Pages / relative asset friendly.
    base: './',
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: backendUrl,
          changeOrigin: true,
        },
      },
    },
  };
});
