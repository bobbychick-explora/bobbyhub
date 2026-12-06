import { defineConfig, type Plugin } from 'vite'
import { timerStorageKey } from './src/timer-state.ts'
import layout from './widget/layout.json' with { type: 'json' }
import { serveWidgetStatus, statusPath, widgetStatus, writeJson } from './widget/status.ts'

const releaseEndpoint = process.env.COUNTDOWN_WIDGET_ENDPOINT
if (releaseEndpoint && new URL(releaseEndpoint).protocol !== 'https:') {
  throw new Error('COUNTDOWN_WIDGET_ENDPOINT must be an absolute HTTPS URL')
}

function widgetManifest(endpoint: string) {
  return {
    layout: 'layout.json',
    config: {
      snapshot: { type: 'string', source: { localStorage: timerStorageKey }, required: false },
    },
    interval: { seconds: 60 },
    data: {
      endpoint,
      interval: 60,
      request: { method: 'GET', url: endpoint, query: { snapshot: { from: 'config.snapshot' } } },
      responseMap: { primary: '$.primary', secondary: '$.secondary' },
    },
    defaultData: { config: { snapshot: '{}' }, response: widgetStatus(null) },
    bindings: { primary: { from: 'data.primary' }, secondary: { from: 'data.secondary' } },
  }
}

const countdownWidget: Plugin = {
  name: 'countdown-widget',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`)
      if (url.pathname === '/widget/manifest.json') {
        writeJson(response, widgetManifest(new URL(statusPath, url).href))
      } else if (url.pathname === '/widget/layout.json') {
        writeJson(response, layout)
      } else if (!serveWidgetStatus(url, request, response)) {
        next()
      }
    })
  },
  generateBundle() {
    if (!releaseEndpoint) return
    this.emitFile({ type: 'asset', fileName: 'widget/manifest.json', source: JSON.stringify(widgetManifest(releaseEndpoint)) })
    this.emitFile({ type: 'asset', fileName: 'widget/layout.json', source: JSON.stringify(layout) })
  },
}

export default defineConfig({
  base: './',
  build: { target: 'safari16' },
  plugins: [countdownWidget],
})
