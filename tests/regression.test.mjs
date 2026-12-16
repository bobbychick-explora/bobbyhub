import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test, before, after } from 'node:test'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { handleUltimateGuitar } from '../apps/fretline/server/ultimate-guitar.ts'

let browser
before(async () => { browser = await chromium.launch({ channel: 'chrome' }) })
after(async () => { await browser?.close() })

async function openApp(t, name) {
  const server = await createServer({
    root: resolve('apps', name), configFile: false, logLevel: 'error',
    cacheDir: 'node_modules/.vite-tests',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    resolve: { alias: { '@evenrealities/even_hub_sdk': resolve('tests/bridge.mjs') } },
    define: { __FRETLINE_IMPORT_RELAY__: JSON.stringify('https://example.invalid/') },
  })
  t.after(() => server.close())
  await server.listen()
  const page = await browser.newPage()
  t.after(() => page.close())
  page.on('pageerror', error => assert.fail(error.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => Boolean(window.tap))
  return page
}

test('Fretline advances every six seconds by default and remembers manual speeds', async t => {
  const page = await openApp(t, 'fretline')
  await page.click('#song-list button')
  assert.equal(await page.textContent('#speed-value'), '10 lines/min')
  const start = new Date('2026-01-01T12:00:00Z')
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 1000))
  await page.evaluate(() => window.tap())
  await page.clock.runFor(5999)
  assert.equal(await page.textContent('#position'), 'Line 1 of 16')
  await page.clock.runFor(1)
  assert.equal(await page.textContent('#position'), 'Line 2 of 16')
  await page.clock.resume()
  await page.locator('#speed').press('ArrowLeft')
  await page.reload()
  await page.click('#song-list button')
  assert.equal(await page.textContent('#speed-value'), '9 lines/min')
})

test('failed song saves keep the draft and retry saves exactly once', async t => {
  const page = await openApp(t, 'fretline')
  await page.click('#new-song')
  await page.fill('#title', 'Retry')
  await page.fill('#source', '[C]Hello')
  await page.evaluate(() => {
    window.write = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
  })
  await page.click('#song-form [type=submit]')
  assert.ok(await page.isVisible('#editor'))
  assert.match(await page.textContent('#editor-error'), /not saved/i)
  assert.equal(await page.inputValue('#source'), '[C]Hello')
  await page.evaluate(() => { Storage.prototype.setItem = window.write })
  await page.click('#song-form [type=submit]')
  await page.reload()
  await page.waitForFunction(() => Boolean(window.tap))
  assert.equal(await page.locator('#song-list strong').filter({ hasText: /^Retry$/ }).count(), 1)
})

test('PDF keeps repeated titles, artist names and lyrics beginning with section words', async t => {
  const page = await openApp(t, 'fretline')
  const sheet = await browser.newPage()
  await sheet.setContent('<pre>Home Chords by Someone\nVerse 1:\nG\nHome\nD\nHome\nC\nSomeone\nAm\nBreak my heart\nG\nBridge over troubled water</pre>')
  const buffer = await sheet.pdf()
  await sheet.close()
  await page.setInputFiles('#pdf-file', { name: 'Home.pdf', mimeType: 'application/pdf', buffer })
  await page.waitForSelector('#editor[open]')
  assert.equal(await page.inputValue('#source'), '{Verse 1}\n[G]Home\n[D]Home\n[C]Someone\n[Am]Break my heart\n[G]Bridge over troubled water')
})

test('each HUD page includes diagrams for all its unique cues', async t => {
  const page = await openApp(t, 'fretline')
  const frames = await page.evaluate(async () => {
    const { makePages, hudFrame } = await import('/src/glasses.ts')
    const { parseChart } = await import('/src/songs.ts')
    const pages = makePages(parseChart('[A] [B] [C] [D] [E] [F]').rows)
    return pages.map(p => hudFrame('Song', p, undefined, '', name => ({ name })).chords.map(c => c.name))
  })
  assert.ok(frames.every(frame => frame.length <= 4))
  assert.deepEqual(frames.flat(), ['A', 'B', 'C', 'D', 'E', 'F'])
})

test('Cifra Club preserves arrangement, inline headings, chord spacing and tempo', async t => {
  const chart = 'https://www.cifraclub.com.br/test/walk/simplificada.html'
  const html = `<title>Walk &amp; Run - Artist - Cifra Club</title>
    <pre data-chord-content="true"><div>\u200b[Intro] <b data-chord-name="Em">Em</b>\n</div>
    <div>\u200b<b data-chord-name="G">G</b>    <b data-chord-name="D">D</b>\n\u200bHere we go</div></pre>
    <script>{"bpm":67}</script>`
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(html, {
    headers: { 'Content-Type': 'text/html' },
  }))
  const request = link => new Request('https://example.invalid/api/ultimate-guitar?url=' + encodeURIComponent(link),
    { method: 'POST', headers: { 'X-Fretline-Import': '1' } })
  const response = await handleUltimateGuitar(request(chart + '?utm_medium=share'), true)
  assert.equal(fetchMock.mock.calls[0].arguments[0].href, chart)
  assert.equal(response.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(await response.json(), {
    title: 'Walk & Run', artist: 'Artist', bpm: 67, source: '{Intro}\n[Em]\n[G]Here [D]we go',
  })
  for (const link of ['https://www.cifraclub.com.br.example.org/test/walk/', 'https://example.com/test/walk/']) {
    assert.equal((await handleUltimateGuitar(request(link))).status, 422)
  }
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('UG tempo and repeats survive lyric alignment', async t => {
  const content = '[ch]G[/ch]    [ch]D[/ch] x2\nHere we go\n[ch]C[/ch] 3x\nAgain'
  const data = { tab: { type: 'Chords', song_name: 'Test' }, tab_view: { wiki_tab: { content } } }
  data.tab_view.strummings = [{ bpm: 0 }, { bpm: 100 }, { bpm: '69' }, { bpm: 69 }]
  const store = JSON.stringify({ store: { page: { data } } })
  t.mock.method(globalThis, 'fetch', async () => new Response(
    `<div class="js-store" data-content='${store}'></div>`, { headers: { 'Content-Type': 'text/html' } }))
  const response = await handleUltimateGuitar(new Request('http://localhost/api/ultimate-guitar?url=https://tabs.ultimate-guitar.com/tab/print?id=123', {
    method: 'POST', headers: { 'X-Fretline-Import': '1' },
  }))
  const draft = await response.json()
  assert.equal(draft.source, '[G]Here [D]we go x2\n[C]Again 3x')
  assert.equal(draft.bpm, 69)
})

test('a UG browser check offers local import without executing the saved HTML', async t => {
  const page = await openApp(t, 'fretline')
  const link = 'https://tabs.ultimate-guitar.com/tab/print?id=198052'
  let calls = 0
  await page.route('https://example.invalid/**', route => {
    calls++
    return route.fulfill({ status: 422, json: { error: 'Browser check required' } })
  })
  await page.click('#import-link')
  await page.fill('#link-url', link)
  await page.click('#link-submit')
  await page.waitForSelector('#link-open')
  assert.equal(await page.getAttribute('#link-open', 'href'), link)
  const data = { tab: { type: 'Chords', song_name: 'Test' }, tab_view: {
    strummings: [{ bpm: 69 }], wiki_tab: { content: '[ch]Am[/ch]\nExample' },
  } }
  const html = `<script>window.ranScript = true</script><div class="js-store" data-content='${JSON.stringify({store:{page:{data}}})}'></div>`
  await page.setInputFiles('#link-file', { name: 'Test.html', mimeType: 'text/html', buffer: Buffer.from(html) })
  await page.waitForSelector('#editor[open]')
  assert.equal(await page.inputValue('#source'), '[Am]Example')
  assert.equal(await page.inputValue('#chart-bpm'), '69')
  assert.equal(await page.evaluate(() => window.ranScript), undefined)
  assert.equal(calls, 1)
})

test('imported BPM, tap tempo and manual overrides stay with the selected song', async t => {
  const page = await openApp(t, 'fretline')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route('https://example.invalid/**', route => route.fulfill({
    json: { title: 'Test', artist: 'Artist', bpm: 69, source: '[G]Hello\n[C]Again' },
  }))
  await page.click('#import-link')
  await page.fill('#link-url', 'https://tabs.ultimate-guitar.com/tab/print?id=198052')
  await page.click('#link-submit')
  await page.waitForSelector('#editor[open]')
  assert.equal(await page.inputValue('#chart-bpm'), '69')
  await page.click('#song-form [type=submit]')
  assert.equal(await page.textContent('#speed-value'), '8.6 lines/min')
  const start = new Date('2026-01-01T12:00:00Z')
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 1000))
  await page.evaluate(() => window.tap())
  await page.clock.runFor(6955)
  assert.equal(await page.textContent('#position'), 'Line 1 of 2')
  await page.clock.runFor(3)
  assert.equal(await page.textContent('#position'), 'Line 2 of 2')
  await page.evaluate(() => window.tap())
  await page.clock.resume()
  await page.click('#tempo')
  await page.evaluate(() => {
    let now = 0
    performance.now = () => now
    for (let i = 0; i < 5; i++, now += 500) document.querySelector('#tap-tempo').click()
    delete performance.now
  })
  assert.equal(await page.inputValue('#bpm'), '120')
  await page.fill('#beats', '6')
  await page.click('#tempo-form [type=submit]')
  assert.equal(await page.textContent('#speed-value'), '20 lines/min')
  await page.locator('#speed').press('ArrowLeft')
  await page.selectOption('#song', 'morning-light')
  assert.equal(await page.textContent('#speed-value'), '10 lines/min')
  await page.reload()
  await page.click('#song-list li:last-child button')
  assert.equal(await page.textContent('#speed-value'), '19 lines/min')
  await page.click('#tempo')
  assert.equal(await page.inputValue('#bpm'), '120')
  assert.equal(await page.inputValue('#beats'), '6')
  await page.fill('#bpm', '90')
  await page.click('#tempo-form [type=submit]')
  assert.equal(await page.textContent('#speed-value'), '15 lines/min')
})
