import type { IncomingMessage, ServerResponse } from 'node:http'
import { defaultDuration, formatCountdown, readTimerSnapshot, second } from '../src/timer-state.ts'

export const statusPath = '/widget/status'

export function widgetStatus(raw: string | null, now = Date.now()) {
  const snapshot = readTimerSnapshot(raw)
  if (!snapshot || snapshot.phase === 'ready') {
    return { primary: formatCountdown(snapshot?.durationSeconds ?? defaultDuration), secondary: 'Ready' }
  }
  if (snapshot.phase === 'paused') {
    return { primary: `${formatCountdown(Math.ceil(snapshot.remainingMs / second))} left`, secondary: 'Paused' }
  }
  if (snapshot.phase === 'running' && snapshot.deadline > now) {
    return { primary: `Ends ${snapshot.endTime}`, secondary: 'Running' }
  }
  return { primary: 'Time’s up!', secondary: 'Finished' }
}

export function serveWidgetStatus(url: URL, request: IncomingMessage, response: ServerResponse) {
  if (url.pathname !== statusPath) return false
  if (request.method !== 'GET') {
    response.writeHead(405, { Allow: 'GET' }).end()
  } else {
    writeJson(response, widgetStatus(url.searchParams.get('snapshot')))
  }
  return true
}

export function writeJson(response: ServerResponse, value: unknown) {
  response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(value))
}
