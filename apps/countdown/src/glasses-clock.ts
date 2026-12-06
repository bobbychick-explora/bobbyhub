import {
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'

export const glassesClockArea = {
  containerID: 6,
  containerName: 'clock-face',
  xPosition: 0,
  yPosition: 0,
  width: 288,
  height: 144,
  zOrderIndex: 1,
}

interface ClockFrame {
  clock: string
  progress: number
  running: boolean
}

const digitSegments = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']
const horizontal = (y: number) => `M5 ${y}h14l3 3-3 3H5L2 ${y + 3}Z`
const vertical = (x: number, y: number) => `M${x} ${y + 3}l3-3 3 3v10l-3 3-3-3Z`
const segmentPaths = {
  a: new Path2D(horizontal(0)),
  b: new Path2D(vertical(17, 5)),
  c: new Path2D(vertical(17, 24)),
  d: new Path2D(horizontal(38)),
  e: new Path2D(vertical(1, 24)),
  f: new Path2D(vertical(1, 5)),
  g: new Path2D(horizontal(19)),
}
const colon = new Path2D('M7 11l4 4-4 4-4-4ZM7 26l4 4-4 4-4-4Z')

function paintDigits(context: CanvasRenderingContext2D, clock: string, x: number, y: number) {
  context.save()
  context.translate(x, y)
  context.fillStyle = '#fff'
  for (const character of clock) {
    if (character === ':') {
      context.fill(colon)
      context.translate(15, 0)
    } else {
      for (const segment of digitSegments[Number(character)]) {
        context.fill(segmentPaths[segment as keyof typeof segmentPaths])
      }
      context.translate(25, 0)
    }
  }
  context.restore()
}

export function createGlassesClock(host: EvenAppBridge, onFrameSent: (running: boolean) => void, onFailure: (error: unknown) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = glassesClockArea.width
  canvas.height = glassesClockArea.height
  const context = canvas.getContext('2d')

  let frame: ClockFrame | undefined
  let sent = ''
  let sending = false
  let failed = false

  async function flush() {
    if (sending || failed) return
    sending = true
    try {
      if (!context) throw new Error('The countdown canvas is unavailable')

      while (frame) {
        const { clock, progress, running } = frame
        const [x, y] = running ? [20, 19] : [154, 88]
        const pixels = Math.round(113 * progress)
        const key = `${clock}:${pixels}:${running}`
        if (key === sent) break

        context.clearRect(0, 0, canvas.width, canvas.height)
        paintDigits(context, clock, x, y)
        context.fillStyle = '#505050'
        context.fillRect(x, y + 48, 113, 2)
        context.fillStyle = '#aaa'
        context.fillRect(x, y + 48, pixels, 2)

        const png = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the countdown digits')), 'image/png')
        })
        const result = await host.updateImageRawData(new ImageRawDataUpdate({
          containerID: glassesClockArea.containerID,
          containerName: glassesClockArea.containerName,
          imageData: await png.arrayBuffer(),
        }))
        if (!ImageRawDataUpdateResult.isSuccess(result)) throw new Error(`Countdown image update returned ${result}`)

        sent = key
        onFrameSent(running)
      }
    } catch (error) {
      failed = true
      onFailure(error)
    } finally {
      sending = false
    }
  }

  return (next: ClockFrame) => {
    frame = next
    void flush()
  }
}
