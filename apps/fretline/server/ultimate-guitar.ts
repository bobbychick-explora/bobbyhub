import { chartSite, chartUrl, ImportError } from '../src/chart-url.ts'
import { parseChartPage } from '../src/chart-page.ts'

export const endpoint = '/api/ultimate-guitar'
const maxPageSize = 4 * 1024 * 1024

async function readChartPage(initial: URL) {
  const signal = AbortSignal.timeout(12_000)
  const site = chartSite(initial)
  let url = initial
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(url, {
      redirect: 'manual',
      headers: { Accept: 'text/html', 'User-Agent': 'Fretline/0.1 (public chord chart importer)' },
      signal,
    })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      const location = response.headers.get('location')
      if (!location) break
      url = chartUrl(new URL(location, url).href)
      if (chartSite(url) !== site) throw new ImportError('The chart redirected to a different site.')
      continue
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html') || !response.body) {
      const challenge = response.headers.get('cf-mitigated') === 'challenge'
      await response.body?.cancel()
      if (response.status === 403) {
        throw new ImportError(challenge
          ? `${site} requires a browser check. Open the chart and save it as HTML or PDF.`
          : `${site} declined the link request. Try Import PDF or a different public chart.`)
      }
      throw new ImportError(`${site} did not return a public chart (HTTP ${response.status}). Try Import PDF.`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let html = ''
    let size = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.length
        if (size > maxPageSize) {
          await reader.cancel()
          throw new ImportError('This chart page is too large. Try Import PDF.')
        }
        html += decoder.decode(value, { stream: true })
      }
      return html + decoder.decode()
    } finally {
      reader.releaseLock()
    }
  }
  throw new ImportError(`${site} did not return a public chart for that link.`)
}

export async function handleUltimateGuitar(request: Request, crossOrigin = false) {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' }
  if (crossOrigin) {
    // This endpoint retrieves only public Chords pages and carries no credentials.
    headers['Access-Control-Allow-Origin'] = '*'
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'X-Fretline-Import'
  }
  const respond = (data: object, status = 200) => Response.json(data, { status, headers })
  const url = new URL(request.url)
  if (url.pathname !== endpoint) return respond({ error: 'Import endpoint not found.' }, 404)
  if (request.method === 'OPTIONS' && crossOrigin) return new Response(null, { status: 204, headers })
  if (request.method === 'GET') return respond({ available: true })
  if (request.method !== 'POST' || request.headers.get('X-Fretline-Import') !== '1') {
    return respond({ error: 'This endpoint accepts imports from Fretline.' }, 405)
  }
  const origin = request.headers.get('Origin')
  if (!crossOrigin && origin && URL.parse(origin)?.host !== url.host) {
    return respond({ error: 'Open the Fretline prototype to import a link.' }, 403)
  }

  try {
    const chart = chartUrl(url.searchParams.get('url') ?? '')
    return respond(parseChartPage(await readChartPage(chart)))
  } catch (error) {
    if (error instanceof ImportError) {
      return respond({ error: error.message }, 422)
    }
    return respond({ error: 'Could not read this chart. Try again or use Import PDF.' }, 502)
  }
}
