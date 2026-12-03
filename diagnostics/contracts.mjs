import assert from "node:assert/strict";
import { AudioEngine, FIXED_TEMPO, PHRASE_STEPS } from "../src/audio.js";

function score(pattern, id) {
  const engine = new AudioEngine();
  const notes = [];
  engine.context = { currentTime: 0 };
  engine.enabledVoices.add(id);
  engine.pendingPatterns[id] = pattern;
  engine.playNote = (...note) => notes.push(note);
  for (let step = 0; step < PHRASE_STEPS; step += 1) {
    engine.scheduleStep(step, step * engine.stepDuration());
  }
  return { engine, notes };
}

assert.equal(FIXED_TEMPO, 112);
assert.equal(PHRASE_STEPS, 128);
const harmony = [[4, 7, 11], [0, 4, 7], [7, 11, 2], [2, 6, 9]];
const pitchClass = (hz) => Math.round(69 + 12 * Math.log2(hz / 440)) % 12;

for (let pattern = 1; pattern <= 10; pattern += 1) {
  for (const id of [1, 2]) {
    const { engine, notes } = score(pattern, id);
    const stepDuration = engine.stepDuration();
    const groups = new Map();
    for (const [, hz, , start, length] of notes) {
      const bar = Math.floor(start / (16 * stepDuration));
      assert.ok(bar >= 0 && bar < 8);
      assert.ok(harmony[bar % 4].includes(pitchClass(hz)), "Outside current chord");
      assert.ok(hz >= 261 && length > 0 && length <= 2.5 * stepDuration);
      groups.set(start, [...(groups.get(start) || []), hz]);
    }
    assert.equal(groups.size, id === 1 ? 49 : 28);
    if (id === 2) {
      assert.ok([...groups.values()].some((group) => group.length === 3), "No Glass Air triads");
      const last = notes.at(-1);
      assert.ok(last[3] + last[4] + engine.envelopeTimes(2).release < PHRASE_STEPS * stepDuration);
    }
    const midpoint = 64 * stepDuration;
    const shape = (note, offset) => [note[1], note[2], (note[3] / stepDuration - offset).toFixed(6), note[4]];
    assert.notDeepEqual(
      notes.filter((note) => note[3] < midpoint).map((note) => shape(note, 0)),
      notes.filter((note) => note[3] >= midpoint).map((note) => shape(note, 64)),
      "Second pass must vary",
    );
  }
}

for (let drop = 1; drop <= 10; drop += 1) {
  const dropNotes = score(drop, 1).notes;
  for (let air = 1; air <= 10; air += 1) {
    const airNotes = score(air, 2).notes;
    for (const a of dropNotes) {
      for (const b of airNotes) {
        if (a[3] + a[4] <= b[3] || b[3] + b[4] <= a[3]) continue;
        assert.ok(![1, 6, 11].includes((pitchClass(a[1]) - pitchClass(b[1]) + 12) % 12), "Clashing scored interval");
      }
    }
  }
}

const { engine } = score(1, 1);
const stepDuration = engine.stepDuration();
engine.context.currentTime = PHRASE_STEPS * stepDuration;
engine.nextStepTime = (PHRASE_STEPS - 1) * stepDuration;
engine.step = PHRASE_STEPS - 1;
engine.scheduleAhead();
assert.equal(engine.step, 1);

let lateEvents = 0;
const scheduleStep = engine.scheduleStep.bind(engine);
engine.scheduleStep = (step, time) => {
  assert.ok(time >= engine.context.currentTime - 1e-6);
  lateEvents += 1;
  scheduleStep(step, time);
};
engine.context.currentTime += 12 * stepDuration;
engine.scheduleAhead();
assert.ok(lateEvents <= 1, "Stalled scheduler queued a burst of missed notes");

engine.schedulerId = 1;
engine.ready = async () => engine.context;
const before = { step: engine.step, time: engine.nextStepTime };
await engine.enableVoice(2);
engine.setParameter(2, "tempo", 144);
assert.equal(engine.stepDuration(), 60 / 144 / 4);
assert.equal(engine.params[1].tempo, engine.params[2].tempo);
assert.deepEqual({ step: engine.step, time: engine.nextStepTime }, before);
assert.equal(engine.waves[1], "sine");
assert.equal(engine.waves[2], "triangle");
assert.ok(engine.envelopeTimes(2).release > 4 * engine.envelopeTimes(1).release);

console.log("128 steps, Em–C–G–D twice, 49 Crystal Drops events, 28 Glass Air events, all 100 Pattern pairs, shared tempo and scheduler recovery passed.");
