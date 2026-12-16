import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
import { insertChordCues } from './songs'

GlobalWorkerOptions.workerSrc = workerUrl

interface Line {
  text: string
  positions: number[]
  page: number
  y: number
  size: number
}

interface ChordCue {
  name: string
  x: number
}

const note = '[A-G](?:[#b♯♭])?'
const extension = '(?:maj|min|Maj|M|m|dim|aug|sus|add|no|alt|[#b♯♭+°øΔ−-]|[0-9]|[(),])*'
const chordName = new RegExp(`^(?:${note}${extension}(?:/(?:${note}|[0-9]+))?|N\\.?C\\.?)$`)
const sectionName = /^(?:intro|verse|pre[- ]?chorus|chorus|post[- ]?chorus|refrain|bridge|interlude|instrumental|solo|break(?:down)?|hook|outro|ending|coda|tag)(?:\s*\d+)?(?:\s+x\d+)?\s*[:.]?$/i
const titlePattern = /^(.+?)\s+(?:chords|tabs?)(?:\s*\(?(?:ver\.?|version)\s*\d+\)?)?\s+by\s+(.+)$/i
const siteSuffix = /\s*[@|–—-]\s*Ultimate[ -]Guitar(?:\.Com)?\s*$/i

function horizontalLines(items: TextItem[], page: number): Line[] {
  const sorted = items.filter(item => item.str && Math.abs(item.transform[1]) < 0.1)
    .sort((a, b) => b.transform[5] - a.transform[5])
  const groups: { y: number; size: number; items: TextItem[] }[] = []
  for (const item of sorted) {
    const y = item.transform[5]
    const size = item.height || Math.abs(item.transform[3])
    const group = groups.at(-1)
    if (group && Math.abs(y - group.y) <= Math.max(1, Math.min(group.size, size) * 0.24)) {
      group.items.push(item)
    } else {
      groups.push({ y, size, items: [item] })
    }
  }

  return groups.flatMap(({ y, size, items }) => {
    let text = ''
    let right = -Infinity
    const positions: number[] = []
    const seen = new Set<string>()
    for (const item of items.sort((a, b) => a.transform[4] - b.transform[4])) {
      const x = item.transform[4]
      const identity = `${Math.round(x * 2)}:${item.str.trim()}`
      if (seen.has(identity)) continue
      seen.add(identity)
      if (text && !/\s$/.test(text) && !/^\s/.test(item.str) && x - right > size * 0.15) {
        text += ' '
        positions.push(right)
      }
      const step = item.width / item.str.length
      for (let index = 0; index < item.str.length; index++) {
        positions.push(x + index * step)
      }
      text += item.str
      right = Math.max(right, x + item.width)
    }
    const start = text.length - text.trimStart().length
    const end = text.trimEnd().length
    return end > start ? [{ text: text.slice(start, end), positions: positions.slice(start, end), page, y, size }] : []
  })
}

function chordRow(line: Line): ChordCue[] {
  if (/\[[^\]]+\]/.test(line.text)) return []
  const chords: ChordCue[] = []
  for (const token of line.text.matchAll(/[^\s|:]+/g)) {
    let name = token[0].replace(/[,;]$/, '')
    if (/^\(.*\)$/.test(name)) name = name.slice(1, -1)
    if (/^(?:%|[-–—.]+|x\d+|\d+x)$/i.test(name)) continue
    if (!chordName.test(name)) return []
    chords.push({ name, x: line.positions[token.index] })
  }
  return chords
}

function alignChords(cues: ChordCue[], lyric: Line) {
  const positions = lyric.positions
  const last = positions.length - 1
  const spacing = last > 0 ? (positions[last] - positions[0]) / last : lyric.size * 0.6
  let index = 0
  const offsets = cues.map(({ name, x }) => {
    while (index < last && x >= (positions[index] + positions[index + 1]) / 2) index++
    const offset = x > positions[last] + spacing * 0.75 ? lyric.text.length : index
    return { name, offset }
  })
  return insertChordCues(lyric.text, offsets)
}

function section(line: string) {
  const bracketed = /^\[([^\]]+)\]$/.exec(line)
  if (bracketed && !chordName.test(bracketed[1])) return bracketed[1]
  return sectionName.test(line) ? line.replace(/[:.]$/, '').trim() : undefined
}

function titleAndArtist(heading: string) {
  const clean = heading.replace(siteSuffix, '').trim()
  const match = titlePattern.exec(clean)
  return match ? { title: match[1].trim(), artist: match[2].trim() } : undefined
}

function chartRows(chart: Line[]) {
  return chart.filter(line => {
    const text = line.text
    // A standalone title or artist can also be a lyric. Only strip explicit credits.
    return !titleAndArtist(text) && !/^(?:https?:\/\/\S+|\d+\s*\/\s*\d+|page \d+(?: of \d+)?|Ultimate[ -]Guitar(?:\.com)?)$/i.test(text)
  })
}

function ultimateGuitarChart(items: TextItem[], styles: TextContent['styles'], page: number) {
  const monospace = items.filter(item => styles[item.fontName]?.fontFamily === 'monospace')
  const byFont = new Map<string, TextItem[]>()
  for (const item of monospace) {
    const group = byFont.get(item.fontName)
    if (group) group.push(item)
    else byFont.set(item.fontName, [item])
  }
  const main = [...byFont.values()].sort((a, b) => b.length - a.length)[0] ?? []
  if (byFont.size <= 1) return horizontalLines(main, page)

  const primary = horizontalLines(main, page)
  if (!primary.some(line => chordRow(line).length) || !primary.some(line => !chordRow(line).length)) {
    return horizontalLines(monospace, page)
  }
  // The print layout can put chord labels in a second font and show nearby
  // controls in that same font. Keep those labels inside the lyric column.
  const left = main.reduce((min, item) => Math.min(min, item.transform[4]), Infinity)
  const right = main.reduce((max, item) => Math.max(max, item.transform[4] + item.width), -Infinity)
  const margin = primary[0].size * 2
  const chart = monospace.filter(item => item.transform[4] >= left - margin && item.transform[4] <= right + margin)
  return horizontalLines(chart, page)
}

export async function importChordPdf(file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a PDF under 20 MB.')
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false })
  try {
    const document = await task.promise
    if (document.numPages > 50) throw new Error('Choose a chord sheet with 50 pages or fewer.')
    const metadata = await document.getMetadata().catch(() => undefined)
    const info = metadata?.info
    const pdfTitle = typeof info === 'object' && info !== null && 'Title' in info
      && typeof info.Title === 'string' ? info.Title : ''
    const ultimateGuitar = siteSuffix.test(pdfTitle)
    const all: Line[] = []
    const mono: Line[] = []
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number)
      // Use an explicit reader for WebKit versions without async stream iteration.
      const reader = page.streamTextContent().getReader()
      const items: TextItem[] = []
      const styles: TextContent['styles'] = {}
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          const chunk: TextContent = value
          Object.assign(styles, chunk.styles)
          items.push(...chunk.items.filter((item): item is TextItem => 'str' in item))
        }
      } finally {
        reader.releaseLock()
        page.cleanup()
      }
      all.push(...horizontalLines(items, number))
      if (ultimateGuitar) mono.push(...ultimateGuitarChart(items, styles, number))
    }
    if (!all.length) throw new Error('This PDF has no selectable text. Export the Chords page as a text PDF.')
    const credits = titleAndArtist(pdfTitle) ?? all.slice(0, 12).map(line => titleAndArtist(line.text)).find(Boolean)
    const title = (credits?.title || file.name.replace(/\.pdf$/i, '').replaceAll('_', ' ')).slice(0, 80)
    const artist = (credits?.artist ?? '').slice(0, 80)
    const hasMonospacedChart = mono.some(line => chordRow(line).length)
      && mono.some(line => !chordRow(line).length && !section(line.text))
    const lines = chartRows(hasMonospacedChart ? mono : all)
    const output: string[] = []
    let chordCount = 0
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]
      const heading = section(line.text)
      const cues = chordRow(line)
      if (heading) {
        if (output.length) output.push('')
        output.push(`{${heading}}`)
      } else if (cues.length) {
        chordCount += cues.length
        const next = lines[index + 1]
        const paired = next && line.page === next.page && line.y - next.y <= Math.max(line.size, next.size) * 1.9
          && !section(next.text) && !chordRow(next).length
        if (paired) {
          output.push(alignChords(cues, next))
          index++
        } else {
          output.push(cues.map(cue => `[${cue.name}]`).join(' '))
        }
      } else {
        if ([...line.text.matchAll(/\[([^\]]+)\]/g)].some(match => chordName.test(match[1]))) chordCount++
        output.push(line.text)
      }
    }
    if (!chordCount) throw new Error('No chord rows were found. Export a Chords chart with selectable text.')
    const source = output.join('\n').trim()
    if (source.length > 40_000) throw new Error('This chart is too long. Try importing fewer pages at once.')
    return { title, artist, source }
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('Choose an unlocked copy of this PDF.')
    if (error instanceof Error && error.name === 'InvalidPDFException') throw new Error('This file could not be read as a PDF.')
    throw error
  } finally {
    await task.destroy()
  }
}
