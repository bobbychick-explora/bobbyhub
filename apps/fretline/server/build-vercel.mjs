import { build } from 'vite'
import { fileURLToPath } from 'node:url'

// Stage only the bundled function for upload. Exclude the app, tests and local files.
await build({
  configFile: false,
  root: fileURLToPath(new URL('../', import.meta.url)),
  publicDir: false,
  build: {
    target: 'node22',
    outDir: 'vercel.local/api',
    emptyOutDir: true,
    lib: { entry: 'server/vercel.ts', formats: ['es'], fileName: () => 'ultimate-guitar.mjs' },
  },
})
