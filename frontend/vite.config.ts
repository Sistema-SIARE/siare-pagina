import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Mismo origen en desarrollo; las credenciales de Supabase solo viven en backend.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api(?=\/|$)/, ''),
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => {
            if ('writeHead' in res && !res.headersSent) {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({
                error: {
                  code: 'API_NO_DISPONIBLE',
                  message: 'La API del backend no está respondiendo en http://127.0.0.1:4001. Configura backend/.env e inicia el servidor backend.',
                  details: {},
                },
              }));
            }
          });
        },
      },
    },
  },
});
