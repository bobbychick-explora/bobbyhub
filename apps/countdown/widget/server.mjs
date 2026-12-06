import { createServer } from 'node:http'
import { serveWidgetStatus, statusPath } from './status.ts'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 8787)

createServer((request, response) => {
  if (!serveWidgetStatus(new URL(request.url, 'http://localhost'), request, response)) {
    response.writeHead(404).end()
  }
}).listen(port, host, () => console.log(`Countdown widget endpoint listening on ${host}:${port}${statusPath}`))
