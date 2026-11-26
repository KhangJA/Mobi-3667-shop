import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // Keep Vite output out of node_modules and away from any shared dependency tree.
  cacheDir: fileURLToPath(new URL('./.test-cache', import.meta.url)),
  test: {
    env: { NODE_ENV: 'test', DATABASE_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '' },
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 60000,
    setupFiles: ['./tests/setup.js']
  }
});
