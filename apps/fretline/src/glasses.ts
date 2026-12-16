import {
  CreateStartUpPageContainer,
  ImageContainerProperty,
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
  OsEventTypeList as Event,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { diagramHeight, diagramWidth, drawChord, type Chord } from './chord-diagram'
import type { ChartRow } from './songs'

interface HudRow {
  chords: string[]
  lyric: string
}

export interface Page {
  line: number
  rows: HudRow[]
}

const lyricWidth = 406
const chordLimit = 4
const font = document.createElement('canvas').getContext('2d')!
font.font = '24px system-ui'

function wrap(text: string) {
  const lines: string[] = []
  let current = ''
  for (const word of text.trim().split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word
    if (font.measureText(candidate).width <= lyricWidth) {
      current = candidate
      continue
    }
    if (current) lines.push(current)
    current = ''
    for (const character of word) {
      if (font.measureText(current + character).width > lyricWidth) {
        lines.push(current)
        current = ''
      }
      current += character
    }
  }
  lines.push(current)
  return lines
}

export function makePages(chart: ChartRow[]) {
  const pages: Page[] = []
  for (const row of chart) {
    if (row.kind !== 'line') continue
    const rows = row.phrases.flatMap(phrase => {
      const lyricLines = wrap(phrase.lyric)
      const chordGroups = phrase.chords.reduce<string[][]>((groups, chord) => {
        const latest = groups.at(-1)
        if (latest && new Set([...latest, chord]).size <= chordLimit
          && font.measureText([...latest, chord].join(' ')).width <= 105) latest.push(chord)
        else groups.push([chord])
        return groups
      }, [])
      const chordOnly = chordGroups.slice(0, -1).map(chords => ({ chords, lyric: '' }))
      return [...chordOnly, ...lyricLines.map((lyric, index) => ({
        chords: index === 0 ? chordGroups.at(-1) ?? [] : [],
        lyric,
      }))]
    })
    for (const next of rows) {
      const page = pages.at(-1)
      if (page?.line === row.index && page.rows.length === 1
        && new Set([...page.rows[0].chords, ...next.chords]).size <= chordLimit) {
        page.rows.push(next)
      } else {
        pages.push({ line: row.index, rows: [next] })
      }
    }
  }
  return pages
}

const slots = [
  { x: 16, y: 10, width: 544, height: 32, brightness: 3 },
  { x: 16, y: 61, width: 110, height: 31, brightness: 3 },
  { x: 136, y: 61, width: 424, height: 31, brightness: 4 },
  { x: 16, y: 105, width: 110, height: 31, brightness: 3 },
  { x: 136, y: 105, width: 424, height: 31, brightness: 4 },
  { x: 16, y: 146, width: 110, height: 31, brightness: 2 },
  { x: 136, y: 146, width: 424, height: 31, brightness: 2 },
]

const chordStrip = {
  containerID: slots.length + 1, containerName: 'chordstrip',
  xPosition: 16, yPosition: 180,
  width: diagramWidth * chordLimit, height: diagramHeight,
}

function fit(text: string, width: number) {
  if (font.measureText(text).width <= width) return text
  const characters = [...text]
  while (font.measureText(characters.join('') + '…').width > width) characters.pop()
  return characters.join('') + '…'
}

export function hudFrame(
  title: string,
  page: Page | undefined,
  next: Page | undefined,
  status: string,
  findShape: (chord: string) => Chord,
) {
  if (!page) {
    return { text: ['Fretline · Choose a song on your phone', '', '', '', '', '', ''], chords: [] }
  }
  const rows = [page.rows[0], page.rows[1], next?.rows[0]]
  const chords = [...new Set(page.rows.flatMap(row => row.chords))]
  return {
    text: [
      `${fit(title, 359)}  ·  ${status}`,
      ...rows.flatMap(row => [
        fit(row?.chords.join(' ') ?? '', 105),
        row?.lyric ?? '',
      ]),
    ],
    chords: chords.map(findShape),
  }
}

async function stripPng(chords: Chord[]) {
  const canvas = document.createElement('canvas')
  canvas.width = chordStrip.width
  canvas.height = chordStrip.height
  const context = canvas.getContext('2d')!
  chords.forEach((chord, index) => {
    context.setTransform(1, 0, 0, 1, index * diagramWidth, 0)
    drawChord(context, chord, '#fff', '#000')
  })
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(png => png ? resolve(png) : reject(new Error('Could not encode chord diagrams')), 'image/png')
  })
  return blob.arrayBuffer()
}

interface Controls {
  frame: () => ReturnType<typeof hudFrame>
  toggle: () => void
  move: (direction: number) => void
  pause: () => void
  status: (label: string, connected: boolean) => void
}

const identity = (index: number) => ({ containerID: index + 1, containerName: `fretline${index}` })

export async function connectGlasses(controls: Controls) {
  let host: EvenAppBridge | undefined = await waitForEvenAppBridge()
  const sent = controls.frame().text
  let sentChords = JSON.stringify([])
  const result = await host.createStartUpPageContainer(new CreateStartUpPageContainer({
    containerTotalNum: slots.length + 1,
    textObject: slots.map(({ x, y, width, height, brightness }, index) => new TextContainerProperty({
      ...identity(index),
      xPosition: x, yPosition: y, width, height,
      paddingLength: 0, borderWidth: 0, textColor: brightness,
      isEventCapture: index === 0 ? 1 : 0,
      content: sent[index] || ' ',
    })),
    imageObject: [new ImageContainerProperty(chordStrip)],
  }))
  if (result !== 0) throw new Error(`Could not create the G2 chart (SDK result ${result})`)

  let syncing = false
  let foreground = true
  function report(error: unknown) {
    controls.status('Glasses update failed', false)
    console.error('[fretline]', error)
  }

  async function update() {
    if (!host || syncing || !foreground) return
    syncing = true
    try {
      while (host && foreground) {
        const wanted = controls.frame()
        const index = wanted.text.findIndex((text, slot) => text !== sent[slot])
        if (index >= 0) {
          const content = wanted.text[index]
          const updated = await host.textContainerUpgrade(new TextContainerUpgrade({
            ...identity(index), content: content || ' ',
          }))
          if (!updated) throw new Error(`Glasses rejected chart container ${index + 1}`)
          sent[index] = content
          continue
        }

        const chordKey = JSON.stringify(wanted.chords)
        if (chordKey === sentChords) break
        const imageData = await stripPng(wanted.chords)
        if (!host || !foreground) break
        const updated = await host.updateImageRawData(new ImageRawDataUpdate({
          containerID: chordStrip.containerID, containerName: chordStrip.containerName, imageData,
        }))
        if (!ImageRawDataUpdateResult.isSuccess(updated)) throw new Error(`Glasses rejected chord diagrams (${updated})`)
        sentChords = chordKey
      }
      if (host && foreground) controls.status('G2 connected', true)
    } catch (error) {
      report(error)
    } finally {
      syncing = false
    }
  }

  const unsubscribe = host.onEvenHubEvent(({ sysEvent, textEvent }) => {
    const event = sysEvent ?? textEvent
    if (!event || !host) return
    switch (event.eventType ?? Event.CLICK_EVENT) {
      case Event.CLICK_EVENT:
        if (sysEvent) controls.toggle()
        break
      case Event.SCROLL_TOP_EVENT:
        controls.move(-1)
        break
      case Event.SCROLL_BOTTOM_EVENT:
        controls.move(1)
        break
      case Event.DOUBLE_CLICK_EVENT:
        void host.shutDownPageContainer(1).catch(report)
        break
      case Event.FOREGROUND_EXIT_EVENT:
        foreground = false
        controls.pause()
        break
      case Event.FOREGROUND_ENTER_EVENT:
        foreground = true
        void update()
        break
      case Event.ABNORMAL_EXIT_EVENT:
      case Event.SYSTEM_EXIT_EVENT:
        unsubscribe()
        host = undefined
        controls.pause()
        controls.status('Browser mode', false)
        break
    }
  })

  controls.status('G2 connected', true)
  console.info('[fretline] glasses ready')
  return update
}
