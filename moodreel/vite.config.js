import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
import { visualizer } from 'rollup-plugin-visualizer';

const analyze = process.env.ANALYZE === '1';

// Development and preview exercise the same handler as the production route.
import { handleTmdbRequest } from './api/tmdb.js';
function tmdbMiddleware(readKey) {
  const install = server => {
    server.middlewares.use(async (req, res, next) => {
      const requestUrl = new URL(req.url || '/', 'http://localhost');
      if (requestUrl.pathname !== '/api/tmdb') return next();
      const response = {
        setHeader: (name, value) => res.setHeader(name, value),
        status(code) {
          res.statusCode = code;
          return this;
        },
        json(body) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        },
        end() {
          res.end();
        },
      };
      await handleTmdbRequest(
        { method: req.method, query: Object.fromEntries(requestUrl.searchParams) },
        response,
        { readKey }
      );
    });
  };
  return { name: 'moodreel-tmdb-proxy', configureServer: install, configurePreviewServer: install };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'TMDB_');
  const readKey = () => env.TMDB_API_KEY;
  return {
    // Do not serialize arbitrary VITE_ variables into the browser environment.
    envPrefix: ['VITE_VAPID_PUBLIC_KEY'],
    plugins: [
      tmdbMiddleware(readKey),
      react(),
      VitePWA({
        registerType: 'prompt',
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/api\.themoviedb\.org\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/image\.tmdb\.org\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'tmdb-images',
                expiration: { maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts',
                expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 60 * 60 },
              },
            },
          ],
        },
        manifest: {
          name: 'MoodReel',
          short_name: 'MoodReel',
          description: 'Discover movies and TV shows that match your mood.',
          theme_color: '#09090b',
          background_color: '#09090b',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          scope: '/',
          start_url: '/',
          lang: 'en',
          categories: ['entertainment', 'movies', 'utilities'],
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/maskable-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
      }),
      ...(analyze
        ? [
            visualizer({
              filename: path.resolve(import.meta.dirname, 'build/stats.html'),
              gzipSize: true,
              open: false,
            }),
          ]
        : []),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    server: {
      port: 3000,
      open: true,
    },
    build: {
      outDir: 'build',
      sourcemap: false,
      target: 'es2022',
      chunkSizeWarningLimit: 500,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react-dom')) return 'vendor';
            if (id.includes('node_modules/react')) return 'vendor';
            if (id.includes('node_modules/react-router')) return 'router';
            if (id.includes('node_modules/axios')) return 'data';
          },
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/setupTests.js'],
      include: ['src/**/*.{test,spec}.{js,jsx}'],
      css: false,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov'],
        include: ['src/**/*.{js,jsx}'],
      },
    },
  };
});
