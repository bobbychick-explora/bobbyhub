export const second = 1000
export const defaultDuration = 60
export const maximumSeconds = 59 * 60 + 59
export const timerStorageKey = 'countdownState'

export type TimerPhase = 'ready' | 'running' | 'paused' | 'finished'

export interface TimerSnapshot {
  phase: TimerPhase
  durationSeconds: number
  remainingMs: number
  progressDurationSeconds: number
  deadline: number
  endTime: string
}

export function formatCountdown(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export function readTimerSnapshot(raw: string | null): TimerSnapshot | undefined {
  if (!raw || raw.length > 512) return
  try {
    const snapshot = JSON.parse(raw) as Partial<TimerSnapshot> | null
    if (!snapshot || !['ready', 'running', 'paused', 'finished'].includes(snapshot.phase ?? '')) return
    const { durationSeconds, remainingMs, progressDurationSeconds, deadline, endTime } = snapshot
    if (!isIntegerInRange(durationSeconds, 1, maximumSeconds)
      || !isIntegerInRange(progressDurationSeconds, durationSeconds, maximumSeconds)
      || !isIntegerInRange(remainingMs, 0, progressDurationSeconds * second)
      || !isIntegerInRange(deadline, 0, 8_640_000_000_000_000)
      || typeof endTime !== 'string') return
    if (snapshot.phase === 'running' && (!deadline || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(endTime))) return
    return snapshot as TimerSnapshot
  } catch {
    return undefined
  }
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}
