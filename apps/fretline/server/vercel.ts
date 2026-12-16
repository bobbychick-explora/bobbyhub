import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleUltimateGuitar } from './ultimate-guitar.ts'

// Keep the same URL, CORS rules and chart validation as the Worker.
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'https://localhost')
  const headers = new Headers()
  const marker = req.headers['x-fretline-import']
  if (typeof marker === 'string') headers.set('X-Fretline-Import', marker)
  const response = await handleUltimateGuitar(new Request(url, { method: req.method, headers }), true)
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(await response.text())
}
