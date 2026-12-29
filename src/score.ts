import type { Note, Project, Voice } from './model.ts'

export const BAR = 16
export const PHRASE = BAR * 4
export const SONG = BAR * 84
export const stepSeconds = (bpm: number) => 15 / bpm
export const cycle = (mode: Project['mode']) => mode === 'manual' ? PHRASE : SONG

/** Summer '06. Each event is a sixteenth, MIDI pitch, gate in steps, and accent. */
export function starterNotes(): Note[] {
  const notes: Note[] = []
  function line(voice: Voice, bar: number, events: [number, number, number?, number?][]) {
    for (const [step, midi, length = 1, velocity = .7] of events)
      notes.push({ voice, step: BAR * bar + step, midi, length, velocity })
  }
  line(1, 0, [[0,69,3,.94],[3,64],[5,67],[6,69,2,.81],[10,72,2],[13,71],[14,67,2]])
  line(1, 1, [[1,67,1,.88],[2,71],[3,64],[4,65,2],[6,62],[7,67],[8,72],[9,65],[10,62],[11,69],[12,62,2],[14,69]])
  line(1, 2, [[0,67,3,.92],[3,64],[5,62],[6,64,2],[10,67,2],[13,72],[15,71]])
  line(1, 3, [[0,67,2,.88],[2,71],[5,64,2],[8,62,2],[11,67],[12,64,3,.86]])
  line(2, 0, [[1,60,2],[8,64],[9,60],[12,64,2]])
  line(2, 1, [[0,65],[5,60],[7,64],[9,60],[13,60],[15,65]])
  line(2, 2, [[1,60,2],[8,62],[9,64],[12,67,2]])
  line(2, 3, [[3,64],[4,67],[7,71],[10,67],[15,64]])
  const roots = [45, 41, 36, 40]
  roots.forEach((root, bar) => {
    line(3, bar, [[0,root,5,.9],[6,root+7,2],[8,root,3,.83],[14,root+(bar===3?7:12),2,.57]])
    line(4, bar, [
      [0,36,1,.85],[2,42,1,.49],[4,38],[6,42,1,.4],[8,36,1,.79],
      [10,42,1,.46],[12,38,1,.72],[14,42,1,.44],
      bar % 2 ? [15,46,1,.45] : [11,36,1,.52]
    ])
  })
  return notes
}

export const scenes = [
  { start: 0, name: 'Чтение диска' },
  { start: 8, name: 'Входящие' },
  { start: 24, name: 'На повторе' },
  { start: 40, name: 'Сбой чтения' },
  { start: 48, name: 'Лето ’06' },
  { start: 72, name: 'Не стирать' },
] as const

export function sceneAt(step: number) {
  const bar = (step % SONG) / BAR
  return scenes.reduce<(typeof scenes)[number]>((prev, scene) => bar >= scene.start ? scene : prev, scenes[0]).name
}

const ramp = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** Musically timed, continuous multipliers; channel settings stay independent. */
export function automation(mode: Project['mode'], step: number) {
  if (mode === 'manual') return { cutoff: 1, bass: 1, echo: 0 }
  const b = (step % SONG) / BAR
  const filter = .57 + .39 * ramp(b / 24) - .70 * ramp((b - 39) / 7)
    + .74 * ramp((b - 46) / 2) - .43 * ramp((b - 72) / 12)
  const bass = ramp(b / 4) - ramp((b - 80) / 4)
  const echo = .12 * (1 - ramp(b / 8)) + .16 * (ramp((b - 40) / 5) - ramp((b - 45) / 3))
    + .12 * ramp((b - 80) / 4)
  return { cutoff: filter, bass, echo }
}

// A per-event draw keeps edits to one channel from moving the others.
function draw(seed: number, bar: number, note: Note, salt: number) {
  let x = seed ^ Math.imul(bar + 1, 0x45d9f3b) ^ Math.imul(note.step * 512 + note.voice * 128 + note.midi, 0x27d4eb2d) ^ salt
  x = Math.imul(x ^ x >>> 16, 0x21f0aaad)
  x = Math.imul(x ^ x >>> 15, 0x735a2d97)
  return ((x ^ x >>> 15) >>> 0) / 4294967296
}

export function audible(project: Project, voice: Voice) {
  const c = project.channels[voice]
  return !c.muted && c.volume > 0 && (c.solo || !Object.values(project.channels).some(v => v.solo))
}

/** Returns one bar, with local steps 0..15. This is the single source for the CD and sound. */
export function arrange(project: Project, bar: number, mode = project.mode, seed = project.seed): Note[] {
  const b = bar % 84
  const input = project.notes.filter(n => Math.floor(n.step / BAR) === b % 4 && audible(project, n.voice))
    .map(n => ({...n, step: n.step % BAR})).sort((a, z) => a.step - z.step || a.midi - z.midi)
  if (mode === 'manual' || !input.length) return input
  const has = (v: Voice) => input.some(n => n.voice === v)
  const lead = ([1, 2, 3, 4] as const).find(has)!
  const answer = has(2) && lead === 1
  const tune = input.filter(n => n.voice === lead)
  const output: Note[] = []
  const put = (n: Note, volume = 1, step = n.step, pitch = n.midi, voice = n.voice) => {
    if (step < 0 || step >= BAR || pitch < 0 || pitch > 127) return
    if (output.some(v => v.voice === voice && v.step === step && (voice === 3 || v.midi === pitch))) return
    output.push({ ...n, voice, step, midi: pitch, velocity: Math.min(1, n.velocity * volume) })
  }
  const octave = (midi: number) => midi < 72 ? midi + 12 : midi - 12
  const strong = (n: Note) => n.step % 4 === 0 || n.step === tune[0].step
  if (b < 8) {
    // Let the first gesture breathe; introduce the answering timbre in the gaps.
    tune.forEach((n, i) => {
      if (i < 1 + b || strong(n)) put(n, .75 + b * .03)
    })
    if (b >= 3 && answer) {
      const reply = input.find(n => n.voice === 2 && !output.some(m => m.step === n.step))
      if (reply) put(reply, .45)
    }
  } else if (b < 40) {
    for (const n of input) {
      if (n.voice !== lead && ((n.voice === 3 && b < 12) || (n.voice === 4 && b < 24))) continue
      if (n.voice === 2 && answer && b < 16 && tune.some(m => m.step === n.step)) continue
      const pass = b >= 32 && answer && n.voice === lead && n.step >= 10 && b % 4 > 1
      const level = strong(n) ? 1 : .86 + .15 * draw(seed, b, n, 2)
      put(n, n.voice === 3 && lead !== 3 ? level * (.45 + .55 * ramp((b-12)/8)) : level,
        n.step, n.midi, pass ? 2 : n.voice)
      if (b >= 24 && b % 2 && n.voice === 4 && n.midi === 42 && draw(seed, b, n, 9) > .48)
        put(n, .55, n.step + 1)
    }
  } else if (b < 48) {
    // A clipped, progressively shorter replay with half a bar of silence before the return.
    const fragment = b < 44 ? 4 : 2
    const source = tune.filter(n => n.step < tune[0].step + fragment)
    for (let beat = 0; beat < (b === 47 ? 8 : 16); beat += fragment) {
      for (const n of source) {
        const offset = n.step - tune[0].step
        put({...n, length: Math.min(fragment - offset, n.length)}, .85 ** (beat / fragment + 1), beat + offset)
      }
    }
  } else if (b < 72) {
    for (const n of input) {
      const higher = lead <= 2 && n.voice === lead && b >= 56 && (b < 64 || n.step >= 8)
      put(n, strong(n) ? 1 : .85 + .15 * draw(seed, b, n, 4), n.step, higher ? octave(n.midi) : n.midi)
    }
    // Counterline and final eight bars reuse pitches from the player's current bar.
    for (const n of tune) {
      if (lead <= 2 && strong(n) && b % 2 === 0) put(n, .44, n.step, octave(n.midi))
      if (b >= 64 && n.step < 14 && draw(seed, b, n, 7) < .56) {
        const other = answer ? 2 : lead
        if (!output.some(m => m.voice === other && m.step === n.step + 2))
          put({...n, length: 1}, .55, n.step + 2, n.midi, other)
      }
    }
  } else {
    for (const n of input) {
      if (n.voice === lead) {
        if (b < 78 || n.step === tune[0].step || (b < 82 && strong(n))) put(n, 1 - (b-72) * .04)
      } else if (n.voice === 4 ? b < 75 && n.step % 4 === 0 : n.voice === 3 ? b < 84 : b < 80) {
        put(n, n.voice === 3 ? 1 : .7)
      }
    }
  }
  return output.sort((a, z) => a.step - z.step)
}
