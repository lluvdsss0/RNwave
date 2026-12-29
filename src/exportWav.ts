import type { Project } from './model'
import { arrange, audible, automation, BAR, cycle, stepSeconds } from './score'
import { Synth } from './synth'

const rate = 44100
const warmup = Math.round(rate * .025) // Same lead-in as Play, trimmed from the WAV.
const silent = 'В миксе тишина. Проверьте ноты, громкость и кнопки m и s.'

function header(frames: number) {
  const view = new DataView(new ArrayBuffer(44))
  const tag = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  tag(0, 'RIFF')
  view.setUint32(4, 36 + frames * 4, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // Linear PCM
  view.setUint16(22, 2, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, frames * 4, true)
  return view.buffer
}

async function encode(buffer: AudioBuffer) {
  const frames = buffer.length - warmup
  const left = buffer.getChannelData(0)
  const right = buffer.getChannelData(1)
  const parts: BlobPart[] = [header(frames)]
  const fade = Math.round(rate * .018)
  let hasSignal = false

  // Yield between blocks so the live transport can keep scheduling notes.
  const block = rate * 6
  for (let start = warmup; start < buffer.length; start += block) {
    const end = Math.min(start + block, buffer.length)
    const pcm = new DataView(new ArrayBuffer((end - start) * 4))
    for (let i = start; i < end; i++) {
      const gain = 32767 * Math.min(1, (buffer.length - i - 1) / fade)
      // The same protected master output as live playback is below full scale.
      const l = Math.round(left[i] * gain)
      const r = Math.round(right[i] * gain)
      const offset = (i - start) * 4
      pcm.setInt16(offset, l, true)
      pcm.setInt16(offset + 2, r, true)
      if (l || r) hasSignal = true
    }
    parts.push(new Blob([pcm.buffer]))
    if (end < buffer.length) await new Promise(resolve => setTimeout(resolve, 0))
  }
  if (!hasSignal) throw new Error(silent)
  return new Blob(parts, { type: 'audio/wav' })
}

/** Render a complete cycle from the saved notes, independent of the live playhead. */
export async function renderWav(project: Project): Promise<Blob> {
  const active = project.notes.filter(n => n.velocity > 0 && audible(project, n.voice))
  if (!project.notes.length) throw new Error('Добавьте ноты через edit → sequence.')
  if (!project.master || !active.length) throw new Error(silent)

  const bassIsLead = !active.some(n => n.voice <= 2)
  const seconds = stepSeconds(project.bpm)
  const steps = cycle(project.mode)
  const frames = Math.round(steps * seconds * rate)
  const ctx = new OfflineAudioContext(2, frames + warmup, rate)
  const synth = new Synth(ctx)
  const time = (step: number) => warmup / rate + step * seconds

  // Keep the same effects graph for the whole song, but allocate just one bar
  // of new voices per pass. Suspend early to allow for render-quantum rounding.
  function schedule(start: number) {
    for (let step = start; step < start + BAR; step++) {
      const fx = automation(project.mode, step)
      synth.automate(time(step), fx.cutoff, bassIsLead ? 1 : fx.bass, fx.echo)
    }
    for (const n of arrange(project, start / BAR)) {
      synth.trigger(n.voice, n.midi, n.velocity, time(start + n.step), n.length * seconds)
    }
    return start + BAR < steps ? ctx.suspend(time(start + BAR) - .01) : undefined
  }

  try {
    synth.update(project)
    let pause = schedule(0)
    const finished = ctx.startRendering()
    for (let step = BAR; pause; step += BAR) {
      await pause
      pause = schedule(step)
      await ctx.resume()
    }
    return encode(await finished)
  } finally {
    synth.dispose()
  }
}
