import { ImportError } from './chart-url.ts'
import { parse, type DefaultTreeAdapterMap } from 'parse5'
import { insertChordCues, validBpm, type Song } from './songs.ts'

const chordTag = /\[ch\]([^\]\s]+)\[\/ch\]/gi
const ugSection = /^\[([^\[\]]+)\]$/
const staffLine = /^[A-Ga-g]?[#♯b♭]?\s*\|[-\d]/

function chartData(html: string) {
  const nodes: DefaultTreeAdapterMap['node'][] = [parse(html)]
  while (nodes.length) {
    const node = nodes.pop()!
    if ('attrs' in node && node.attrs.some(attr => attr.name === 'class' && attr.value.split(/\s+/).includes('js-store'))) {
      const data = node.attrs.find(attr => attr.name === 'data-content')?.value
      if (data) return JSON.parse(data)?.store?.page?.data
    }
    if ('childNodes' in node) nodes.push(...node.childNodes)
  }
}

function chartSource(content: string) {
  const lines = content.replace(/\[\/?tab\]/gi, '').split(/\r?\n/)
  const output: string[] = []
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const heading = ugSection.exec(line.trim())
    const matches = [...line.matchAll(chordTag)]
    if (heading) {
      output.push(`{${heading[1]}}`)
      continue
    }
    if (!matches.length) {
      output.push(line.trim())
      continue
    }

    const rest = line.replace(chordTag, '').trim()
    const next = lines[index + 1]
    const chordOnly = /^(?:[\s|:,/%().–—-]|x\d+|\d+x)*$/i.test(rest)
    const hasLyric = next?.trim() && !ugSection.test(next.trim()) && !staffLine.test(next.trim())
      && ![...next.matchAll(chordTag)].length
    if (chordOnly && hasLyric) {
      let markupWidth = 0
      const cues = matches.map(match => {
        const cue = { name: match[1], offset: match.index - markupWidth }
        markupWidth += match[0].length - match[1].length
        return cue
      })
      const repeats = rest.match(/x\d+|\d+x/gi) ?? []
      output.push([insertChordCues(next, cues).trim(), ...repeats].join(' '))
      index++
    } else {
      output.push(line.replace(chordTag, '[$1]').trim())
    }
  }
  return output.join('\n').trim()
}

function chartTempo(patterns: unknown) {
  if (!Array.isArray(patterns)) return
  const counts = new Map<number, number>()
  for (const pattern of patterns) {
    const bpm = Number(pattern?.bpm)
    if (validBpm(bpm)) counts.set(bpm, (counts.get(bpm) ?? 0) + 1)
  }
  // Prefer the most common tempo, keeping chart order for ties.
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

export function parseChartPage(html: string): Pick<Song, 'title' | 'artist' | 'source' | 'bpm'> {
  if (/<pre\b[^>]*data-chord-content/i.test(html)) return parseCifraPage(html)
  const page = chartData(html)
  const title = page?.tab?.song_name
  const artist = page?.tab?.artist_name
  const content = page?.tab_view?.wiki_tab?.content
  if (page?.tab?.type !== 'Chords' || typeof title !== 'string' || typeof content !== 'string'
    || ![...content.matchAll(chordTag)].length) {
    throw new ImportError('That link does not contain a public Chords chart. Try a Chords link or Import PDF.')
  }
  const source = chartSource(content)
  if (source.length > 40_000) throw new ImportError('This chart is too long to import.')
  return {
    title: title.slice(0, 80), artist: typeof artist === 'string' ? artist.slice(0, 80) : '', source,
    bpm: chartTempo(page.tab_view.strummings),
  }
}

function parseCifraPage(html: string) {
  // Only parse the chart and title. Full pages include large hydration scripts.
  const block = /<pre\b[^>]*data-chord-content[^>]*>[\s\S]*?<\/pre>/i.exec(html)?.[0]
  const heading = /<title\b[^>]*>[\s\S]*?<\/title>/i.exec(html)?.[0]
  if (!block || !heading) throw new ImportError('Choose a Cifra Club guitar chord chart.')

  function text(node: DefaultTreeAdapterMap['node']): string {
    if ('value' in node) return node.value.replace(/[\u200b\ufeff]/g, '').replaceAll('\u00a0', ' ')
    if (!('childNodes' in node)) return ''
    if ('tagName' in node) {
      if (node.tagName === 'br') return '\n'
      if (['script', 'style', 'noscript'].includes(node.tagName)) return ''
      const chord = node.attrs.find(attr => attr.name === 'data-chord-name')?.value
      if (chord && /^[^\s[\]]{1,32}$/.test(chord)) return `[ch]${chord}[/ch]`
    }
    const content = node.childNodes.map(text).join('')
    if ('tagName' in node && node.tagName === 'span'
      && node.attrs.some(attr => attr.name === 'class' && attr.value.split(/\s+/).includes('tab'))) {
      // Keep chord cues over instrumental passages, without timing each string as a lyric.
      return content.split('\n').filter(line => line.includes('[ch]')).join('\n') + '\n\n'
    }
    return content
  }

  const credits = /^(.+) - (.+) - Cifra Club$/i.exec(text(parse(heading)).trim())
  const content = text(parse(block.replace(/<\/div>\s+(?=<div\b)/gi, '</div>')))
  if (!credits || !content.includes('[ch]')) throw new ImportError('No Cifra Club chords found. Try another arrangement or Import PDF.')
  // The rhythm metadata can be JSON or an escaped string inside a script.
  const bpm = Number(/\\?"bpm\\?"\s*:\s*(\d+(?:\.\d+)?)/i.exec(html)?.[1])
  const source = chartSource(content.replace(/^\[([^\]\n]+)\][ \t]+(?=\[ch\])/gm, '[$1]\n'))
  if (source.length > 40_000) throw new ImportError('This chart is too long to import.')
  return {
    title: credits[1].trim().slice(0, 80),
    artist: credits[2].trim().slice(0, 80),
    bpm: validBpm(bpm) ? bpm : undefined,
    source,
  }
}
