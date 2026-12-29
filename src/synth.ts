import type { Channel, Project, Voice, Wave } from './model.ts'

const voices = [1, 2, 3, 4] as const
const waveTypes: Wave[] = ['sine', 'triangle', 'sawtooth', 'pulse']
const maximum = { 1: 16, 2: 12, 3: 1, 4: 10 }
const velocityTrim = { 1: 0.34, 2: 0.25, 3: 0.28, 4: 0.27 }

function level(ctx: BaseAudioContext, value: number) {
  const node = ctx.createGain()
  node.gain.value = value
  return node
}

function smooth(p: AudioParam, next: number, when: number, tau = 0.012) {
  p.cancelScheduledValues(when)
  p.setTargetAtTime(next, when, tau)
}

function shaper(ctx: BaseAudioContext, shape: (x: number) => number) {
  const node = ctx.createWaveShaper()
  node.curve = Float32Array.from({ length: 4097 }, (_, i) => shape(i / 2048 - 1))
  node.oversample = '2x'
  return node
}

// A DC-free rectangular pulse. Web Audio drops harmonics above Nyquist.
function quarterWave(ctx: BaseAudioContext) {
  const re = new Float32Array(97)
  const im = new Float32Array(97)
  for (let n = 1; n < re.length; n++) {
    re[n] = Math.sin(n * Math.PI / 2) / (n * Math.PI)
    im[n] = (1 - Math.cos(n * Math.PI / 2)) / (n * Math.PI)
  }
  return ctx.createPeriodicWave(re, im)
}

// A repeatable exciter for the glass tap and switch contacts.
function makeNoise(ctx: BaseAudioContext) {
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.3), ctx.sampleRate)
  const data = noise.getChannelData(0)
  let seed = 2006
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = seed / 2147483648 - 1
  }
  return noise
}

interface Controls {
  release(at: number): void
  cancel(at: number): void
}

interface Key extends Controls {
  start: number
  pitch: number
  sounding(at: number): boolean
  changeWave(wave: Wave, time: number): void
}

// Effects run continuously per channel. The gate is downstream of all
// returns, so a muted track cannot leak into the mix or its own VU meter.
class Strip {
  readonly input: GainNode
  readonly meter: AnalyserNode
  readonly keys = new Set<Key>()
  private tone: BiquadFilterNode
  private filter: BiquadFilterNode
  private gate: GainNode
  private send: GainNode
  private delay: DelayNode
  private feedback: GainNode
  private wet: GainNode
  private userFilter = false
  private userLevel = false
  private userEcho = false
  private bpm = 112
  private audible = true
  private echoOn = true
  channel!: Channel

  constructor(private ctx: BaseAudioContext, private voice: Voice, mix: AudioNode) {
    this.input = level(ctx, 1)
    this.tone = ctx.createBiquadFilter()
    this.tone.type = 'highshelf'
    this.tone.frequency.value = voice === 3 ? 150 : 1350
    this.filter = ctx.createBiquadFilter()
    this.filter.type = 'lowpass'
    const dc = ctx.createBiquadFilter()
    dc.type = 'highpass'
    dc.frequency.value = voice === 3 || voice === 4 ? 25 : 150
    dc.Q.value = -3
    this.gate = level(ctx, 0)
    this.send = level(ctx, 0)
    this.wet = level(ctx, 1)
    this.feedback = level(ctx, 0.25)
    this.delay = ctx.createDelay(1)
    this.delay.delayTime.value = this.delayTime()
    this.meter = ctx.createAnalyser()
    this.meter.fftSize = 1024
    this.input.connect(shaper(ctx, x => Math.tanh(1.45 * x)))
      .connect(dc).connect(this.tone).connect(this.filter)
    this.filter.connect(this.gate)
    this.filter.connect(this.send)
    this.connectDelay()
    const pan = ctx.createStereoPanner()
    pan.pan.value = [0, -0.18, 0.19, 0, 0.03][voice]
    this.gate.connect(this.meter).connect(pan).connect(mix)
  }

  private delayTime() {
    return (this.voice === 1 ? 0.75 : 0.5) * 60 / this.bpm
  }

  private connectDelay(restarting = false) {
    const damp = this.ctx.createBiquadFilter()
    damp.frequency.value = 3700
    if (restarting) {
      // The dry envelope is still fading for 12 ms after Stop. Do not feed
      // that last snippet into the fresh delay on an immediate restart.
      const guard = level(this.ctx, 0)
      guard.gain.setTargetAtTime(1, this.ctx.currentTime + 0.021, 0.003)
      this.send.connect(guard).connect(this.delay)
    } else {
      this.send.connect(this.delay)
    }
    this.delay.connect(damp).connect(this.feedback).connect(this.delay)
    damp.connect(this.wet).connect(this.gate)
  }

  update(channel: Channel, audible: boolean, bpm: number, echoOn: boolean) {
    const now = this.ctx.currentTime
    const old = this.channel
    const changedLevel = this.audible !== audible
    const changedEcho = this.echoOn !== echoOn
    this.channel = { ...channel }
    this.audible = audible
    this.echoOn = echoOn
    if (old && old.wave !== channel.wave) {
      this.keys.forEach(key => key.changeWave(channel.wave, now))
    }
    if (this.bpm !== bpm) {
      this.bpm = bpm
      smooth(this.delay.delayTime, this.delayTime(), now, 0.06)
    }
    if (!old || old.gain !== channel.gain || old.drive !== channel.drive) {
      smooth(this.input.gain, 0.30 * 9 ** channel.gain * (1 + 1.65 * channel.drive), now)
    }
    if (!old || old.tone !== channel.tone) smooth(this.tone.gain, 18 * (channel.tone - 0.5), now)
    if (!old || old.res !== channel.res) smooth(this.filter.Q, -5 + 13 * channel.res, now)
    if (!old || old.filter !== channel.filter) {
      this.userFilter = !!old
      smooth(this.filter.frequency, this.cutoff(), now)
    }
    if (!old || changedLevel || old.volume !== channel.volume) {
      if (old && old.volume !== channel.volume) this.userLevel = true
      smooth(this.gate.gain, audible ? channel.volume : 0, now, 0.005)
    }
    if (!old || changedEcho || old.echo !== channel.echo) {
      if (old && old.echo !== channel.echo) this.userEcho = true
      smooth(this.send.gain, echoOn ? 0.55 * channel.echo : 0, now)
      smooth(this.wet.gain, echoOn ? 1 : 0, now)
    }
  }

  private cutoff() {
    const position = this.channel.filter ** (this.voice === 4 ? 0.225 : 0.33)
    return Math.min(this.ctx.sampleRate * 0.45, 120 * 148 ** position)
  }

  automate(when: number, cutoff: number, bass: number, echo: number) {
    if (!this.userFilter) {
      smooth(this.filter.frequency, Math.max(50, this.cutoff() * cutoff), when, 0.047)
    }
    if (this.voice === 3 && !this.userLevel && this.audible) {
      smooth(this.gate.gain, this.channel.volume * bass, when, 0.05)
    }
    if (this.voice === 1 && this.echoOn && !this.userEcho) {
      smooth(this.send.gain, this.channel.echo * 0.55 + echo, when, 0.05)
    }
  }

  stop() {
    const now = this.ctx.currentTime
    this.keys.forEach(key => key.cancel(now))
    this.keys.clear()
    // Discard the delay line itself, including any feedback still in flight.
    // Fade its output separately so even an immediate restart is clean.
    const oldWet = this.wet
    smooth(oldWet.gain, 0, now, 0.004)
    this.send.disconnect()
    this.feedback.disconnect()
    this.feedback = level(this.ctx, 0.25)
    this.wet = level(this.ctx, this.echoOn ? 1 : 0)
    this.delay = this.ctx.createDelay(1)
    this.delay.delayTime.value = this.delayTime()
    this.connectDelay(true)
    this.userFilter = this.userLevel = this.userEcho = false
    this.automate(now, 1, 1, 0)
  }

  dispose() {
    this.keys.forEach(key => key.cancel(this.ctx.currentTime))
    this.keys.clear()
    this.feedback.disconnect()
    this.input.disconnect()
    this.meter.disconnect()
  }
}

export class Synth {
  readonly meters: Record<Voice, AnalyserNode>
  readonly master: AnalyserNode
  private readonly strips: Record<Voice, Strip>
  private readonly volume: GainNode
  private readonly pulse: PeriodicWave
  private readonly noise: AudioBuffer

  constructor(private ctx: BaseAudioContext) {
    this.noise = makeNoise(ctx)
    this.pulse = quarterWave(ctx)
    const mix = level(ctx, 1)
    this.strips = {
      1: new Strip(ctx, 1, mix), 2: new Strip(ctx, 2, mix),
      3: new Strip(ctx, 3, mix), 4: new Strip(ctx, 4, mix),
    }
    this.meters = {
      1: this.strips[1].meter, 2: this.strips[2].meter,
      3: this.strips[3].meter, 4: this.strips[4].meter,
    }
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -12
    comp.knee.value = 10
    comp.ratio.value = 5
    comp.attack.value = 0.003
    comp.release.value = 0.14
    this.volume = level(ctx, 0.65)
    const limit = shaper(ctx, x => Math.abs(x) < 0.65
      ? x : Math.sign(x) * (0.65 + 0.28 * Math.tanh((Math.abs(x) - 0.65) / 0.28)))
    // Keep channel saturation oversampled, but apply the final ceiling at
    // the output rate: resampling a limited waveform can reintroduce peaks.
    limit.oversample = 'none'
    this.master = ctx.createAnalyser()
    this.master.fftSize = 2048
    mix.connect(comp).connect(this.volume).connect(limit).connect(this.master).connect(ctx.destination)
  }

  update(project: Project) {
    const hasSolo = voices.some(id => project.channels[id].solo)
    for (const id of voices) {
      const ch = project.channels[id]
      this.strips[id].update(ch, !ch.muted && (!hasSolo || ch.solo), project.bpm, project.echo)
    }
    smooth(this.volume.gain, project.master, this.ctx.currentTime, 0.008)
  }

  automate(when: number, cutoff: number, bass: number, echo: number) {
    for (const id of voices) this.strips[id].automate(when, cutoff, bass, echo)
  }

  stop() {
    for (const id of voices) this.strips[id].stop()
  }

  dispose() {
    for (const id of voices) this.strips[id].dispose()
    this.master.disconnect()
  }

  trigger(voice: Voice, midi: number, velocity: number, when: number, duration?: number): Controls {
    const ctx = this.ctx
    const strip = this.strips[voice]
    const ch = strip.channel
    const start = Math.max(when, ctx.currentTime)
    const pitch = 440 * 2 ** ((midi - 69) / 12)
    const sources: AudioScheduledSourceNode[] = []
    const mix = level(ctx, velocityTrim[voice] * velocity)
    const env = level(ctx, 0)
    mix.connect(env).connect(strip.input)

    // Each new key owns its oscillator banks and envelope. Keeping all four
    // carriers in phase avoids oscillator restarts on a shape crossfade.
    const oscillator = (hz: number, type: Wave = 'sine') => {
      const source = ctx.createOscillator()
      if (type === 'pulse') source.setPeriodicWave(this.pulse)
      else source.type = type
      source.frequency.value = Math.min(hz, ctx.sampleRate * 0.45)
      sources.push(source)
      return source
    }
    const carrier = level(ctx, 1)
    const variants = waveTypes.map(wave => {
      const osc = oscillator(pitch, wave)
      const amp = level(ctx, wave === ch.wave ? 1 : 0)
      osc.connect(amp).connect(carrier)
      return { osc, amp, wave }
    })
    const ring = (input: AudioNode, amount: number, life: number, at = start) => {
      const g = level(ctx, 0)
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(amount, at + 0.001)
      g.gain.exponentialRampToValueAtTime(0.00001, at + life)
      input.connect(g)
      return g
    }
    const contact = (hz: number, amount: number, life: number, at = start) => {
      const source = ctx.createBufferSource()
      source.buffer = this.noise
      sources.push(source)
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = Math.min(hz, ctx.sampleRate * 0.45)
      filter.Q.value = 0.65
      source.connect(filter)
      ring(filter, amount, life, at).connect(mix)
    }

    const older = [...strip.keys].filter(key => key.sounding(start))
    const previous = older[older.length - 1]
    if (older.length >= maximum[voice]) older[0].cancel(start)

    if (voice === 1) {
      // Glass resonator: a very short impulse and rapidly fading upper modes.
      contact(3200, 0.62, 0.006)
      ring(carrier, 0.64, 1.8 + ch.decay * 2.8).connect(mix)
      for (const [ratio, amount, life] of [
        [1.003, 0.33, 2.9], [2.67, 0.35, 1.45], [4.51, 0.18, 0.68], [6.82, 0.08, 0.23],
      ]) {
        if (pitch * ratio < ctx.sampleRate * 0.45) {
          ring(oscillator(pitch * ratio), amount, life * (0.55 + ch.decay)).connect(mix)
        }
      }
    } else if (voice === 2) {
      // Two-operator mobile-phone FM with a short, bright index envelope.
      const mod = ring(oscillator(pitch * 2.012), pitch * 1.85, 0.48 + ch.decay)
      const trill = level(ctx, 0)
      trill.gain.setValueAtTime(0, start + 0.14)
      trill.gain.linearRampToValueAtTime(8, start + 0.33)
      oscillator(5.3).connect(trill)
      variants.forEach(({osc}) => {
        mod.connect(osc.frequency)
        trill.connect(osc.detune)
      })
      const speaker = ctx.createBiquadFilter()
      speaker.type = 'lowpass'
      speaker.frequency.value = 3800
      carrier.connect(speaker).connect(mix)
    } else if (voice === 3) {
      const base = oscillator(pitch)
      const triangle = oscillator(pitch, 'triangle')
      const legato = previous && start - previous.start < 0.36
      for (const osc of [base, triangle, ...variants.map(v => v.osc)]) {
        osc.frequency.setValueAtTime(legato ? previous.pitch : pitch * 1.13, start)
        osc.frequency.exponentialRampToValueAtTime(pitch, start + (legato ? 0.047 : 0.032))
      }
      base.connect(level(ctx, 0.55)).connect(mix)
      triangle.connect(level(ctx, 0.13)).connect(mix)
      carrier.connect(level(ctx, 0.5)).connect(mix)
      oscillator(pitch * 2).connect(level(ctx, 0.13)).connect(mix)
    } else {
      const kick = midi === 36
      const hat = midi === 42
      const twice = midi === 46
      const hz = kick ? 145 : hat ? 6180 : twice ? 1080 : 780
      for (const {osc} of variants) {
        osc.frequency.setValueAtTime(hz, start)
        osc.frequency.exponentialRampToValueAtTime(kick ? 49 : hz * 0.72, start + 0.038)
      }
      if (kick) {
        ring(carrier, 1.41, 0.49 + ch.decay * 0.65).connect(mix)
        contact(1600, 0.17, 0.018)
      } else {
        const life = (hat ? 0.16 : 0.09) + ch.decay * 0.14
        const tap = (at: number) => {
          contact(hat ? 8300 : 2600, hat ? 0.8 : 0.72, life, at)
          ring(carrier, hat ? 0.14 : 0.66, life * 0.61, at).connect(mix)
        }
        tap(start)
        if (twice) tap(start + 0.058)
      }
    }

    const attack = [0, 0.0015, 0.009, 0.006, 0.001][voice]
    const decay = 0.018 + ch.decay ** 2 * 0.68
    const sustain = [0, 0.43, 0.47, 0.79, 0.31][voice]
    const peak = start + attack
    const param = env.gain
    param.setValueAtTime(0, start)
    param.linearRampToValueAtTime(1, peak)
    param.setTargetAtTime(sustain, peak, decay)

    const finish = (at: number, fade: number) => {
      const t = Math.max(ctx.currentTime, at)
      if (t >= end) return
      const amplitude = t >= peak ? sustain + (1 - sustain) * Math.exp((peak - t) / decay)
        : Math.max(0, (t - start) / attack)
      const value = t >= off ? offLevel * Math.exp((off - t) / tau) : amplitude
      off = t
      offLevel = value
      tau = fade / 6
      param.cancelScheduledValues(t)
      if (t < peak && t > start) param.linearRampToValueAtTime(value, t)
      else param.setValueAtTime(value, t)
      param.setTargetAtTime(0, t, tau)
      end = t + fade
      param.setValueAtTime(0, end)
      for (const source of sources) source.stop(end + 0.001)
    }
    let off = Infinity, end = Infinity, offLevel = 0, tau = 1
    let retired = Infinity
    const key: Key = {
      start, pitch,
      sounding: at => start <= at && at < end && at < retired,
      changeWave: (wave, time) => {
        for (const variant of variants) {
          smooth(variant.amp.gain, wave === variant.wave ? 1 : 0, time, 0.006)
        }
      },
      release: at => {
        if (at >= off) return
        const release = 0.025 + strip.channel.release ** 2 * [0, 2.55, 1, 0.65, 0.48][voice]
        finish(Math.max(start + attack, at), release)
      },
      cancel: at => {
        retired = Math.min(retired, at)
        finish(at, 0.012)
      },
    }
    strip.keys.add(key)
    variants[0].osc.onended = () => {
      strip.keys.delete(key)
      env.disconnect()
    }
    for (const source of sources) source.start(start)
    if (duration !== undefined) key.release(start + duration)
    else if (voice === 4 || voice === 1) key.release(start + (voice === 4 ? 0.25 : 3.5))
    // A live bass can arrive behind the scheduler's look-ahead window.
    if (voice === 3) {
      for (const other of strip.keys) {
        if (other.start > start && other.sounding(other.start)) key.cancel(other.start)
      }
    }
    return key
  }
}
