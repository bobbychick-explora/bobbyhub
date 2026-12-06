import {
  CreateStartUpPageContainer,
  ImageContainerProperty,
  OsEventTypeList,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { createGlassesClock, glassesClockArea } from './glasses-clock'
import {
  defaultDuration,
  formatCountdown,
  maximumSeconds,
  readTimerSnapshot,
  second,
  timerStorageKey,
  type TimerPhase,
  type TimerSnapshot,
} from './timer-state'
import './style.css'

const form = document.querySelector<HTMLFormElement>('#controls')!
const duration = document.querySelector<HTMLFieldSetElement>('#duration')!
const minutes = document.querySelector<HTMLInputElement>('#minutes')!
const seconds = document.querySelector<HTMLInputElement>('#seconds')!
const time = document.querySelector<HTMLDivElement>('#time')!
const state = document.querySelector<HTMLParagraphElement>('#state')!
const progress = document.querySelector<HTMLProgressElement>('#progress')!
const toggleButton = document.querySelector<HTMLButtonElement>('#toggle')!
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!
const connectionError = document.querySelector<HTMLParagraphElement>('#connection-error')!

const swipeSteps = [1, 5, 15, 30, 60]
const swipeIntervalMs = 500
const stoppedTextDelayMs = 120
const progressSteps = 10
const glassesLayout = [
  { slot: 'clock', containerID: 1, containerName: 'countdown', yPosition: 102, textColor: 4 },
  { slot: 'bar', containerID: 2, containerName: 'progress', yPosition: 130, textColor: 2 },
  { slot: 'label', containerID: 3, containerName: 'state', yPosition: 54, textColor: 3 },
  { slot: 'hint', containerID: 4, containerName: 'hint', yPosition: 171, textColor: 2 },
  { slot: 'cornerClock', containerID: 7, containerName: 'corner-clock', xPosition: 20, yPosition: 19, textColor: 4 },
  { slot: 'cornerBar', containerID: 8, containerName: 'corner-progress', xPosition: 20, yPosition: 47, textColor: 2 },
] as const

type GlassesContent = Record<(typeof glassesLayout)[number]['slot'], string>

const controls = {
  ready: { state: 'Ready', action: 'Start' },
  running: { state: 'Running', action: 'Pause' },
  paused: { state: 'Paused', action: 'Resume' },
  finished: { state: 'Time’s up!', action: 'Restart' },
}

let phase: TimerPhase = 'ready'
let durationSeconds = defaultDuration
let remainingMs = durationSeconds * second
let progressDurationSeconds = durationSeconds
let deadline = 0
let tick: number | undefined
let lastSwipe: { direction: 1 | -1; time: number; stepIndex: number } | undefined
let bridge: EvenAppBridge | undefined
let wantedText: GlassesContent
let sentText: GlassesContent
let sending = false
let showGlassesClock: ReturnType<typeof createGlassesClock> | undefined
let imageClockVisible = false
let wasRunning = false
let waitingForStoppedText = false
let stoppedTextTimer: number | undefined
let storageBridge: EvenAppBridge | undefined
let wantedSnapshot = ''
let savedSnapshot = ''
let savingSnapshot = false
const endTimeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

function draw() {
  window.clearTimeout(tick)
  if (phase === 'running') {
    remainingMs = Math.max(0, deadline - Date.now())
    if (remainingMs === 0) {
      phase = 'finished'
    } else {
      tick = window.setTimeout(draw, remainingMs % second || second)
    }
  }

  const left = Math.ceil(remainingMs / second)
  const clock = formatCountdown(left)
  const { state: label, action } = controls[phase]
  time.textContent = clock
  if (state.textContent !== label) state.textContent = label
  progress.max = progressDurationSeconds
  progress.value = left
  duration.disabled = phase === 'running' || phase === 'paused'
  toggleButton.textContent = action
  resetButton.disabled = phase === 'ready'

  const running = phase === 'running'
  if (running) {
    window.clearTimeout(stoppedTextTimer)
    stoppedTextTimer = undefined
    waitingForStoppedText = false
  } else if (wasRunning) {
    waitingForStoppedText = true
  }
  wasRunning = running

  const showStoppedText = !running && !waitingForStoppedText
  const fraction = Math.min(1, left / progressDurationSeconds)
  const filledSteps = Math.ceil(progressSteps * fraction)
  const bar = '━'.repeat(filledSteps) + '─'.repeat(progressSteps - filledSteps)
  const swipeHint = phase === 'paused' ? '  ·  Swipe ±' : '  ·  Swipe to set'
  wantedText = {
    clock: !imageClockVisible && !running ? clock : ' ',
    bar: !imageClockVisible && !running ? bar : ' ',
    cornerClock: !imageClockVisible && running ? clock : ' ',
    cornerBar: !imageClockVisible && running ? bar : ' ',
    label: showStoppedText ? (phase === 'ready' ? 'Countdown' : label) : ' ',
    hint: showStoppedText ? `Tap to ${action.toLowerCase()}${swipeHint}` : ' ',
  }
  void syncGlasses()
  showGlassesClock?.({ clock, progress: fraction, running })

  const snapshot: TimerSnapshot = {
    phase,
    durationSeconds,
    remainingMs: running ? 0 : remainingMs,
    progressDurationSeconds,
    deadline: running ? deadline : 0,
    endTime: running ? endTimeFormat.format(deadline) : '',
  }
  wantedSnapshot = JSON.stringify(snapshot)
  void syncSnapshot()
}

function revealStoppedText() {
  if (!waitingForStoppedText || stoppedTextTimer !== undefined) return

  stoppedTextTimer = window.setTimeout(() => {
    stoppedTextTimer = undefined
    waitingForStoppedText = false
    draw()
  }, stoppedTextDelayMs)
}

function toggle() {
  lastSwipe = undefined
  if (phase === 'running') {
    remainingMs = Math.max(0, deadline - Date.now())
    phase = remainingMs === 0 ? 'finished' : 'paused'
  } else {
    if (phase === 'finished') {
      remainingMs = durationSeconds * second
      progressDurationSeconds = durationSeconds
    }
    deadline = Date.now() + remainingMs
    phase = 'running'
  }
  draw()
}

function reset() {
  remainingMs = durationSeconds * second
  progressDurationSeconds = durationSeconds
  phase = 'ready'
  draw()
}

function setDuration(total: number) {
  durationSeconds = total
  reset()
}

function showDuration() {
  minutes.value = String(Math.floor(durationSeconds / 60))
  seconds.value = String(durationSeconds % 60)
  seconds.setCustomValidity('')
}

function adjustOnGlasses(direction: 1 | -1) {
  if (phase === 'running') return

  // The SDK reports swipe direction. Use event cadence to distinguish a burst from a fine adjustment.
  const now = performance.now()
  const stepIndex = lastSwipe?.direction === direction && now - lastSwipe.time <= swipeIntervalMs
    ? Math.min(lastSwipe.stepIndex + 1, swipeSteps.length - 1)
    : 0
  lastSwipe = { direction, time: now, stepIndex }

  const delta = direction * swipeSteps[stepIndex]
  if (phase === 'paused') {
    remainingMs = Math.max(second, Math.min(maximumSeconds * second, remainingMs + delta * second))
    progressDurationSeconds = Math.max(progressDurationSeconds, Math.ceil(remainingMs / second))
    draw()
    return
  }

  const total = Math.max(1, Math.min(maximumSeconds, durationSeconds + delta))
  setDuration(total)
  showDuration()
}

duration.addEventListener('input', () => {
  lastSwipe = undefined
  const total = minutes.valueAsNumber * 60 + seconds.valueAsNumber
  seconds.setCustomValidity(total === 0 ? 'Set a duration of at least one second.' : '')
  if (minutes.validity.valid && seconds.validity.valid) setDuration(total)
})
form.addEventListener('submit', (event) => {
  event.preventDefault()
  toggle()
})
resetButton.addEventListener('click', () => {
  lastSwipe = undefined
  reset()
})
document.addEventListener('visibilitychange', draw)

function reportGlassesError(error: unknown) {
  connectionError.textContent = 'Could not update the glasses. Reopen Countdown in the Even Realities app to reconnect.'
  connectionError.hidden = false
  console.error('[countdown]', error)
}

async function syncSnapshot() {
  const host = storageBridge
  if (!host || savingSnapshot || wantedSnapshot === savedSnapshot) return

  savingSnapshot = true
  try {
    while (wantedSnapshot !== savedSnapshot) {
      const snapshot = wantedSnapshot
      if (!await host.setLocalStorage(timerStorageKey, snapshot)) throw new Error('Storage write was rejected')
      savedSnapshot = snapshot
    }
  } catch (error) {
    console.warn('[countdown] Could not save the timer for the widget', error)
  } finally {
    savingSnapshot = false
  }
}

async function connectTimerStorage(host: EvenAppBridge, initialSnapshot: string) {
  try {
    const raw = await host.getLocalStorage(timerStorageKey)
    const snapshot = readTimerSnapshot(raw)
    savedSnapshot = raw
    if (snapshot && wantedSnapshot === initialSnapshot) {
      phase = snapshot.phase
      durationSeconds = snapshot.durationSeconds
      remainingMs = snapshot.remainingMs
      progressDurationSeconds = snapshot.progressDurationSeconds
      deadline = Math.min(snapshot.deadline, Date.now() + progressDurationSeconds * second)
      showDuration()
    }
    storageBridge = host
    draw()
  } catch (error) {
    console.warn('[countdown] Could not read the timer for the widget', error)
  }
}

async function syncGlasses() {
  if (!bridge || sending) return

  sending = true
  try {
    let pending = glassesLayout.find(({ slot }) => wantedText[slot] !== sentText[slot])
    while (pending) {
      const { slot, containerID, containerName } = pending
      const content = wantedText[slot]
      const updated = await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, content }))
      if (!updated) throw new Error(`The glasses rejected the ${slot} update`)
      sentText[slot] = content
      connectionError.hidden = true
      pending = glassesLayout.find(({ slot }) => wantedText[slot] !== sentText[slot])
    }
    if (!showGlassesClock) revealStoppedText()
  } catch (error) {
    reportGlassesError(error)
  } finally {
    sending = false
  }
}

function makeTextContainers(content: GlassesContent) {
  const textObject = glassesLayout.map(({ slot, ...layout }, index) => new TextContainerProperty({
    xPosition: 154,
    width: 256,
    height: 32,
    zOrderIndex: index + 2,
    ...layout,
    content: content[slot],
  }))
  // Let the host scroll this blank target while the clock stays at its fixed position.
  textObject.push(new TextContainerProperty({
    containerID: 5,
    containerName: 'gestures',
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 288,
    content: ' ',
    isEventCapture: 1,
    zOrderIndex: 8,
  }))
  return textObject
}

async function useTextClock(host: EvenAppBridge, error: unknown) {
  console.warn('[countdown] Using the native text clock', error)
  const hadImage = imageClockVisible
  imageClockVisible = false
  showGlassesClock = undefined
  if (!hadImage) {
    draw()
    return
  }

  bridge = undefined
  draw()
  const content = { ...wantedText }
  const textObject = makeTextContainers(content)
  try {
    if (!await host.rebuildPageContainer(new RebuildPageContainer({ containerTotalNum: textObject.length, textObject }))) {
      throw new Error('The glasses rejected the native text clock')
    }
    sentText = content
    bridge = host
    draw()
  } catch (fallbackError) {
    reportGlassesError(fallbackError)
  }
}

async function connectGlasses(initialSnapshot: string) {
  const host = await waitForEvenAppBridge()
  await connectTimerStorage(host, initialSnapshot)
  const initialText = { ...wantedText }
  const textObject = makeTextContainers(initialText)
  const result = await host.createStartUpPageContainer(new CreateStartUpPageContainer({
    containerTotalNum: textObject.length + 1,
    textObject,
    imageObject: [new ImageContainerProperty(glassesClockArea)],
  }))
  if (result !== 0) throw new Error(`Could not create the glasses page (SDK result ${result})`)

  sentText = initialText
  bridge = host
  host.onEvenHubEvent(({ sysEvent, textEvent }) => {
    const event = sysEvent ?? textEvent
    if (!event) return
    switch (event.eventType ?? OsEventTypeList.CLICK_EVENT) {
      case OsEventTypeList.CLICK_EVENT:
        if (sysEvent) toggle()
        break
      case OsEventTypeList.SCROLL_TOP_EVENT:
        adjustOnGlasses(1)
        break
      case OsEventTypeList.SCROLL_BOTTOM_EVENT:
        adjustOnGlasses(-1)
        break
      case OsEventTypeList.DOUBLE_CLICK_EVENT:
        void host.shutDownPageContainer(1).catch(reportGlassesError)
        break
    }
  })

  showGlassesClock = createGlassesClock(host, (running) => {
    if (!running) revealStoppedText()
    if (!imageClockVisible) {
      imageClockVisible = true
      draw()
    }
  }, (error) => {
    void useTextClock(host, error)
  })
  draw()
  console.info('[countdown] ready')
}

draw()
void connectGlasses(wantedSnapshot).catch((error: unknown) => {
  connectionError.textContent = 'Open Countdown in the Even Realities app to connect your glasses.'
  connectionError.hidden = false
  console.info('[countdown] Glasses connection unavailable', error)
})
