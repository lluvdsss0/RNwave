export const WAVE_TYPES = ["pulse", "sine", "sawtooth", "triangle"];
export const KNOB_NAMES = ["drive", "sub", "gain", "tone", "res"];
const WAVE_STORAGE_VERSION = 2;
export const KEYBOARD_NOTES = {
  a: 261.63,
  w: 277.18,
  s: 293.66,
  e: 311.13,
  d: 329.63,
  f: 349.23,
  t: 369.99,
  g: 392,
  y: 415.3,
  h: 440,
  u: 466.16,
  j: 493.88,
  k: 523.25,
};


// UI adapter for the existing React controls.
//
// This file intentionally contains no audio nodes.  It is the single bridge
// from buttons/sliders/knobs to AudioEngine, so a React re-render cannot create
// another instrument, duplicate a loop, or leave a stale callback connected.
export function createSynthController(engine) {
  const saveWaves = () => {
    try {
      globalThis.localStorage?.setItem("rnwave.waves", JSON.stringify({ ...engine.waves, version: WAVE_STORAGE_VERSION }));
    } catch { /* Storage may be disabled. */ }
  };
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem("rnwave.waves") || "{}");
    // Older builds saved their defaults on load, before any manual selection.
    const oldDefaults = !saved?.version && saved?.[1] === "triangle" &&
      ["triangle", "sawtooth"].includes(saved?.[2]);
    if (!oldDefaults) {
      for (const id of [1, 2]) {
        const wave = saved?.[id] === "square" ? "pulse" : saved?.[id];
        if (WAVE_TYPES.includes(wave)) engine.setWave(id, wave);
      }
    }
    saveWaves();
  } catch { /* Invalid old settings fall back to the instrument defaults. */ }
  return {
    engine,
    get analyser() {
      return engine.analyser;
    },
    enableVoice(id) {
      return engine.enableVoice(id);
    },
    disableVoice(id) {
      engine.disableVoice(id);
    },
    toggleVoice(id) {
      return engine.toggleVoice(id);
    },
    togglePlayback() {
      return engine.togglePlayback();
    },
    resumePlayback() {
      return engine.resumePlayback();
    },
    setEchoEnabled(enabled) {
      engine.setEchoEnabled(enabled);
    },
    startNote(id, frequency) {
      return engine.startNote(id, frequency);
    },
    stopAll() {
      engine.stopAll();
    },
    setWave(id, type) {
      engine.setWave(id, type);
      saveWaves();
    },
    setParameter(id, name, value) {
      engine.setParameter(id, name, value);
    },
    setMasterVolume(value) {
      engine.setMasterVolume(value);
    },
    onStep(listener) {
      return engine.onStep(listener);
    },
    dispose() {
      engine.dispose();
    },
  };
}
