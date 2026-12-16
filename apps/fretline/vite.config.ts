import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin, type ViteDevServer } from 'vite'
import { endpoint, handleUltimateGuitar } from './server/ultimate-guitar.ts'

const deployedRelay = `https://fretline-import.vercel.app${endpoint}`

function ultimateGuitarImport(relay: URL | null): Plugin {
  function mount({ middlewares }: Pick<ViteDevServer, 'middlewares'>) {
    middlewares.use(async (request, response, next) => {
      const path = URL.parse(request.url ?? '/', 'http://localhost')
      if (path?.pathname !== endpoint) {
        next()
        return
      }
      const url = URL.parse(endpoint + path.search, `http://${request.headers.host ?? 'localhost'}`)
      if (!url) {
        response.writeHead(400).end()
        return
      }
      const headers = new Headers()
      for (const name of ['origin', 'x-fretline-import']) {
        const value = request.headers[name]
        if (typeof value === 'string') headers.set(name, value)
      }
      const result = await handleUltimateGuitar(new Request(url, { method: request.method, headers }))
      response.writeHead(result.status, Object.fromEntries(result.headers))
      response.end(await result.text())
    })
  }
  return {
    name: 'fretline-ultimate-guitar-import',
    configureServer: mount,
    configurePreviewServer: mount,
    generateBundle() {
      const manifest = JSON.parse(readFileSync(new URL('./app.json', import.meta.url), 'utf8'))
      if (relay) {
        manifest.permissions.push({
          name: 'network',
          desc: 'Import public Cifra Club and Ultimate Guitar charts through the Fretline relay.',
          whitelist: [relay.origin],
        })
      }
      this.emitFile({ type: 'asset', fileName: '.fretline-app.json', source: JSON.stringify(manifest, null, 2) })
    },
  }
}

export default defineConfig(({ command }) => {
  const relaySetting = (process.env.FRETLINE_IMPORT_RELAY ?? (command === 'build' ? deployedRelay : '')).trim()
  const relay = relaySetting ? URL.parse(relaySetting) : null
  if (relaySetting && (!relay || relay.protocol !== 'https:' || relay.pathname !== endpoint
    || relay.username || relay.password || relay.search || relay.hash)) {
    throw new Error(`FRETLINE_IMPORT_RELAY must be an HTTPS URL ending in ${endpoint}`)
  }
  return {
    base: './',
    define: { __FRETLINE_IMPORT_RELAY__: JSON.stringify(relay?.href ?? '') },
    plugins: [ultimateGuitarImport(relay)],
    build: { target: 'safari16' },
  }
})
