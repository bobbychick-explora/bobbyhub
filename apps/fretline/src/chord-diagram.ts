import type { fingering } from './songs'

export type Chord = ReturnType<typeof fingering>

export const diagramWidth = 72
export const diagramHeight = 106

const stringX = (string: number) => 13 + string * 9
const gridTop = 36
const gridHeight = 64

export function drawChord(
  context: CanvasRenderingContext2D,
  { name, frets, fingers }: Chord,
  ink: string,
  paper: string,
) {
  context.fillStyle = ink
  context.strokeStyle = ink
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 13px system-ui'
  context.fillText(name, diagramWidth / 2, 11, diagramWidth - 6)

  if (!frets) {
    context.font = '10px system-ui'
    context.fillText('No diagram', diagramWidth / 2, 48)
    return
  }

  const notes = frets.flatMap((label, string) => Number(label) > 0
    ? [{ string, fret: Number(label), finger: fingers?.[string] ?? '-' }]
    : [])
  const occupied = [...new Set(notes.map(note => note.fret))].sort((a, b) => a - b)
  const last = occupied.at(-1) ?? 0
  const first = last > 5 ? Math.min(occupied[0], 20) : 1
  // For unusually wide custom shapes, label each occupied fret so every note fits.
  const condensed = last - first >= 5
  const rows = condensed ? occupied : Array.from({ length: 5 }, (_, index) => first + index)
  const rowHeight = gridHeight / rows.length
  const fretY = (fret: number) => gridTop + (rows.indexOf(fret) + 0.5) * rowHeight

  context.lineWidth = 1
  context.beginPath()
  for (let string = 0; string < frets.length; string++) {
    const x = stringX(string) + 0.5
    context.moveTo(x, gridTop)
    context.lineTo(x, gridTop + gridHeight)
  }
  for (let row = 0; row <= rows.length; row++) {
    const y = Math.floor(gridTop + row * rowHeight) + 0.5
    context.moveTo(stringX(0), y)
    context.lineTo(stringX(5) + 1, y)
  }
  context.stroke()
  if (first === 1 && !condensed) {
    context.fillRect(stringX(0), gridTop - 2, stringX(5) - stringX(0) + 1, 3)
  } else {
    context.font = 'bold 8px system-ui'
    for (const fret of condensed ? rows : [first]) context.fillText(String(fret), 66, fretY(fret))
  }

  for (const [string, fret] of frets.entries()) {
    const x = stringX(string) + 0.5
    context.beginPath()
    if (fret === '0') context.arc(x, 27, 2.7, 0, 2 * Math.PI)
    if (fret === 'x') {
      context.moveTo(x - 2.4, 24.6)
      context.lineTo(x + 2.4, 29.4)
      context.moveTo(x + 2.4, 24.6)
      context.lineTo(x - 2.4, 29.4)
    }
    context.stroke()
  }

  context.font = 'bold 8px system-ui'
  for (const { string, fret, finger } of notes) {
    const x = stringX(string) + 0.5
    const y = fretY(fret)
    context.fillStyle = ink
    context.beginPath()
    context.arc(x, y, 4.6, 0, 2 * Math.PI)
    context.fill()
    if (finger !== '-') {
      context.fillStyle = paper
      context.fillText(finger, x, y + 0.3)
    }
  }
}

export function chordImage(chord: Chord) {
  const canvas = document.createElement('canvas')
  canvas.width = diagramWidth * 3
  canvas.height = diagramHeight * 3
  canvas.className = 'chord-diagram'
  canvas.setAttribute('role', 'img')
  const positions = chord.frets?.map((fret, string) => {
    const label = ['low E', 'A', 'D', 'G', 'B', 'high E'][string]
    const finger = chord.fingers?.[string]
    const note = fret === 'x' ? 'muted' : fret === '0' ? 'open' : `fret ${fret}`
    return `${label} ${note}${finger && finger !== '-' ? `, finger ${finger}` : ''}`
  })
  canvas.setAttribute('aria-label', `${chord.name} chord. ${positions?.join('. ') ?? 'No diagram available.'}`)

  const context = canvas.getContext('2d')!
  context.scale(3, 3)
  drawChord(context, chord, '#222720', '#f1f3e8')
  return canvas
}
