/// <reference types="vitest/config" />
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Mise is an Android app. `--mode harness` (npm run dev, the browser tests) builds
// the same page with the phone faked: these packages, and Mise's own plugins
// (src/platform/fake/web.ts), are swapped for the fakes in src/platform/fake/.
const fake = (file: string) => fileURLToPath(new URL(`./src/platform/fake/${file}`, import.meta.url));
const HARNESS = {
  '@capacitor/share': fake('share.ts'),
  '@capacitor/filesystem': fake('filesystem.ts'),
  '@capacitor/local-notifications': fake('notifications.ts'),
  '@capacitor-community/keep-awake': fake('keepAwake.ts'),
};

export default defineConfig(({ mode }) => ({
  plugins: [svelte()],
  resolve: { alias: mode === 'harness' ? HARNESS : {} },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? 'dev'),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Keep in sync with android.minWebViewVersion in capacitor.config.ts.
    target: ['chrome111'],
  },
  server: {
    port: 5173,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
}));
