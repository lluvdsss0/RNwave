// Exercise the actual stereo graph in Chromium. Offline rendering avoids
// depending on the machine's audio driver or a real-time test clock.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: 'chrome' })
let server
try {
  server = await createServer({
    configFile: false, logLevel: 'error', appType: 'custom',
    server: { host: '127.0.0.1', port: 0, hmr: false },
  })
  server.middlewares.use('/test-audio', (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>RNwave audio test</title>')
  })
  await server.listen()
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'test-audio')
  const result = await page.evaluate(async () => {
    const { Synth } = await import('/src/synth.ts')
    const { initial } = await import('/src/model.ts')
    const { starterNotes, arrange, automation, stepSeconds } = await import('/src/score.ts')
    const rate = 44100
    const render = async (seconds, setUp, schedule, onPause) => {
      const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate)
      const engine = new Synth(ctx)
      const p = initial(starterNotes())
      setUp(p)
      engine.update(p)
      schedule(engine, p)
      const paused = onPause && ctx.suspend(.16)
      const rendering = ctx.startRendering()
      if (paused) {
        await paused
        onPause(engine, p)
        await ctx.resume()
      }
      const buffer = await rendering
      engine.dispose()
      return [buffer.getChannelData(0), buffer.getChannelData(1)]
    }
    const peak = (stereo, from = 0, to = Infinity) => {
      let high = 0
      for (const track of stereo) {
        for (let i = Math.floor(from * rate); i < Math.min(to * rate, track.length); i++) {
          high = Math.max(high, Math.abs(track[i]))
        }
      }
      return high
    }
    const voices = []
    for (const [id, midi] of [[1,69],[2,69],[3,45],[4,36],[4,38],[4,42],[4,46]]) {
      const data = await render(.4, p => { p.channels[id].solo = true }, synth => {
        synth.trigger(id, midi, .8, .03, .15)
      })
      voices.push(peak(data))
    }

    const mute = await render(.6, p => {
      p.channels[1].muted = p.channels[1].solo = true
    }, synth => {
      synth.trigger(1, 69, 1, .02, .2)
      synth.trigger(2, 69, 1, .03, .2)
    })
    const cancelled = await render(.7, () => {}, synth => {
      const future = synth.trigger(1, 72, .9, .13, .15)
      future.cancel(.02)
    })
    const release = await render(.9, p => { p.echo = false }, synth => {
      const key = synth.trigger(2, 65, .8, .05)
      key.release(.31)
    })
    const stopped = await render(1.5, p => { p.channels[1].echo = 1 }, synth => {
      synth.trigger(1, 69, 1, .025, .75)
      synth.trigger(2, 69, 1, .08, 1.3)
      synth.trigger(1, 69, 1, .51, .3)
    }, synth => synth.stop())
    // Control changes must affect actual PCM, including a held oscillator.
    const note = synth => synth.trigger(1, 69, .85, .035, .17)
    const baseline = await render(.6, () => {}, note)
    const changes = {}
    for (const setting of ['volume','decay','filter','release','res','tone','gain','drive','echo','wave']) {
      const edited = await render(.6, p => {
        if (setting !== 'wave') p.channels[1][setting] = .94
      }, note, setting === 'wave' ? (synth, p) => {
        p.channels[1].wave = 'pulse'
        synth.update(p)
      } : undefined)
      changes[setting] = peak([edited[0].map((x, i) => x - baseline[0][i])])
    }
    const stress = await render(.75, p => {
      p.master = 1
      for (const channel of Object.values(p.channels)) {
        for (const control of ['gain','res','volume','drive','filter','tone']) channel[control] = 1
      }
    }, synth => {
      for (let i = 0; i < 10; i++) {
        synth.trigger(1, 60 + i, 1, .05, .3)
        synth.trigger(2, 67 + i, 1, .05, .4)
      }
      synth.trigger(3, 40, 1, .05, .3)
      synth.trigger(4, 36, 1, .05, .12)
    })
    const phrase = await render(9, () => {}, (synth, p) => {
      const step = stepSeconds(p.bpm)
      for (let bar = 0; bar < 4; bar++) {
        for (let i = 0; i < 16; i++) {
          const fx = automation('auto', (64 + bar) * 16 + i)
          synth.automate(.02 + step * (16 * bar + i), fx.cutoff, fx.bass, fx.echo)
        }
        for (const n of arrange(p, 64 + bar)) {
          synth.trigger(n.voice, n.midi, n.velocity, .02 + step * (16 * bar + n.step), step * n.length)
        }
      }
    })
    return {
      voices, mutedPeak: peak(mute), cancelledPeak: peak(cancelled), afterStop: peak(stopped, .21),
      controls: changes,
      held: peak(release, .18, .30), released: peak(release, .70),
      phrasePeak: peak(phrase), stressPeak: peak(stress),
    }
  })
  assert.ok(result.voices.every(x => x > .001 && x < 1), JSON.stringify(result.voices))
  assert.ok(result.mutedPeak < 1e-5, 'Mute must override Solo and suppress all FX returns')
  assert.ok(result.cancelledPeak < 1e-5, 'Cancelled future events should be silent')
  assert.ok(result.afterStop < 1e-5, 'Stop should clear delayed returns and future notes')
  for (const [param, delta] of Object.entries(result.controls))
    assert.ok(delta > .0001, param + ' did not affect PCM output')
  assert.ok(result.held > .005 && result.released < 1e-5, 'Check manual release')
  assert.ok(result.phrasePeak > .05 && result.phrasePeak < 1, 'Check mixed peak')
  assert.ok(result.stressPeak > .1 && result.stressPeak < 1, 'Check limiter under load')
  console.log('Offline Web Audio checks passed', result)
} finally {
  await server?.close()
  await browser.close()
}
