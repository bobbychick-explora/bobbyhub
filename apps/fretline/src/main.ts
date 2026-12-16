import { chartUrl } from './chart-url'
import './style.css'
import { chordImage } from './chord-diagram'
import { connectGlasses, hudFrame, makePages } from './glasses'
import { customShapes, example, fingering, parseChart, validBpm, type Song } from './songs'

declare const __FRETLINE_IMPORT_RELAY__: string

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const storageKey = 'fretline.songbook.v1'
const picker = get<HTMLSelectElement>('song')
const chart = get('chart')
const speedInput = get<HTMLInputElement>('speed')
const defaultSpeed = Number(speedInput.defaultValue)
const tempoDialog = get<HTMLDialogElement>('tempo-dialog')
const bpmInput = get<HTMLInputElement>('bpm')
const beatsInput = get<HTMLInputElement>('beats')
const chartBpm = get<HTMLInputElement>('chart-bpm')
const editor = get<HTMLDialogElement>('editor')
const titleInput = get<HTMLInputElement>('title')
const artistInput = get<HTMLInputElement>('artist')
const sourceInput = get<HTMLTextAreaElement>('source')
const shapesInput = get<HTMLTextAreaElement>('shapes')
const pdfFile = get<HTMLInputElement>('pdf-file')
const linkDialog = get<HTMLDialogElement>('link-dialog')
const linkInput = get<HTMLInputElement>('link-url')
const linkButton = get<HTMLButtonElement>('import-link')
const linkSubmit = get<HTMLButtonElement>('link-submit')
const linkStatus = get('link-status')
const linkRecovery = get('link-recovery')
const linkFile = get<HTMLInputElement>('link-file')
const relayEndpoint = __FRETLINE_IMPORT_RELAY__
const linkEndpoint = new URL(relayEndpoint || 'api/ultimate-guitar', document.baseURI)

function readSongbook(): { songs: Song[]; speed?: number; scrollSpeed?: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (Array.isArray(saved?.songs) && saved.songs.length) return saved
  } catch (error) {
    console.warn('[fretline] Could not read songbook', error)
  }
  return { songs: [example] }
}

const saved = readSongbook()
let song: Song | undefined
// The previous version wrote its 12 lines/min default when saving a song.
const savedSpeed = saved.scrollSpeed ?? (saved.speed === 12 ? undefined : saved.speed)
// Migrate the old global preference only to songs already in the library.
let songs = saved.songs.map(entry => savedSpeed !== undefined && Number.isFinite(savedSpeed)
  ? { ...entry, manualSpeed: Math.min(40, Math.max(4, savedSpeed)) } : entry)
let speed = defaultSpeed
let parsed = parseChart('')
let shapes = customShapes('')
let pages = makePages(parsed.rows)
let position = 0
let selectedChord = ''
let playing = false
let finished = false
let timer: number | undefined
let editId: string | undefined
let lineElements: HTMLElement[] = []
let libraryChips: HTMLButtonElement[] = []
let activeLine: HTMLElement | undefined
let refreshGlasses: (() => Promise<void>) | undefined

function saveSongbook(entries: Song[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ songs: entries }))
    get('storage-error').textContent = ''
    return true
  } catch (error) {
    console.warn('[fretline] Could not save songbook', error)
    return false
  }
}

function chordButton(chord: string, library = false) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = library ? 'chord-chip' : 'inline-chord'
  button.textContent = chord
  button.setAttribute('aria-label', `View ${chord} chord diagram`)
  button.addEventListener('click', () => {
    selectedChord = chord
    renderDiagram()
    if (!library && window.matchMedia('(max-width: 760px)').matches) {
      get('diagram').scrollIntoView({ block: 'nearest' })
    }
  })
  return button
}

function renderDiagram() {
  const diagram = get('diagram')
  diagram.replaceChildren()
  libraryChips.forEach((button, index) => {
    button.setAttribute('aria-pressed', String(parsed.chords[index] === selectedChord))
  })
  if (!selectedChord) {
    diagram.textContent = 'Add chords in the chart to see their diagrams here.'
    return
  }
  const chord = fingering(selectedChord, shapes)
  if (!chord.frets) {
    diagram.textContent = `No fingering for ${selectedChord}. Add it in Edit chart.`
    return
  }
  diagram.append(chordImage(chord))
}

function renderSongbook() {
  const list = get('song-list')
  list.replaceChildren(...songs.map(entry => {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    const title = document.createElement('strong')
    title.textContent = entry.title
    button.append(title)
    if (entry.artist) {
      const artist = document.createElement('span')
      artist.textContent = entry.artist
      button.append(artist)
    }
    button.addEventListener('click', () => {
      selectSong(entry)
      get('play').focus({ preventScroll: true })
    })
    item.append(button)
    return item
  }))
}

function renderSong(song: Song) {
  picker.replaceChildren(new Option('Back to songbook', ''),
    ...songs.map(entry => new Option(entry.title, entry.id, false, entry.id === song.id)))
  get('song-title').textContent = song.title
  get('song-artist').textContent = song.artist
  get('song-artist').hidden = !song.artist
  chart.replaceChildren()
  chart.scrollTop = 0
  lineElements = []
  activeLine = undefined

  const content = document.createDocumentFragment()
  for (const row of parsed.rows) {
    if (row.kind === 'space') continue
    if (row.kind === 'section') {
      const heading = document.createElement('h2')
      heading.className = 'section-heading'
      heading.textContent = row.title
      content.append(heading)
      continue
    }
    const line = document.createElement('div')
    line.className = 'lyric-line'
    for (const phrase of row.phrases) {
      const group = document.createElement('span')
      group.className = 'phrase'
      const cues = document.createElement('span')
      cues.className = 'cues'
      cues.append(...phrase.chords.map(chord => chordButton(chord)))
      if (phrase.lyric.trim()) {
        const lyric = document.createElement('button')
        lyric.type = 'button'
        lyric.className = 'lyric'
        lyric.textContent = phrase.lyric
        lyric.addEventListener('click', () => {
          seek(pages.findIndex(page => page.line === row.index))
        })
        group.append(cues, lyric)
      } else {
        group.append(cues)
      }
      line.append(group)
    }
    lineElements.push(line)
    content.append(line)
  }
  chart.append(content)

  selectedChord = parsed.chords[0] ?? ''
  libraryChips = parsed.chords.map(chord => chordButton(chord, true))
  get('chords').replaceChildren(...libraryChips)
  renderDiagram()
}

function formatRate(rate: number) {
  return `${Number(rate.toFixed(1))} lines/min`
}

function setSongSpeed(entry: Song) {
  speed = entry.manualSpeed ?? (validBpm(entry.bpm) ? entry.bpm / (entry.beatsPerLine ?? 8) : defaultSpeed)
  speedInput.value = String(speed)
  get('tempo').textContent = entry.bpm && !entry.manualSpeed ? `${entry.bpm} BPM` : 'Tempo'
  get('speed-value').textContent = formatRate(speed)
}

function showPosition(scroll = true) {
  const page = pages[position]
  if (!page) {
    void refreshGlasses?.()
    return
  }
  const line = page.line + 1
  const nextLine = lineElements[page.line]
  if (activeLine !== nextLine) {
    activeLine?.classList.remove('active')
    activeLine = nextLine
    activeLine.classList.add('active')
    if (scroll) {
      const offset = chart.scrollTop + activeLine.getBoundingClientRect().top - chart.getBoundingClientRect().top
      const align = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      chart.scrollTo({ top: offset - 18, behavior: align })
    }
  }
  get('play-icon').textContent = playing ? 'Ⅱ' : '▶'
  get('play-label').textContent = playing ? 'Pause' : finished ? 'Play again' : 'Auto-scroll'
  get('position').textContent = finished ? `Finished · ${parsed.lineCount} lines` : `Line ${line} of ${parsed.lineCount}`
  const fraction = finished ? 1 : position / Math.max(1, pages.length)
  get('progress-bar').style.width = `${fraction * 100}%`
  void refreshGlasses?.()
}

function schedule() {
  window.clearTimeout(timer)
  if (!playing) return
  // Share a source line's allotted time among its displays when it wraps on the G2.
  const page = pages[position]
  let first = position
  let last = position
  while (pages[first - 1]?.line === page.line) first--
  while (pages[last + 1]?.line === page.line) last++
  timer = window.setTimeout(() => {
    if (position === pages.length - 1) {
      finished = true
      pause()
      return
    }
    position++
    showPosition()
    schedule()
  }, 60_000 / speed / (last - first + 1))
}

function pause() {
  playing = false
  schedule()
  showPosition(false)
}

function toggle() {
  if (!song) return
  if (playing) {
    pause()
    return
  }
  if (finished) position = 0
  finished = false
  playing = true
  showPosition()
  schedule()
}

function seek(index: number) {
  if (!song) return
  position = Math.max(0, Math.min(pages.length - 1, index))
  finished = false
  showPosition()
  if (position === 0) chart.scrollTo({ top: 0 })
  schedule()
}

function selectSong(entry?: Song) {
  window.clearTimeout(timer)
  song = entry
  parsed = parseChart(entry?.source ?? '')
  shapes = customShapes(entry?.shapes ?? '')
  pages = makePages(parsed.rows)
  position = 0
  playing = false
  finished = false
  get('songbook').hidden = Boolean(entry)
  get('player').hidden = !entry
  get('chord-reference').hidden = !entry
  get('edit-song').hidden = !entry
  picker.hidden = !entry
  if (entry) {
    setSongSpeed(entry)
    renderSong(entry)
  }
  else renderSongbook()
  showPosition(false)
}

function openEditor(entry?: Song, imported?: Pick<Song, 'title' | 'artist' | 'source' | 'bpm'>) {
  pause()
  editId = entry?.id
  get('editor-title').textContent = entry ? 'Edit chart' : imported ? 'Review imported chart' : 'Add song'
  get('import-review').hidden = !imported
  titleInput.value = entry?.title ?? imported?.title ?? ''
  artistInput.value = entry?.artist ?? imported?.artist ?? ''
  const bpm = entry?.bpm ?? imported?.bpm
  chartBpm.value = validBpm(bpm) ? String(bpm) : ''
  sourceInput.value = entry?.source ?? imported?.source ?? ''
  shapesInput.value = entry?.shapes ?? ''
  get('editor-error').textContent = ''
  editor.querySelector('details')!.open = Boolean(entry?.shapes)
  editor.showModal()
}

picker.addEventListener('change', () => {
  selectSong(songs.find(item => item.id === picker.value))
})
get('home').addEventListener('click', event => {
  if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault()
    selectSong()
  }
})
get('new-song').addEventListener('click', () => openEditor())
get('edit-song').addEventListener('click', () => openEditor(song))
get('import-song').addEventListener('click', () => pdfFile.click())
pdfFile.addEventListener('change', async () => {
  const file = pdfFile.files?.[0]
  if (!file) return
  pdfFile.value = ''
  const buttons = ['import-song', 'import-link', 'new-song', 'edit-song'].map(id => get<HTMLButtonElement>(id))
  const status = get('import-status')
  buttons.forEach(button => { button.disabled = true })
  status.textContent = 'Reading PDF…'
  status.hidden = false
  try {
    const { importChordPdf } = await import('./pdf-import')
    const draft = await importChordPdf(file)
    openEditor(undefined, draft)
    status.hidden = true
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Could not import this PDF.'
  } finally {
    buttons.forEach(button => { button.disabled = false })
  }
})

if (relayEndpoint) {
  linkButton.hidden = false
} else if (location.protocol === 'http:' || location.protocol === 'https:') {
  void fetch(linkEndpoint).then(async response => {
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      linkButton.hidden = (await response.json()).available !== true
    }
  }).catch(() => {})
}

let requestLink: AbortController | undefined
function showLinkRecovery(input: string) {
  try {
    get<HTMLAnchorElement>('link-open').href = chartUrl(input).href
    linkRecovery.hidden = false
  } catch { /* Invalid links have no browser action. */ }
}
linkInput.addEventListener('input', () => { linkRecovery.hidden = true })
get('choose-link-file').addEventListener('click', () => linkFile.click())
linkFile.addEventListener('change', async () => {
  const file = linkFile.files?.[0]
  linkFile.value = ''
  if (!file || requestLink) return
  const request = new AbortController()
  requestLink = request
  linkSubmit.disabled = true
  linkStatus.textContent = 'Reading saved chart…'
  try {
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    if (!pdf && file.size > 8 * 1024 * 1024) throw new Error('Choose an HTML file under 8 MB or use a PDF.')
    const draft = pdf ? await (await import('./pdf-import')).importChordPdf(file)
      : (await import('./chart-page')).parseChartPage(await file.text())
    if (request.signal.aborted || !linkDialog.open) return
    linkDialog.close()
    linkInput.value = ''
    openEditor(undefined, draft)
  } catch (error) {
    linkStatus.textContent = error instanceof Error && !(error instanceof SyntaxError)
      ? error.message : 'Could not read the saved chart. Try a PDF.'
  } finally {
    requestLink = undefined
    linkSubmit.disabled = false
  }
})
linkButton.addEventListener('click', () => {
  linkRecovery.hidden = true
  linkStatus.hidden = true
  linkDialog.showModal()
})
get('link-cancel').addEventListener('click', () => linkDialog.close())
linkDialog.addEventListener('close', () => requestLink?.abort())
get<HTMLFormElement>('link-form').addEventListener('submit', async event => {
  event.preventDefault()
  if (requestLink) return
  const request = new AbortController()
  requestLink = request
  linkSubmit.disabled = true
  linkRecovery.hidden = true
  linkStatus.textContent = 'Reading chart…'
  linkStatus.hidden = false
  const url = new URL(linkEndpoint)
  url.searchParams.set('url', linkInput.value.trim())
  try {
    const response = await fetch(url, {
      method: 'POST', credentials: 'omit', headers: { 'X-Fretline-Import': '1' }, signal: request.signal,
    })
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('The link importer is unavailable. Try again or use Import PDF.')
    }
    const draft = await response.json()
    if (!response.ok) throw new Error(draft.error || 'Could not import this link.')
    if (!linkDialog.open) return
    linkDialog.close()
    linkInput.value = ''
    openEditor(undefined, draft)
  } catch (error) {
    if (!request.signal.aborted) {
      if (url.searchParams.get('url') === linkInput.value.trim()) showLinkRecovery(linkInput.value.trim())
      linkStatus.textContent = error instanceof Error && !(error instanceof TypeError)
        ? error.message : 'Could not reach the link importer. Try again or use Import PDF.'
    }
  } finally {
    requestLink = undefined
    linkSubmit.disabled = false
  }
})
get('cancel').addEventListener('click', () => editor.close())
get('play').addEventListener('click', toggle)
get('restart').addEventListener('click', () => {
  pause()
  seek(0)
})
speedInput.addEventListener('input', () => {
  speed = speedInput.valueAsNumber
  get('tempo').textContent = 'Tempo'
  get('speed-value').textContent = formatRate(speed)
  schedule()
})
speedInput.addEventListener('change', () => {
  if (!song) return
  song.manualSpeed = speed
  if (!saveSongbook(songs)) get('storage-error').textContent = 'Speed changed for this session only. Check your device storage.'
})

let taps: number[] = []
function previewTempo() {
  const bpm = bpmInput.valueAsNumber
  const rate = validBpm(bpm) ? bpm / beatsInput.valueAsNumber : defaultSpeed
  get('tempo-preview').textContent = bpmInput.validity.valid && beatsInput.validity.valid
    ? `${formatRate(rate)} · ${Number((60 / rate).toFixed(2))} s/line` : 'Check BPM and beats per line.'
}

function resetTaps() {
  taps = []
  get('tap-tempo').textContent = 'Tap tempo'
  previewTempo()
}

get('tempo').addEventListener('click', () => {
  if (!song) return
  bpmInput.value = String(song.bpm ?? '')
  beatsInput.value = String(song.beatsPerLine ?? 8)
  get('tempo-error').textContent = ''
  resetTaps()
  tempoDialog.showModal()
})
bpmInput.addEventListener('input', resetTaps)
beatsInput.addEventListener('input', previewTempo)
get('tap-tempo').addEventListener('click', () => {
  const now = performance.now()
  const last = taps.at(-1)
  if (last !== undefined && now - last > 3000) taps = []
  if (last !== undefined && now - last < 200) return
  taps.push(now)
  if (taps.length > 8) taps.shift()
  if (taps.length === 1) {
    get('tap-tempo').textContent = 'Tap again on the next beat'
    return
  }
  const bpm = Math.round(60_000 * (taps.length - 1) / (now - taps[0]))
  bpmInput.value = String(bpm)
  get('tap-tempo').textContent = `Tap tempo · ${bpm} BPM`
  previewTempo()
})
get('tempo-cancel').addEventListener('click', () => tempoDialog.close())
get('tempo-form').addEventListener('submit', event => {
  event.preventDefault()
  if (!song) return
  const next = { ...song, bpm: bpmInput.valueAsNumber || undefined, beatsPerLine: beatsInput.valueAsNumber, manualSpeed: undefined }
  const updated = songs.map(entry => entry === song ? next : entry)
  if (!saveSongbook(updated)) {
    get('tempo-error').textContent = 'Tempo not saved. Check device storage and try again.'
    return
  }
  songs = updated
  song = next
  setSongSpeed(song)
  schedule()
  tempoDialog.close()
})

get<HTMLFormElement>('song-form').addEventListener('submit', event => {
  event.preventDefault()
  try {
    const title = titleInput.value.trim()
    const source = sourceInput.value.trim()
    if (!title) throw new Error('Enter a song title.')
    if (!parseChart(source).lineCount) throw new Error('Add a line of lyrics or chords.')
    customShapes(shapesInput.value)
    const previous = songs.find(item => item.id === editId)
    const bpm = chartBpm.valueAsNumber || undefined
    const entry = {
      id: editId ?? Date.now().toString(36) + Math.random().toString(36).slice(2),
      title,
      artist: artistInput.value.trim(),
      source,
      shapes: shapesInput.value.trim(),
      bpm,
      beatsPerLine: previous?.beatsPerLine,
      manualSpeed: bpm === previous?.bpm ? previous?.manualSpeed : undefined,
    }
    const updated = editId ? songs.map(item => item.id === editId ? entry : item) : [...songs, entry]
    if (!saveSongbook(updated)) throw new Error('Song not saved. Check your device storage and try again, or copy your chart before closing.')
    songs = updated
    selectSong(entry)
    editor.close()
  } catch (error) {
    get('editor-error').textContent = error instanceof Error ? error.message : String(error)
  }
})

renderSongbook()
void connectGlasses({
  toggle,
  move: direction => seek(position + direction),
  pause,
  frame: () => hudFrame(
    song?.title ?? 'Fretline', pages[position], pages[position + 1],
    finished ? 'Finished' : playing ? 'Playing' : 'Tap to play',
    chord => fingering(chord, shapes),
  ),
  status(label, connected) {
    get('glasses-status').textContent = label
    get('glasses-status').classList.toggle('connected', connected)
    get('gesture-hint').textContent = connected
      ? 'Tap to play or pause · Swipe to move'
      : 'Select a lyric line to jump to it'
  },
}).then(update => {
  refreshGlasses = update
  void update()
}).catch(error => {
  console.warn('[fretline] Browser mode', error)
})
