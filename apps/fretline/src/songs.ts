export interface Song {
  id: string
  title: string
  artist: string
  source: string
  shapes: string
  bpm?: number
  beatsPerLine?: number
  manualSpeed?: number
}

export function validBpm(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 20 && value <= 300
}

export interface Phrase {
  chords: string[]
  lyric: string
}

export type ChartRow =
  | { kind: 'section'; title: string }
  | { kind: 'space' }
  | { kind: 'line'; phrases: Phrase[]; index: number }

export function insertChordCues(lyric: string, cues: { offset: number; name: string }[]) {
  const insertions = new Map<number, string>()
  for (const { offset, name } of cues) {
    const index = Math.min(offset, lyric.length)
    insertions.set(index, (insertions.get(index) ?? '') + `[${name}]`)
  }
  return lyric.split('').map((character, offset) => (insertions.get(offset) ?? '') + character).join('')
    + (insertions.get(lyric.length) ?? '')
}

export const example: Song = {
  id: 'morning-light',
  title: 'Morning Light',
  artist: 'Practice song',
  shapes: '',
  source: `{Verse 1}
[G]Morning light on the [D]windowsill
[Em]Coffee warm and the [C]world is still
[G]Take the road where the [D]river bends
[Em]See where the yellow [C]line ends

{Chorus}
[C]Roll down the window, [G]let it in
[D]Every mile is a [Em]place to begin
[C]If the wind takes the [G]words away
[D]I’ll hum the tune for the [G]rest of the day

{Verse 2}
[G]Fence posts fade in the [D]rearview glass
[Em]Clouds move slow while the [C]fields roll past
[G]Somewhere out where the [D]highway climbs
[Em]I find a little more [C]room in my mind

{Chorus}
[C]Roll down the window, [G]let it in
[D]Every mile is a [Em]place to begin
[C]If the wind takes the [G]words away
[D]I’ll hum the tune for the [G]rest of the day`,
}

const standardShapes = new Map(Object.entries({
  A: 'x 0 2 2 2 0', A7: 'x 0 2 0 2 0', Am: 'x 0 2 2 1 0',
  Am7: 'x 0 2 0 1 0', Asus2: 'x 0 2 2 0 0', Asus4: 'x 0 2 2 3 0',
  B: 'x 2 4 4 4 2', B7: 'x 2 1 2 0 2', Bm: 'x 2 4 4 3 2',
  Bb: 'x 1 3 3 3 1', Bbm: 'x 1 3 3 2 1',
  C: 'x 3 2 0 1 0', C7: 'x 3 2 3 1 0', Cmaj7: 'x 3 2 0 0 0',
  Cm: 'x 3 5 5 4 3', Cadd9: 'x 3 2 0 3 3', 'C/G': '3 3 2 0 1 0',
  D: 'x x 0 2 3 2', D7: 'x x 0 2 1 2', Dm: 'x x 0 2 3 1',
  Dm7: 'x x 0 2 1 1', Dsus2: 'x x 0 2 3 0', Dsus4: 'x x 0 2 3 3',
  'D/F#': '2 x 0 2 3 2', E: '0 2 2 1 0 0', E7: '0 2 0 1 0 0',
  Em: '0 2 2 0 0 0', Em7: '0 2 2 0 3 0', Eb: 'x 6 8 8 8 6',
  F: '1 3 3 2 1 1', Fm: '1 3 3 1 1 1', Fmaj7: 'x x 3 2 1 0',
  'F#': '2 4 4 3 2 2', 'F#m': '2 4 4 2 2 2',
  G: '3 2 0 0 0 3', G7: '3 2 0 0 0 1', Gm: '3 5 5 3 3 3', 'G/B': 'x 2 0 0 3 3',
  Ab: '4 6 6 5 4 4', 'Abm': '4 6 6 4 4 4', Db: 'x 4 6 6 6 4',
}))

// One finger per string, from low E to high e. A dash means no finger is used.
const standardFingers = new Map(Object.entries({
  A: '--123-', A7: '--1-2-', Am: '--231-', Am7: '--2-1-',
  Asus2: '--12--', Asus4: '--124-',
  B: '-13331', B7: '-213-4', Bm: '-13421', Bb: '-13331', Bbm: '-13421',
  C: '-32-1-', C7: '-3241-', Cmaj7: '-32---', Cm: '-13421',
  Cadd9: '-21-34', 'C/G': '432-1-',
  D: '---132', D7: '---213', Dm: '---231', Dm7: '---211',
  Dsus2: '---13-', Dsus4: '---134', 'D/F#': '2--143',
  E: '-231--', E7: '-2-1--', Em: '-23---', Em7: '-23-4-', Eb: '-13331',
  F: '134211', Fm: '134111', Fmaj7: '--321-', 'F#': '134211', 'F#m': '134111',
  G: '21---3', G7: '32---1', Gm: '134111', 'G/B': '-1--34',
  Ab: '134211', Abm: '134111', Db: '-13331',
}))

const flatNames: Record<string, string> = {
  'A#': 'Bb', 'C#': 'Db', 'D#': 'Eb', 'G#': 'Ab', Gb: 'F#',
}
const normalize = (name: string) => name.replaceAll('♯', '#').replaceAll('♭', 'b')

export function customShapes(source: string) {
  const shapes = new Map<string, string>()
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    if (!line.trim()) continue
    const match = /^\s*([^=\s]+)\s*=\s*([x\d]+(?:\s+[x\d]+){5})\s*$/i.exec(line)
    const frets = match?.[2].toLowerCase().split(/\s+/)
    if (!match || !frets || !frets.every(fret => /^(x|[0-9]|1[0-9]|2[0-4])$/.test(fret))) {
      throw new Error(`Check custom tab on line ${index + 1}. Enter six frets from 0–24 or x.`)
    }
    shapes.set(normalize(match[1]), frets.join(' '))
  }
  return shapes
}

export function fingering(name: string, shapes: Map<string, string>) {
  const chord = normalize(name)
  const equivalent = chord.replace(/^[A-G][#b]/, root => flatNames[root] ?? root)
  const key = standardShapes.has(chord) ? chord : equivalent
  const custom = shapes.get(chord)
  const frets = custom ?? standardShapes.get(key)
  const fingers = custom ? undefined : standardFingers.get(key)
  return { name, frets: frets?.split(' '), fingers }
}

export function parseChart(source: string) {
  let lineIndex = 0
  const chords = new Set<string>()
  const rows = source.trim().split(/\r?\n/).map((raw): ChartRow => {
    const line = raw.trim()
    if (!line) return { kind: 'space' }
    const section = /^\{(.+)\}$/.exec(line)
    if (section) return { kind: 'section', title: section[1].trim() }

    const phrases: Phrase[] = []
    let pending: string[] = []
    let cursor = 0
    for (const match of line.matchAll(/\[([^\[\]\s]+)\]/g)) {
      const lyric = line.slice(cursor, match.index)
      if (lyric.trim()) {
        phrases.push({ chords: pending, lyric })
        pending = []
      }
      pending.push(match[1])
      chords.add(match[1])
      cursor = match.index + match[0].length
    }
    const lyric = line.slice(cursor)
    if (lyric || pending.length) phrases.push({ chords: pending, lyric })
    return { kind: 'line', phrases, index: lineIndex++ }
  })
  return { rows, chords: [...chords], lineCount: lineIndex }
}
