import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { WAVE_TYPES as waves } from '../src/script.js';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'rnwave-audio-'));
const server=await createServer({server:{host:'127.0.0.1',port:5182,strictPort:true,watch:{ignored:['**/diagnostics/chrome/**']}}});await server.listen();
const log=fs.openSync(path.join(profile,'browser.log'),'w');
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--disable-gpu','--no-sandbox','--remote-debugging-port=9224',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore',log,log],windowsHide:true});
let ws;
try{
 let targets;for(let i=0;i<40;i++){try{targets=await(await fetch('http://127.0.0.1:9224/json')).json();break;}catch{await new Promise(r=>setTimeout(r,250));}}
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));
 let seq=0;const pending=new Map(),errors=[];
 ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}if(m.method==='Runtime.exceptionThrown'||(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error'))errors.push(m.params);});
 const call=(method,params={})=>new Promise(resolve=>{const id=++seq;pending.set(id,resolve);ws.send(JSON.stringify({id,method,params}));});
 await call('Runtime.enable');await call('Page.navigate',{url:process.argv.includes('--cached')?'http://127.0.0.1:5182/diagnostics/cached.html':'http://127.0.0.1:5182/diagnostics/signal.html'});
 for(let i=0;i<480;i++){
  await new Promise(r=>setTimeout(r,500));const r=await call('Runtime.evaluate',{expression:'document.querySelector("#result")?.textContent',returnByValue:true});const value=r.result?.result?.value;
  if(value?.startsWith('{')){
   const report=JSON.parse(value);report.consoleErrors=errors;fs.writeFileSync("diagnostics/render-report.json",JSON.stringify(report,null,2));
   if(!report.ok)throw Error(report.error);
   for(const id of [1,2]){
    const voices=report.results.filter(r=>r.id===id&&r.sustain===5&&!r.dry);
    assert.equal(voices.length,4);
    const levels=voices.map(r=>r.rms);
    assert.ok(Math.max(...levels)/Math.min(...levels)<1.8,'Wave levels differ by more than 5 dB');
    for(const voice of voices){
     assert.ok(voice.rms>(id===1?0.02:0.007),'Voice too quiet');
     assert.ok(id===1?voice.rms>voice.rightRms*1.2:voice.rightRms>voice.rms*1.2,'Wrong stereo pan');
    }
   }
   for(const test of report.results){assert.ok(test.rms>0.001,'Silent render');assert.ok(test.peak<0.95,'Render clips');assert.ok(test.monoRms>Math.sqrt((test.rms**2+test.rightRms**2)/2)*0.65,'Mono cancellation');}
   for(const id of [1,2])for(const wave of waves)for(const dry of [false,true]){
    const levels=[1,5,10].map(s=>report.results.find(r=>r.id===id&&r.wave===wave&&r.sustain===s&&r.dry===dry).rms);
    assert.ok(levels[0]<levels[1]&&levels[1]<levels[2],'Sustain must increase the held energy');
   }
   for(const probe of report.envelopes){assert.ok(probe.attackDifference<1e-7,'Sustain alters the attack');assert.ok(probe.levels[2].rms>probe.levels[0].rms*6,'Sustain does not change the plateau');}
   for(const id of [1,2])for(const wave of waves){
    const values=name=>report.controls.filter(c=>c.id===id&&c.wave===wave&&c.name===name);
    const attack=values('attack'),release=values('release'),cutoff=values('cutoff'),sustain=values('sustain');
    assert.ok(attack[0].early>attack[1].early&&attack[1].early>attack[2].early,'Attack does not soften onset');
    assert.ok(release[2].tail>release[1].tail&&release[1].tail>release[0].tail,'Release tail does not grow');
    assert.ok(sustain[2].held>sustain[1].held&&sustain[1].held>sustain[0].held,'Sustain plateau does not grow');
    if(wave==='sine')assert.ok(cutoff[2].held>cutoff[0].held*1.1,'Cutoff does not attenuate the sine');
    else assert.ok(cutoff[1].brightness>cutoff[0].brightness*1.02&&cutoff[2].brightness>cutoff[0].brightness*1.05&&cutoff[2].brightness>=cutoff[1].brightness*.99,'Cutoff does not open spectrum');
    assert.equal(cutoff[0].frequency,cutoff[2].frequency,'Cutoff changes pitch');
    assert.ok(Math.abs(cutoff[1].cutoff**2-cutoff[0].cutoff*cutoff[2].cutoff)<cutoff[0].cutoff*cutoff[2].cutoff*1e-6,'Cutoff is not logarithmic');
    for(const c of [...attack,...release,...cutoff,...sustain])assert.ok(c.stop>c.automation.at(-1).time,'Oscillator ends before release');
   }
   const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));
   const evaluate = async (expression) => {
    const reply = await call('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true, userGesture:true});
    if (reply.result?.exceptionDetails) throw Error(JSON.stringify(reply.result.exceptionDetails));
    return reply.result?.result?.value;
   };
   const click = async (selector) => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await pause(80);
   };
   const setRange = async (selector, value) => {
    await evaluate(`(() => {
     const input = document.querySelector(${JSON.stringify(selector)});
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${value});
     input.dispatchEvent(new Event('input', {bubbles:true}));
    })()`);
   };
   const state = () => evaluate(`(() => {
    const engine = window.testEngine;
    return {
     voices: [...engine.enabledVoices],
     drums: [...engine.enabledDrums],
     clock: engine.schedulerId,
     step: engine.step,
     contexts: window.audioContexts.length,
     running: engine.context.state
    };
   })()`);
   const meter = (ms) => evaluate(`new Promise(resolve => {
    const analyser = window.testEngine.analyser;
    const samples = new Float32Array(analyser.fftSize);
    const start = performance.now();
    let peak = 0;
    function frame() {
     analyser.getFloatTimeDomainData(samples);
     for(const sample of samples) peak = Math.max(peak, Math.abs(sample));
     if(performance.now()-start < ${ms}) requestAnimationFrame(frame);
     else resolve(peak);
    }
    requestAnimationFrame(frame);
   })`);

   await call('Page.navigate', {url:'http://127.0.0.1:5182/'});
   await pause(900);
   await evaluate(`(async () => {
    window.audioContexts = [];
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
     constructor(...args) { super(...args); window.audioContexts.push(this); }
    };
    const {AudioEngine} = await import('/src/audio.js');
    const original = AudioEngine.prototype.getContext;
    AudioEngine.prototype.getContext = function() {
     window.testEngine = this;
     return original.call(this);
    };
   })()`);

   await click('button[aria-label="Voice 1"]');
   report.crystal = { state: await state(), peak: await meter(700) };
   assert.deepEqual(report.crystal.state.voices, [1]);
   assert.ok(report.crystal.peak > .005, 'Crystal Drop is silent');

   const beforeJoin = await state();
   await click('button[aria-label="Voice 2"]');
   const afterJoin = await state();
   assert.deepEqual(afterJoin.voices, [1, 2]);
   assert.equal(afterJoin.clock, beforeJoin.clock, 'Joining the second voice restarted the clock');
   assert.ok(afterJoin.step >= beforeJoin.step);
   report.shared = {beforeJoin, afterJoin, peak: await meter(700)};
   assert.ok(report.shared.peak > .005, 'Both voices are silent');

   await click('button[aria-label="Voice 1"]');
   await pause(200);
   report.glass = { state: await state(), peak: await meter(1400) };
   assert.deepEqual(report.glass.state.voices, [2]);
   assert.ok(report.glass.peak > .005, 'Glass Air is silent');
   await click('button[aria-label="Voice 1"]');

   report.ui = [];
   for (const id of [1, 2]) {
    const panel = `.voice-panel--${id}`;
    for (const wave of waves) {
     const selector = `${panel} .wave-button--${wave}`;
     await click(selector);
     const selection = await evaluate(`({
      engine: window.testEngine.waves[${id}],
      selected: document.querySelector('${selector}').getAttribute('aria-pressed')
     })`);
     assert.deepEqual(selection, {engine:wave, selected:'true'});
     const peak = await meter(1000);
     assert.ok(peak > .0001, 'No live output after waveform change');
     report.ui.push({id, wave, peak});
    }
   }
   assert.equal((await state()).contexts, 1, 'More than one AudioContext');

   report.sliderUI = [];
   for(const id of [1, 2]) {
    for(const name of ['Volume', 'Decay', 'Tempo', 'Release']) {
     const selector = `.voice-panel--${id} input[aria-label="${name}"]`;
     const value = name === 'Tempo' ? 138 + id : .74;
     const clock = (await state()).clock;
     await setRange(selector, value);
     await pause(320);
     const actual = await evaluate(`(() => {
      const e = window.testEngine;
      return {
       value: e.params[${id}].${name.toLowerCase()},
       clock: e.schedulerId,
       tempo: e.tempo,
       fields: [...document.querySelectorAll('input[aria-label=Tempo]')].map(input => Number(input.value)),
       delay: e.buses.get(${id}).delay.delayTime.value,
       delayTarget: e.echoTime(${id})
      };
     })()`);
     assert.equal(actual.value, value);
     assert.equal(actual.clock, clock);
     if(name === 'Tempo') {
      assert.equal(actual.tempo, value);
      assert.deepEqual(actual.fields, [value, value]);
      assert.ok(Math.abs(actual.delay - actual.delayTarget) < .008, 'Delay timing did not follow tempo');
     }
     report.sliderUI.push({id, name, ...actual});
    }
   }

   const knobs = {
    Distort: ['drive', 'bus.driveWet.gain.value', 'e.driveMix(10, id).wet'],
    Sub: ['sub', 'bus.subLevel.gain.value', 'e.subGain(id, 10)'],
    Gain: ['gain', 'bus.input.gain.value', 'e.inputGain(10)'],
    Tone: ['tone', 'bus.filter.frequency.value', 'e.cutoffFrequency(id, 1)'],
    Res: ['res', 'bus.filter.Q.value', 'e.resonance(10)']
   };
   report.knobUI = [];
   for (const id of [1, 2]) {
    for (const [label, [key, measurement, target]] of Object.entries(knobs)) {
     const selector = `.voice-panel--${id} [aria-label="${label}"]`;
     const before = await evaluate(`document.querySelector('${selector}').getAttribute('aria-valuenow')`);
     await evaluate(`document.querySelector('${selector}').dispatchEvent(new KeyboardEvent('keydown', {key:'End',bubbles:true}))`);
     await pause(400);
     const actual = await evaluate(`(() => {
      const id = ${id};
      const e = window.testEngine;
      const bus = e.buses.get(id);
      const button = document.querySelector('${selector}');
      return {
       value: e.params[id].${key},
       visibleValue: button.getAttribute('aria-valuenow'),
       rotation: button.closest('.knob').querySelector('.knob__rotor').getAttribute('transform'),
       measured: ${measurement},
       expected: ${target}
      };
     })()`);
     assert.notEqual(before, '10');
     assert.equal(actual.value, 10);
     assert.equal(actual.visibleValue, '10');
     assert.ok(actual.rotation.startsWith('rotate(337 '));
     assert.ok(Math.abs(actual.measured - actual.expected) < Math.max(.002, Math.abs(actual.expected)*.01));
     report.knobUI.push({id, label, ...actual});
    }
   }

   await click('.turntable__drums');
   assert.deepEqual((await state()).drums, [0, 1, 2, 3, 4]);
   await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', {key:'2'}))`);
   await pause(120);
   assert.deepEqual((await state()).drums, [0, 2, 3, 4]);
   await click('.turntable__drums');
   assert.deepEqual((await state()).drums, []);
   await click('.turntable__play');
   assert.equal((await state()).clock, null);
   await click('.turntable__play');
   assert.equal((await state()).voices.length, 2);
   await setRange('.turntable__volume', 0);
   await pause(340);
   assert.ok(await meter(300) < .00001, 'Master fader did not mute');
   await setRange('.turntable__volume', .75);
   assert.ok(await meter(700) > .005, 'Master fader did not restore audio');

   const shot = await call('Page.captureScreenshot', {format:'png'});
   fs.writeFileSync('diagnostics/interface.png', Buffer.from(shot.result.data, 'base64'));
   await evaluate(`localStorage.setItem('rnwave.waves', JSON.stringify({1:'sine', 2:'square'}))`);
   await call('Page.reload');
   await pause(800);
   report.migration = await evaluate(`({
    saved: JSON.parse(localStorage.getItem('rnwave.waves')),
    selected: [...document.querySelectorAll('.wave-button[aria-pressed=true]')].map(button => button.textContent)
   })`);
   assert.deepEqual(report.migration, {saved:{1:'sine', 2:'pulse'}, selected:['sine','pulse']});
   await call('Page.navigate',{url:'http://127.0.0.1:5182/diagnostics/live.html'});
   for(let n=0;n<80;n++){
    await pause(250);const liveText=await evaluate(`document.querySelector('#result')?.textContent`);
    if(liveText?.startsWith('{')){report.live=JSON.parse(liveText);break;}
   }
   assert.equal(report.live?.ok,true,report.live?.error);
   for(const test of report.live.results){assert.ok(test.after>test.before*2,'Live envelope did not change');assert.ok(test.tailRms>0.001,'Live Release lost its tail');assert.ok(Math.abs(test.cutoff-test.target)<test.target*.4,'Live cutoff did not move');assert.ok(test.stop>test.timeline.at(-1).time);}
   assert.equal(report.live.switches.length,2);
   for(const test of report.live.switches){
    assert.ok(test.before<.035&&test.after>test.before+.12,'Waveform spectrum did not change on the held note');
    assert.ok(test.current.sine<.001&&test.current.sawtooth>1,'Waveform crossfade did not settle');
    assert.ok(test.maxJump<.075,'Discontinuity during the waveform crossfade');
   }
   report.consoleErrors=errors;
   fs.writeFileSync('diagnostics/report.json',JSON.stringify(report,null,2));
   if(!report.ok||errors.length)throw Error('Audio diagnostics failed');
   console.log(JSON.stringify({ok:report.ok,measurements:report.results.length,uiChecks:report.ui.length+report.sliderUI.length+report.knobUI.length,peak:Math.max(...report.results.map(test=>test.peak)),consoleErrors:errors.length}));break;
  }
  if(i===479)throw Error('Render timed out');
 }
}finally{ws?.close();chrome.kill();await server.close();}
