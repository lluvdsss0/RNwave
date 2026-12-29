import assert from 'node:assert/strict'
import { createServer } from 'vite'

// Use the same TypeScript loader as the app, without a web server or a real audio device.
const vite = await createServer({configFile:false, server:{middlewareMode:true, hmr:false}, optimizeDeps:{noDiscovery:true}})
try {
  const {initial, parseProject, voices} = await vite.ssrLoadModule('/src/model.ts')
  const {BAR, PHRASE, SONG, arrange, automation, audible, sceneAt, starterNotes} = await vite.ssrLoadModule('/src/score.ts')
  const {Transport, Clock, quantize} = await vite.ssrLoadModule('/src/transport.ts')
  assert.equal(BAR, 16)
  assert.equal(PHRASE, 64)
  assert.equal(SONG, 1344)
  const p = initial(starterNotes())
  const snapshot = JSON.stringify(p)
  assert.deepEqual(parseProject(snapshot), p)
  assert.throws(() => parseProject(JSON.stringify({...p, bpm:0})))

  const steps = (mode, seed = p.seed) => {
    const clock = new Clock()
    clock.reset(0, 0, p.bpm)
    const size = mode === 'manual' ? PHRASE : SONG
    const bars = Array.from({length:size/BAR+1}, (_, b) => arrange(p, b, mode, seed))
    const result = []
    for (let i=0; i<size; i++) {
      const t = clock.time(i)
      assert.ok(Math.abs(clock.position(t) - i) < 1e-8)
      for (const n of bars[Math.floor(i/BAR)].filter(n => n.step === i%BAR)) {
        assert.ok(n.midi >= 0 && n.midi <= 127 && n.velocity > 0 && n.velocity <= 1 && n.length > 0)
        result.push({...n, step:i})
      }
      const fx = automation(mode, i)
      for (const k of Object.keys(fx)) {
        assert.ok(fx[k] >= 0 && fx[k] <= 1)
        assert.ok(Math.abs(fx[k]-automation(mode,i+1)[k]) < .05, 'Smooth transition ' + k + ' at step ' + i)
      }
    }
    assert.deepEqual(bars.at(-1), bars[0])
    if (mode === 'auto') assert.equal(clock.time(size),180)
    return result
  }

  const sorted = notes => [...notes].sort((a,b)=>a.step-b.step || a.voice-b.voice || a.midi-b.midi)
  const manual = steps('manual')
  const auto = steps('auto')
  assert.deepEqual(sorted(manual),sorted(p.notes))
  assert.deepEqual(steps('auto'),auto)
  assert.notDeepEqual(steps('auto',p.seed+1),auto)
  assert.equal(p.notes[0].midi, auto[0].midi)
  assert.equal(auto[0].step,0)
  const sceneNames = Array.from({length:84}, (_, b) => sceneAt(b*BAR))
  assert.equal(new Set(sceneNames).size,6)
  assert.deepEqual([...new Set(sceneNames)].map(s=>sceneNames.filter(n=>n===s).length),[8,16,16,8,24,12])
  const part=(first,last)=>auto.filter(n=>n.step>=first*BAR&&n.step<last*BAR)
  assert.ok(part(40,48).every(n=>n.voice===1))
  assert.equal(part(48,56).length > part(0,8).length,true)
  assert.equal(new Set(part(48,72).map(n=>n.voice)).size,4)
  assert.ok(part(80,84).every(n=>n.voice!==4))
  assert.notDeepEqual(part(48,56).map(n=>n.midi),part(64,72).map(n=>n.midi))
  assert.equal(JSON.stringify(p),snapshot,'Never mutate the score')

  for (const id of voices) {
    for (const v of voices) p.channels[v].solo = v === id
    assert.ok(audible(p,id))
    for (let b=0;b<84;b++) {
      const notes = arrange(p,b)
      assert.ok(notes.length && notes.every(n=>n.voice===id),'Solo should stay audible on bar ' + b)
    }
    p.channels[id].muted=true
    assert.deepEqual(arrange(p,0),[])
    p.channels[id].muted=false
  }
  for(const v of voices) p.channels[v].solo=false
  for(let b=0;b<84;b++) assert.deepEqual(arrange(initial([]),b),[])
  const custom = initial([{voice:2,step:18,midi:68,velocity:.73,length:2}])
  assert.equal(arrange(custom,1)[0].midi,68)
  assert.equal(arrange(custom,2).length,0)

  const clock = new Clock()
  clock.reset(.3, 0, 112)
  const phase = clock.position(12.1)
  clock.tempo(12.1, 150)
  assert.equal(clock.position(12.1),phase)
  assert.ok(Math.abs(clock.time(phase+1)-12.2)<1e-8)
  const key = { voice:1, step:0, midi:69, length:1, velocity:.8 }
  assert.deepEqual(quantize(key,63.2,66.1),{...key,step:63,length:3})
  assert.deepEqual(quantize(key,63.9,64.1),key)
  assert.equal(quantize(key,9,180).length,64)
  // Advance a virtual audio clock. Keep no past notes and issue each attack once.
  const rec = []
  const tr = new Transport(p, event => rec.push(event), assert.fail)
  let emitted = 0
  const attacks=[]
  const mock = {state:'running',currentTime:0}
  tr.ctx = mock
  tr.synth = {
    update(){}, stop(){}, automate(){},
    trigger(voice,midi,velocity,time){
      emitted++
      attacks.push({voice,midi,velocity,time})
      return {cancel(){},release(){}}
    }
  }
  await tr.play()
  const timer = tr.timer
  await tr.play()
  assert.equal(tr.timer,timer)
  try {
    for(let i=0;i<3*SONG;i++){
      // Sample just after each attack. Compare the events sent to the audio graph
      // with the exact pitches and accents available to the disk at that step.
      mock.currentTime=tr.clock.time(i)+.0001
      tr.tick()
      const frame=tr.frame(0)
      assert.equal(Math.floor(frame.step),i%SONG)
      const visual=frame.notes.filter(n=>n.step===i%BAR)
        .map(({voice,midi,velocity})=>({voice,midi,velocity}))
      const sounding=attacks.filter(n=>n.time<=mock.currentTime)
      assert.ok(sounding.every(n=>Math.abs(n.time-tr.clock.time(i))<.001))
      assert.deepEqual(sounding.map(({voice,midi,velocity})=>({voice,midi,velocity})),visual)
      attacks.splice(0,sounding.length)
      assert.ok(tr.queued.length<=2)
    }
    assert.equal(emitted,auto.length*3)
    const before = emitted
    mock.currentTime+=12
    tr.tick()
    assert.ok(emitted-before<10,'No burst after a missed interval')
    const phase=tr.frame(0)
    tr.update({...p,bpm:140})
    assert.equal(tr.frame(0).step,phase.step)
    assert.equal(tr.frame(0).time,phase.time)
    tr.stop()
    assert.equal(tr.queued.length,0)
    assert.equal(tr.frame(0).step,0)
    tr.metronome=()=>()=>{}
    tr.toggleRecord(3)
    assert.equal(tr.frame().countIn,16)
    mock.currentTime=tr.clock.time(63)
    tr.on('a',1,60); tr.on('a',1,60); tr.on('d',1,64)
    mock.currentTime=tr.clock.time(66)
    tr.releaseAll()
    assert.deepEqual(rec.map(n=>[n.step,n.length,n.midi]),[[63,3,60],[63,3,64]])
    tr.toggleRecord()
    assert.ok(!tr.frame().recording && tr.frame().playing)
  } finally { tr.stop() }
  console.log('Passed: 64 manual steps, 1344 auto steps / 180 seconds, six scenes, seed, easing, loop, mute/solo, custom phrase, BPM phase, recording across loop.')
} finally {
  await vite.close()
}
