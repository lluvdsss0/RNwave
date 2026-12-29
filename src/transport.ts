import type { Note, Voice, Project } from './model.ts'
import { Synth } from './synth.ts'
import { BAR, PHRASE, arrange, audible, automation, cycle, sceneAt, stepSeconds } from './score.ts'

type Mode = Project['mode']
type Handle = ReturnType<Synth['trigger']>
type Held = { event: Note, stamp: number | null, handle: Handle }
type Flash = Note & { live?: boolean, flash?: number }
type Future = { step: number, when: number, cancel: () => void }

export type Frame = {
  playing: boolean
  recording: boolean
  countIn: number
  step: number
  time: number
  progress: number
  scene: string
  notes: Flash[]
  mode: Mode
}

const mod = (x: number, n: number) => ((x % n) + n) % n

/** Absolute steps never wrap. Only the score and visual position wrap. */
export class Clock {
  private at = 0
  private step = 0
  seconds = stepSeconds(112)
  reset(now: number, step: number, bpm: number) {
    this.at = now
    this.step = step
    this.seconds = stepSeconds(bpm)
  }
  position(now: number) { return this.step + (now - this.at) / this.seconds }
  time(position: number) { return this.at + (position - this.step) * this.seconds }
  tempo(now: number, bpm: number) { this.reset(now, this.position(now), bpm) }
}

export function quantize(event: Note, start: number, end: number): Note {
  const hit = Math.round(start)
  return {...event, step: mod(hit, PHRASE), length: Math.max(1, Math.min(PHRASE, Math.round(end) - hit))}
}

export class Transport {
  synth?: Synth
  private ctx?: AudioContext
  private clock = new Clock()
  private timer?: ReturnType<typeof setInterval>
  private next = 0
  private recStart: number | null = null
  private held = new Map<string, Held>()
  private flashes: { note: Note, time: number }[] = []
  private queued: Future[] = []
  private project: Project
  private record: (n: Note) => void
  private onError: (message: string) => void
  private mode: Mode
  private seed: number
  private modeChange = Infinity
  private seedChange = Infinity
  private cycleStep = 0
  private since = 0
  private origin = 0
  private pendingOrigin = 0
  private idle?: { bar: number, notes: Note[] }
  private cache?: { bar: number, mode: Mode, seed: number, notes: Note[] }

  constructor(project: Project, record: (n: Note) => void, onError: (message: string) => void) {
    this.project = project
    this.record = record
    this.onError = onError
    this.mode = project.mode
    this.seed = project.seed
  }

  private unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.synth = new Synth(this.ctx)
        this.synth.update(this.project)
      }
      const ctx = this.ctx
      if (ctx.state !== 'running') {
        void ctx.resume().catch(() => {
          if (ctx === this.ctx) this.onError('Нажмите Play для запуска звука')
        })
      }
      return ctx
    } catch (e) {
      this.onError(e instanceof Error ? e.message : 'Не удалось включить звук')
      return undefined
    }
  }

  private get running() { return this.timer !== undefined }
  private get now() { return this.ctx?.currentTime ?? 0 }
  private get position() { return this.clock.position(this.now) }

  private modeAt(step: number) { return step >= this.modeChange ? this.project.mode : this.mode }
  private seedAt(step: number) { return step >= this.seedChange ? this.project.seed : this.seed }
  private local(step: number) { return step - (step >= this.modeChange ? this.pendingOrigin : this.origin) }

  private notesAt(step: number) {
    const mode = this.modeAt(step)
    const bar = Math.floor(mod(this.local(step), cycle(mode)) / BAR)
    const seed = this.seedAt(step)
    const cache = this.cache
    if (cache && cache.bar === bar && cache.mode === mode && cache.seed === seed) return cache.notes
    const notes = arrange(this.project, bar, mode, seed)
    this.cache = { bar, mode, seed, notes }
    return notes
  }

  private commitChanges(position: number) {
    if (position >= this.modeChange) {
      this.mode = this.project.mode
      this.origin = this.pendingOrigin
      this.modeChange = Infinity
    }
    if (position >= this.seedChange) {
      this.seed = this.project.seed
      this.seedChange = Infinity
    }
  }

  update(project: Project) {
    const old = this.project
    if (old === project) return
    const now = this.now
    const pos = this.clock.position(now)
    this.commitChanges(pos)
    this.project = project
    this.synth?.update(project)
    this.cache = this.idle = undefined
    if (!this.running) {
      this.mode = project.mode
      this.seed = project.seed
      return
    }

    if (project.bpm !== old.bpm) this.clock.tempo(now, project.bpm)
    if (project.mode !== old.mode && this.recStart === null) this.changeMode(pos)
    if (project.seed !== old.seed)
      this.seedChange = project.seed === this.seed ? Infinity : (Math.floor(pos / BAR) + 1) * BAR
    const changedMute = ([1, 2, 3, 4] as const).some(v => audible(old, v) !== audible(project, v))
    if (changedMute || old.bpm !== project.bpm || old.notes !== project.notes ||
      old.mode !== project.mode || old.seed !== project.seed) this.replan()
  }

  private changeMode(pos: number) {
    this.modeChange = this.mode === this.project.mode ? Infinity : (Math.floor(pos / 4) + 1) * 4
    this.pendingOrigin = Math.floor(this.modeChange / PHRASE) * PHRASE
  }

  private replan() {
    const now = this.now
    for (const q of this.queued) {
      if (q.when > now + .003) {
        q.cancel()
        this.next = Math.min(this.next, q.step)
      }
    }
    this.queued = []
    this.tick()
  }

  private metronome(time: number, first: boolean) {
    const ctx = this.ctx!
    const tone = ctx.createOscillator()
    const envelope = ctx.createGain()
    tone.frequency.value = first ? 1150 : 780
    envelope.gain.setValueAtTime(.15 * this.project.master, time)
    envelope.gain.exponentialRampToValueAtTime(.0001, time + .048)
    tone.connect(envelope).connect(ctx.destination)
    tone.start(time)
    tone.stop(time + .05)
    return () => tone.stop()
  }

  private schedule(step: number, when: number) {
    const entries: (() => void)[] = []
    if (this.recStart !== null && step < this.recStart) {
      if (step % 4 === 0) entries.push(this.metronome(when, step % BAR === 0))
    } else {
      const fx = automation(this.modeAt(step), this.local(step))
      const bassIsLead = fx.bass < 1 && !this.project.notes.some(n => n.voice <= 2 && audible(this.project, n.voice))
      this.synth!.automate(when, fx.cutoff, bassIsLead ? 1 : fx.bass, fx.echo)
      for (const n of this.notesAt(step)) {
        if (n.step !== mod(step, BAR)) continue
        const handle = this.synth!.trigger(n.voice, n.midi, n.velocity, when, n.length * this.clock.seconds)
        entries.push(() => handle.cancel(this.now))
      }
    }
    this.queued.push({ step, when, cancel: () => entries.forEach(f => f()) })
  }

  /** JS wakes the planner. Native Web Audio times determine all attacks. */
  private tick = () => {
    const now = this.now
    const pos = this.clock.position(now)
    this.commitChanges(pos)
    this.queued = this.queued.filter(q => q.when > now)
    if (this.clock.time(this.next) < now - .015) this.next = Math.ceil(pos)
    while (this.clock.time(this.next) < now + .105) {
      this.schedule(this.next, Math.max(now, this.clock.time(this.next)))
      this.next++
    }
  }

  private start(at: number) {
    const ctx = this.unlock()
    if (!ctx || this.running) return
    this.mode = this.recStart === null ? this.project.mode : 'manual'
    this.seed = this.project.seed
    this.origin = 0
    this.modeChange = this.seedChange = Infinity
    this.next = at
    const start = ctx.currentTime + .025
    this.clock.reset(start, at, this.project.bpm)
    this.cycleStep = 0
    this.since = this.clock.time(0)
    this.timer = setInterval(this.tick, 23)
    this.tick()
  }

  async play() {
    if (this.running) this.unlock()
    else this.start(0)
  }

  stop() {
    clearInterval(this.timer)
    this.timer = undefined
    this.releaseAll()
    this.recStart = null
    this.flashes = []
    this.queued.forEach(q => q.cancel())
    this.queued = []
    this.synth?.stop()
    this.mode = this.project.mode
    this.seed = this.project.seed
    this.modeChange = this.seedChange = Infinity
  }

  dispose() {
    this.stop()
    this.synth?.dispose()
    const ctx = this.ctx
    this.synth = undefined
    this.ctx = undefined
    if (ctx && ctx.state !== 'closed') void ctx.close()
  }

  toggleRecord(bar = 0) {
    if (this.recStart === null) {
      this.stop()
      this.recStart = bar * BAR
      this.start(this.recStart - BAR)
      if (!this.running) this.recStart = null
      return
    }
    const start = this.recStart
    this.releaseAll()
    this.recStart = null
    if (this.position < start) {
      this.stop()
      this.start(0)
    } else {
      this.changeMode(this.position)
      this.replan()
    }
  }

  on(key: string, voice: Voice, midi: number, velocity = .85) {
    if (this.held.has(key)) return
    const ctx = this.unlock()
    if (!ctx) return
    const now = ctx.currentTime
    const pos = this.clock.position(now)
    const stamp = this.recStart !== null && pos >= this.recStart ? pos : null
    const event = { voice, midi, velocity, step: this.running ? mod(pos, BAR) : 0, length: 1 }
    const handle = this.synth!.trigger(voice, midi, velocity, now + .002)
    this.held.set(key, { handle, event, stamp })
    this.flashes.push({note:event, time:now})
  }

  off(key: string) {
    const held = this.held.get(key)
    if (!held) return
    this.held.delete(key)
    held.handle.release(this.now)
    if (held.stamp !== null) this.record(quantize(held.event, held.stamp, this.position))
  }

  releaseAll() { for (const key of this.held.keys()) this.off(key) }

  preview(voice: Voice, midi: number, velocity: number) {
    const ctx = this.unlock()
    if (!ctx) return
    const now = ctx.currentTime
    this.synth!.trigger(voice, midi, velocity, now + .002, .14)
    const step = this.running ? mod(this.clock.position(now), BAR) : 0
    this.flashes.push({note: {voice, midi, velocity, step, length:1}, time:now})
  }

  frame(bar = 0): Frame {
    const now = this.now
    const pos = this.running ? this.clock.position(now) : 0
    const countIn = this.recStart === null ? 0 : Math.max(0, Math.min(BAR, Math.ceil(this.recStart - pos)))
    const mode = this.modeAt(pos)
    const size = cycle(mode)
    const phase = this.running && !countIn ? Math.max(0, this.local(pos)) : 0
    const step = mod(phase, size)
    if (!this.running && this.idle?.bar !== bar) {
      this.idle = {bar, notes:arrange(this.project, bar, 'manual')}
    }
    const visible = this.running ? (countIn ? [] : this.notesAt(Math.max(0, pos))) :
      this.idle!.notes
    const notes: Flash[] = [...visible]
    this.flashes = this.flashes.filter(f => now - f.time < .32)
    for (const f of this.flashes) {
      if (audible(this.project, f.note.voice))
        notes.push({...f.note, live:true, flash:1 - (now-f.time)/.32})
    }
    const cycleStep = Math.round(pos - step)
    if (this.running && !countIn && cycleStep > this.cycleStep) {
      this.cycleStep = cycleStep
      this.since = this.clock.time(cycleStep)
    }
    return { playing:this.running, recording:this.recStart !== null, countIn, step,
      time:this.running && !countIn ? Math.max(0, now - this.since) : 0,
      progress:step/size, scene:mode === 'auto' ? sceneAt(step) : 'Ручной режим', notes, mode }
  }
}
