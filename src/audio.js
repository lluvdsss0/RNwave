// The two voices share a sixteenth-note clock and can join a phrase in progress.
export const FIXED_TEMPO = 112;
export const MIN_TEMPO = 64;
export const MAX_TEMPO = 168;
export const DEFAULT_MASTER_VOLUME = 0.75;
const STEPS_PER_BAR = 16;
const BARS_PER_PHRASE = 8;
export const PHRASE_STEPS = STEPS_PER_BAR * BARS_PER_PHRASE;
const LOOK_AHEAD_SECONDS = 0.12;
const SCHEDULER_INTERVAL_MS = 25;
const RESUME_TIMEOUT_MS = 1800;
const TAIL_CURVE = [[0.22, 0.49], [0.52, 0.17], [0.80, 0.034], [1, 0]];

// Em–C–G–D, два прохода. Ноты записаны в звучащем регистре.
const dropChords = [
  { root: "E4", fifth: "B4", third: "G4", octave: "E5", approach: "D5" },
  { root: "C5", fifth: "G4", third: "E5", octave: "C6", approach: "B4" },
  { root: "G4", fifth: "D5", third: "B4", octave: "G5", approach: "A4" },
  { root: "D5", fifth: "A4", third: "F#5", octave: "D6", approach: "F#4" },
];
const airChords = [
  { open: ["E4","B4"], third: ["G4"], color: ["E4","G4","B4"], answer: ["B4"], lead: ["E4"], turn: ["G4"] },
  { open: ["C4","G4"], third: ["E4"], color: ["C4","E4","G4"], answer: ["G4"], lead: ["C4"], turn: ["E4"] },
  { open: ["G4","D5"], third: ["B4"], color: ["G4","B4","D5"], answer: ["D5"], lead: ["G4"], turn: ["B4"] },
  { open: ["D4","A4"], third: ["F#4"], color: ["D4","F#4","A4"], answer: ["A4"], lead: ["D4"], turn: ["F#4"] },
];
const DROP_HARMONY = [...dropChords, ...dropChords];
const AIR_HARMONY = [...airChords, ...airChords];
// Событие: [шаг 0..15, имя ноты/созвучия, длина в шестнадцатых, акцент 0..1].
// Рисунок Crystal Drops опирается на тонику и квинту, с синкопами на 3 и 11.
const DROP_BARS = [
  [[0,"root",2.5,.96],[3,"root",.75,.7],[6,"fifth",1,.8],[8,"root",2.5,.94],[11,"fifth",.75,.72],[14,"root",1,.84]],
  [[0,"root",2.5,.95],[3,"root",.75,.7],[6,"fifth",1,.79],[8,"root",2.5,.93],[11,"fifth",.75,.72],[14,"root",1,.83]],
  [[0,"root",2.5,.96],[3,"root",.75,.7],[6,"fifth",1,.8],[8,"root",2.5,.94],[11,"fifth",.75,.72],[14,"root",1,.84]],
  [[0,"root",2.5,.95],[3,"root",.75,.71],[6,"fifth",1,.8],[8,"root",2.5,.93],[11,"fifth",.75,.73],[14,"root",1,.83]],
  [[0,"root",2.5,.97],[3,"root",.75,.71],[6,"fifth",1,.82],[8,"root",2.5,.94],[11,"octave",.75,.75],[14,"variation",1,.84]],
  [[0,"root",2.5,.96],[3,"root",.75,.7],[6,"fifth",1,.8],[8,"root",2.5,.94],[11,"fifth",.75,.74],[14,"variation",1,.83]],
  [[0,"root",2.5,.97],[3,"root",.75,.71],[6,"fifth",1,.82],[8,"root",2.5,.95],[11,"octave",.75,.75],[14,"variation",1,.85]],
  [[0,"root",2.5,.96],[3,"root",.75,.71],[6,"fifth",1,.81],[8,"root",2.5,.94],[11,"third",.75,.75],[13,"fifth",.75,.77],[15,"approach",.65,.74]],
];
// Узнаваемый ответ «квинта — терция — тоника»: акцент на 4, короткая нота на
// 5.5, разрешение на 12. Второй проход добавляет трезвучия и маленькую реплику.
const AIR_BARS = [
  [[4,"open",1.1,.7],[5.5,"third",.6,.59],[12,"lead",1.25,.65]],
  [[4,"open",1.1,.69],[5.5,"third",.6,.58],[12,"lead",1.25,.64]],
  [[4,"open",1.1,.7],[5.5,"third",.6,.6],[12,"lead",1.25,.66]],
  [[4,"open",1.1,.69],[5.5,"third",.6,.59],[12,"lead",1.25,.64]],
  [[4,"color",1.1,.72],[5.5,"third",.6,.6],[10.75,"answer",.65,.62],[12,"variation",1.1,.66]],
  [[4,"open",1.1,.7],[5.5,"third",.6,.59],[10.75,"answer",.65,.61],[12,"variation",1.1,.65]],
  [[4,"color",1.1,.73],[5.5,"third",.6,.61],[10.75,"answer",.65,.63],[12,"variation",1.1,.67]],
  [[4,"open",1.1,.7],[5.5,"third",.6,.59],[10.75,"answer",.55,.61],[12,"lead",.75,.62]],
];
// Pattern 1..10 выбирает окраску событий variation; случайных нот нет.
const PATTERN_COLORS = [
  ["octave","lead"],["fifth","third"],["root","answer"],["octave","open"],
  ["fifth","color"],["root","lead"],["octave","third"],["fifth","answer"],
  ["root","open"],["octave","color"],
];

const VOICE_TONE = {
  1: {
    peak: 0.86,
    glide: { cents: 22, time: 0.028 },
    partials: [
      { wave: "sine", ratio: 2, level: 0.083, decay: 0.9 },
      { wave: "sine", ratio: 2.735, level: 0.12, attack: 0.72, decay: 0.63, transient: true },
      { wave: "sine", ratio: 4.12, level: 0.040, attack: 0.95, decay: 0.39, transient: true },
    ],
    sub: 0.26,
    output: 1.08,
    cutoffMin: 215,
    cutoffMax: 7600,
    lowCut: 76,
    pan: -0.20,
    chorus: { rate: 0.21, depth: 0.0007, mix: 0.030, pan: 0.20 },
    echo: { beats: 0.5, mix: 0.13, feedback: 0.22, cutoff: 3600, pan: 0.42 },
  },
  2: {
    peak: 0.69,
    partials: [
      { wave: "sine", ratio: 1, detune: -7, level: 0.18 },
      { wave: "triangle", ratio: 1, detune: 8, level: 0.13 },
      { wave: "sine", ratio: 2, detune: 4, level: 0.11, attack: 1.25, decay: 1.12 },
      { wave: "sine", ratio: 3, detune: -5, level: 0.036, attack: 1.43, decay: 1.2 },
    ],
    sub: 0.21,
    output: 1.08,
    cutoffMin: 175,
    cutoffMax: 7100,
    lowCut: 82,
    pan: 0.20,
    chorus: { rate: 0.29, depth: 0.0026, mix: 0.24, pan: -0.37 },
    echo: { beats: 0.75, mix: 0.25, feedback: 0.31, cutoff: 3200, pan: -0.49 },
  },
};

const WAVE_GAIN = {
  sine: 1,
  triangle: 1.14,
  sawtooth: 1.10,
  pulse: 0.94,
  square: 0.78,
};
const VOICE_IDS = [1, 2];

function clamp01(value) {
  return Math.min(1, Math.max(0, Number(value) || 0));
}

function clamp10(value) {
  return Math.min(10, Math.max(1, Math.round(Number(value) || 1)));
}

function normalized10(value) {
  return (clamp10(value) - 1) / 9;
}

function audioContextConstructor() {
  return globalThis.AudioContext || globalThis.webkitAudioContext;
}

function outputPan(context, position) {
  if (typeof context.createStereoPanner !== "function" || context.destination.maxChannelCount === 1) {
    return context.createGain();
  }
  const pan = context.createStereoPanner();
  pan.pan.value = position;
  return pan;
}

/**
 * One Web Audio graph for the whole instrument.
 *
 * This file owns the composition, transport, note envelopes, synthesis, voice
 * effects and panning. Keeping those responsibilities here prevents
 * UI renders from creating a second instrument or a second clock.
 */
export class AudioEngine {
  constructor() {
    this.context = null;
    this.masterOutput = null;
    this.masterVolume = DEFAULT_MASTER_VOLUME;
    this.echoEnabled = true;
    this.analyserNode = null;
    this.buses = new Map();
    this.params = { 1: this.defaults(1), 2: this.defaults(2) };
    this.waves = { 1: "sine", 2: "triangle" };
    this.tempo = FIXED_TEMPO;
    this.enabledVoices = new Set();
    this.stoppedVoices = null;
    this.schedulerId = null;
    this.nextStepTime = 0;
    this.step = 0;
    this.activePatterns = { 1: 1, 2: 1 };
    this.pendingPatterns = { 1: 1, 2: 1 };
    this.stepListeners = new Set();
    this.pulseWave = null;
    this.activeNotes = new Set();
  }

  get analyser() {
    return this.analyserNode;
  }

  onStep(listener) {
    this.stepListeners.add(listener);
    return () => {
      this.stepListeners.delete(listener);
    };
  }

  async enableVoice(id) {
    await this.ready();
    this.openVoice(id);
    this.ensureTransport();
  }

  openVoice(id) {
    if (this.enabledVoices.has(id)) return;
    this.enabledVoices.add(id);
    const bus = this.buses.get(id);
    if (!bus) return;
    const now = this.context.currentTime;
    bus.gate.gain.setTargetAtTime(1, now, 0.012);

    // The first Glass Air phrase waits four steps. Give the player a soft note
    // in the current chord while the transport keeps its original phrasing.
    const joining = this.schedulerId !== null;
    if (id === 2 || joining) {
      const queued = Math.max(0, Math.ceil((this.nextStepTime - now) / this.stepDuration()) - 1);
      const step = joining ? (this.step - queued + PHRASE_STEPS) % PHRASE_STEPS : 0;
      const bar = Math.floor(step / STEPS_PER_BAR);
      const note = id === 1 ? DROP_HARMONY[bar].root : AIR_HARMONY[bar].lead[0];
      this.playNote(id, this.frequency(note), id === 1 ? 0.54 : 0.68, now + 0.014,
        this.stepDuration() * (id === 1 ? 0.6 : 1.4));
    }
  }

  disableVoice(id) {
    this.enabledVoices.delete(id);
    this.muteVoice(id);
    this.stopIfIdle();
  }

  muteVoice(id) {
    const bus = this.buses.get(id);
    if (!bus || this.context.state === "closed") return;
    const now = this.context.currentTime;
    bus.gate.gain.setTargetAtTime(0, now, 0.018);
    for (const note of this.activeNotes) {
      if (note.id === id && note.start > now) {
        note.stop = now;
        note.oscillators.forEach((oscillator) => oscillator.stop(now));
      }
    }
  }

  async toggleVoice(id) {
    if (this.enabledVoices.has(id)) this.disableVoice(id);
    else await this.enableVoice(id);
  }

  async togglePlayback() {
    if (this.enabledVoices.size) {
      this.stoppedVoices = [...this.enabledVoices];
      this.stopAll();
      return;
    }
    await this.ready();
    (this.stoppedVoices ?? VOICE_IDS).forEach((id) => this.openVoice(id));
    this.ensureTransport();
  }

  get playbackInterrupted() {
    return this.enabledVoices.size > 0 && this.context?.state !== "running";
  }

  async resumePlayback() {
    if (this.playbackInterrupted) await this.ready();
  }

  setEchoEnabled(enabled) {
    this.echoEnabled = enabled;
    for (const [id, bus] of this.buses) {
      bus.delayReturn.gain.setTargetAtTime(enabled ? VOICE_TONE[id].echo.mix : 0, this.context.currentTime, 0.03);
    }
  }

  async startNote(_id, frequency) {
    const context = await this.ready();
    const voices = this.enabledVoices.size ? [...this.enabledVoices] : [1];
    const velocity = 0.9 / Math.sqrt(voices.length);
    for (const id of voices) {
      this.buses.get(id).gate.gain.setTargetAtTime(1, context.currentTime, 0.012);
      this.playNote(id, frequency, velocity, context.currentTime + 0.01, this.duration("8n"));
    }
  }

  stopAll() {
    this.enabledVoices.clear();
    VOICE_IDS.forEach((id) => this.muteVoice(id));
    this.stopIfIdle();
  }

  dispose() {
    this.stopAll();
    if (this.context && this.context.state !== "closed") void this.context.close().catch(() => {});
    this.context = null;
    this.masterOutput = null;
    this.buses.clear();
    this.activeNotes.clear();
    this.pulseWave = null;
    this.analyserNode = null;
  }

  setWave(id, type) {
    if (!Object.prototype.hasOwnProperty.call(WAVE_GAIN, type) || this.waves[id] === type) return;
    this.waves[id] = type;
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const note of this.activeNotes) {
      if (note.id !== id || now >= note.stop) continue;
      for (const [wave, gain] of Object.entries(note.waveGains)) {
        gain.gain.setTargetAtTime(wave === type ? WAVE_GAIN[wave] : 0, now, 0.005);
      }
    }
  }

  setMasterVolume(value) {
    this.masterVolume = clamp01(value);
    this.masterOutput?.gain.setTargetAtTime(this.masterVolume, this.context.currentTime, 0.025);
  }

  setParameter(id, name, value) {
    const parameters = this.params[id];
    if (!parameters || !Object.prototype.hasOwnProperty.call(parameters, name) || !Number.isFinite(Number(value))) return;
    if (name === "tempo") {
      this.setTempo(value);
      return;
    }

    const stepped = ["drive", "sub", "gain", "tone", "res", "sustain", "punch", "pattern"].includes(name);
    const numericValue = stepped ? clamp10(value) : clamp01(value);
    parameters[name] = numericValue;
    if (name === "tone") parameters.cutoff = normalized10(numericValue);
    if (name === "cutoff") parameters.tone = clamp10(1 + numericValue * 9);

    // Pattern is musical state. It commits on a quarter-note
    // boundary in scheduleStep(), never by restarting the shared transport.
    if (name === "pattern") {
      this.pendingPatterns[id] = clamp10(numericValue);
      return;
    }

    const bus = this.buses.get(id);
    if (!bus || !this.context) return;
    const now = this.context.currentTime;
    if (["attack", "decay", "sustain", "release"].includes(name)) {
      this.activeNotes.forEach((note) => {
        if (note.id === id && now < note.stop) this.automateNote(note, now);
      });
    }

    if (name === "volume") {
      bus.output.gain.setTargetAtTime(this.outputGain(id, numericValue), now, 0.035);
    }
    if (name === "tone" || name === "cutoff") {
      bus.filter.frequency.setTargetAtTime(this.cutoffFrequency(id, parameters.cutoff), now, 0.035);
    }
    if (name === "res") {
      bus.filter.Q.setTargetAtTime(this.resonance(numericValue), now, 0.035);
    }
    if (name === "gain") {
      bus.input.gain.setTargetAtTime(this.inputGain(numericValue), now, 0.025);
    }
    if (name === "drive") {
      const mix = this.driveMix(numericValue, id);
      bus.driveInput.gain.setTargetAtTime(this.driveAmount(numericValue, id), now, 0.045);
      bus.driveDry.gain.setTargetAtTime(mix.dry, now, 0.045);
      bus.driveWet.gain.setTargetAtTime(mix.wet, now, 0.045);
    }
    if (name === "sub") {
      bus.subLevel.gain.setTargetAtTime(this.subGain(id, numericValue), now, 0.035);
    }
    if (name === "punch") {
      bus.punchControl.gain.setTargetAtTime(this.punchGain(numericValue), now, 0.025);
    }
  }

  setTempo(value) {
    this.tempo = Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(Number(value))));
    for (const id of VOICE_IDS) {
      this.params[id].tempo = this.tempo;
      this.buses.get(id)?.delay.delayTime.setTargetAtTime(this.echoTime(id), this.context.currentTime, 0.08);
    }
  }

  async ready() {
    const context = this.getContext();
    if (context.state === "running") return context;
    let timeout;
    try {
      await Promise.race([
        context.resume(),
        new Promise((_, reject) => {
          timeout = globalThis.setTimeout(() => reject(new Error("Audio is paused. Tap a voice or Play to try again.")),
            RESUME_TIMEOUT_MS);
        }),
      ]);
      if (context.state !== "running" || context !== this.context) {
        throw new Error("Audio is paused. Tap a voice or Play to try again.");
      }
      return context;
    } finally {
      globalThis.clearTimeout(timeout);
    }
  }

  getContext() {
    if (this.context?.state === "closed") this.dispose();
    if (this.context) return this.context;
    const Context = audioContextConstructor();
    if (!Context) throw new Error("Web Audio API is not available in this browser.");

    const context = new Context({ latencyHint: "interactive" });
    try {
      this.connectOutput(context);
    } catch (error) {
      if (typeof context.close === "function") void context.close().catch(() => {});
      throw error;
    }
    return context;
  }

  connectOutput(context) {
    const masterInput = context.createGain();
    const master = context.createDynamicsCompressor();
    const safety = context.createWaveShaper();
    const masterOutput = context.createGain();
    const analyser = context.createAnalyser();

    masterInput.gain.value = 0.84;
    master.threshold.value = -8;
    master.knee.value = 11;
    master.ratio.value = 4;
    master.attack.value = 0.003;
    master.release.value = 0.18;

    masterInput.connect(master);
    // Мягкий предохранитель: до 0.75 сигнал не меняется, выше колено
    // плавно ограничивает пики. Это защита суммы, а не источник перегруза.
    const safetyCurve = new Float32Array(4097);
    for (let i = 0; i < safetyCurve.length; i += 1) {
      const x = i * 2 / (safetyCurve.length - 1) - 1;
      const magnitude = Math.abs(x);
      safetyCurve[i] = Math.sign(x) * (magnitude <= 0.75
        ? magnitude : 0.75 + 0.2 * Math.tanh((magnitude - 0.75) / 0.2));
    }
    safety.curve = safetyCurve;
    safety.oversample = "4x";
    master.connect(safety);
    safety.connect(masterOutput);
    masterOutput.gain.value = this.masterVolume;
    masterOutput.connect(analyser);
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    // Publish the context only after both voice buses and the output are ready.
    const buses = new Map(VOICE_IDS.map((id) => [id, this.createBus(id, context, masterInput)]));
    analyser.connect(context.destination);
    this.context = context;
    this.masterOutput = masterOutput;
    this.analyserNode = analyser;
    this.buses = buses;
  }

  createBus(id, context, masterInput) {
    // Voice gain feeds both the clean and saturated paths. Tone and Res
    // shape the combined signal, including the chorus and echo returns.
    const tone = VOICE_TONE[id];
    const params = this.params[id];
    const input = context.createGain();
    const lowCut = context.createBiquadFilter();
    const subInput = context.createGain();
    const subLevel = context.createGain();
    const subFilter = context.createBiquadFilter();
    const drive = context.createWaveShaper();
    const driveInput = context.createGain();
    const driveDry = context.createGain();
    const driveWet = context.createGain();
    const punchControl = context.createGain();
    const filter = context.createBiquadFilter();
    const effectsInput = context.createGain();
    const chorusSend = context.createGain();
    const chorusDelay = context.createDelay(0.1);
    const chorusReturn = context.createGain();
    const chorusPan = outputPan(context, tone.chorus.pan);
    const chorusLfo = context.createOscillator();
    const chorusDepth = context.createGain();
    const delaySend = context.createGain();
    const delay = context.createDelay(1);
    const echoFilter = context.createBiquadFilter();
    const delayFeedback = context.createGain();
    const delayReturn = context.createGain();
    const echoPan = outputPan(context, tone.echo.pan);
    const output = context.createGain();
    const gate = context.createGain();
    const panner = outputPan(context, tone.pan);

    input.gain.value = this.inputGain(params.gain);
    lowCut.type = "highpass";
    lowCut.frequency.value = tone.lowCut;
    lowCut.Q.value = 0.5;
    subLevel.gain.value = this.subGain(id, params.sub);
    subFilter.type = "lowpass";
    subFilter.frequency.value = id === 1 ? 500 : 400;
    subFilter.Q.value = 0.35;
    drive.oversample = "4x";
    // Automate input gain instead of abruptly replacing the transfer curve.
    drive.curve = this.driveCurve(6);
    driveInput.gain.value = this.driveAmount(params.drive, id);
    const mix = this.driveMix(params.drive, id);
    driveDry.gain.value = mix.dry;
    driveWet.gain.value = mix.wet;
    punchControl.gain.value = this.punchGain(params.punch);
    filter.type = "lowpass";
    filter.frequency.value = this.cutoffFrequency(id, params.cutoff);
    filter.Q.value = this.resonance(params.res);

    input.connect(lowCut);
    lowCut.connect(driveDry);
    driveDry.connect(effectsInput);
    lowCut.connect(driveInput);
    driveInput.connect(drive);
    drive.connect(driveWet);
    driveWet.connect(effectsInput);
    effectsInput.connect(panner);
    panner.connect(filter);
    filter.connect(output);
    punchControl.connect(input);

    chorusSend.gain.value = tone.chorus.mix;
    chorusDelay.delayTime.value = 0.018;
    chorusReturn.gain.value = 0.65;
    chorusLfo.frequency.value = tone.chorus.rate;
    chorusDepth.gain.value = tone.chorus.depth;
    effectsInput.connect(chorusSend);
    chorusSend.connect(chorusDelay);
    chorusDelay.connect(chorusReturn);
    chorusReturn.connect(chorusPan);
    chorusPan.connect(filter);
    chorusLfo.connect(chorusDepth);
    chorusDepth.connect(chorusDelay.delayTime);
    chorusLfo.start();

    delaySend.gain.value = 1;
    delay.delayTime.value = this.echoTime(id);
    delayFeedback.gain.value = tone.echo.feedback;
    delayReturn.gain.value = this.echoEnabled ? tone.echo.mix : 0;
    echoFilter.type = "lowpass";
    echoFilter.frequency.value = tone.echo.cutoff;
    effectsInput.connect(delaySend);
    delaySend.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    echoFilter.connect(delayReturn);
    delayReturn.connect(echoPan);
    echoPan.connect(filter);

    subInput.connect(subLevel);
    subLevel.connect(subFilter);
    subFilter.connect(input);

    output.gain.value = this.outputGain(id, params.volume);
    gate.gain.value = 0;
    output.connect(gate);
    gate.connect(masterInput);

    return {
      input,
      lowCut,
      subInput,
      subLevel,
      drive,
      driveInput,
      driveDry,
      driveWet,
      punchControl,
      filter,
      chorusSend,
      delaySend,
      delay,
      delayReturn,
      output,
      gate,
    };
  }

  ensureTransport() {
    if (!this.context || this.schedulerId !== null) return;
    this.nextStepTime = this.context.currentTime + 0.04;
    this.schedulerId = globalThis.setInterval(() => this.scheduleAhead(), SCHEDULER_INTERVAL_MS);
    this.scheduleAhead();
  }

  scheduleAhead() {
    if (!this.context) return;
    const now = this.context.currentTime;
    const stepDuration = this.stepDuration();
    const lateBy = now - this.nextStepTime;
    if (lateBy > LOOK_AHEAD_SECONDS) {
      // Advance the score after a stalled tab instead of playing missed notes
      // all at once on the current audio frame.
      const missed = Math.ceil(lateBy / stepDuration - 1e-8);
      this.step = (this.step + missed) % PHRASE_STEPS;
      this.nextStepTime += missed * stepDuration;
    }
    const horizon = now + LOOK_AHEAD_SECONDS;
    while (this.nextStepTime < horizon) {
      const currentStep = this.step;
      this.scheduleStep(currentStep, this.nextStepTime);
      this.step = (currentStep + 1) % PHRASE_STEPS;
      this.nextStepTime += stepDuration;
    }
  }

  scheduleStep(currentStep, time) {
    // Pattern changes commit on the shared quarter-note boundary.
    if (currentStep % 4 === 0) {
      VOICE_IDS.forEach((id) => {
        this.activePatterns[id] = this.pendingPatterns[id];
      });
    }

    const barIndex = Math.floor(currentStep / STEPS_PER_BAR);
    const stepInBar = currentStep % STEPS_PER_BAR;
    this.enabledVoices.forEach((id) => {
      const drop = id === 1;
      const harmony = (drop ? DROP_HARMONY : AIR_HARMONY)[barIndex];
      const events = (drop ? DROP_BARS : AIR_BARS)[barIndex];
      const color = PATTERN_COLORS[this.activePatterns[id] - 1][drop ? 0 : 1];
      events.forEach(([step, tone, length, velocity]) => {
        if (Math.floor(step) !== stepInBar) return;
        // Полушаговые ответы используют тот же шестнадцатый clock, без второго таймера.
        const hitTime = time + (step % 1) * this.stepDuration();
        const pitches = harmony[tone === "variation" ? color : tone];
        const notes = Array.isArray(pitches) ? pitches : [pitches];
        // Созвучия звучат одновременно; компенсация числа нот сохраняет запас.
        notes.forEach((note) => this.playNote(id, this.frequency(note),
          velocity / Math.sqrt(notes.length), hitTime, length * this.stepDuration()));
      });
    });

    if (!this.stepListeners.size) return;
    const delay = Math.max(0, (time - this.context.currentTime) * 1000);
    const clock = this.schedulerId;
    globalThis.setTimeout(() => {
      if (clock !== null && this.schedulerId === clock) {
        this.stepListeners.forEach((listener) => listener(currentStep));
      }
    }, delay);
  }

  stopIfIdle() {
    if (this.enabledVoices.size) return;
    if (this.schedulerId !== null) globalThis.clearInterval(this.schedulerId);
    this.schedulerId = null;
    this.nextStepTime = 0;
    this.step = 0;
  }

  envelopeTimes(id) {
    // Attack не обрезается длиной ноты: длинная атака может не дойти до пика
    // перед отпусканием. Release всегда начинается с реально достигнутого уровня.
    const p = this.params[id];
    return {
      attack: 0.003 + 0.45 * clamp01(p.attack) ** 2,
      decay: 0.022 + 0.56 * clamp01(p.decay) ** 2,
      release: 0.018 + 1.18 * clamp01(p.release) ** 2,
    };
  }

  timelineValue(points, time) {
    if (time <= points[0].time) return points[0].value;
    for (let i = 1; i < points.length; i += 1) {
      if (time <= points[i].time) {
        const a = points[i - 1], b = points[i];
        return a.value + (b.value - a.value) * (time - a.time) / (b.time - a.time);
      }
    }
    return points[points.length - 1].value;
  }

  automateNote(note, now) {
    // Один непротиворечивый график GainNode для каждой составляющей.
    // При движении ручки удерживаем текущую амплитуду и меняем будущие точки.
    const settings = this.envelopeTimes(note.id);
    const from = Math.max(note.start, now);
    const releaseEnd = Math.max(note.noteEnd + settings.release, from + 0.012);
    const sustain = this.sustainLevel(this.params[note.id].sustain);
    note.parts.forEach((part) => {
      const attackEnd = note.start + settings.attack * (part.envelope.attack ?? 1);
      const decay = settings.decay * (part.envelope.decay ?? 1);
      const held = part.envelope.transient ? 0 : sustain * part.peak;
      const body = [
        { time: note.start, value: 0 },
        { time: attackEnd, value: part.peak },
        ...TAIL_CURVE.map(([progress, level]) => ({
          time: attackEnd + decay * progress,
          value: held + (part.peak - held) * level,
        })),
      ];
      const current = part.timeline ? this.timelineValue(part.timeline, from) : 0;
      const releaseStart = Math.max(note.noteEnd, from);
      const releaseLevel = from < note.noteEnd ? this.timelineValue(body, note.noteEnd) : current;
      const points = [
        ...body.filter((point) => point.time < note.noteEnd),
        { time: releaseStart, value: releaseLevel },
        ...TAIL_CURVE.map(([progress, level]) => ({
          time: releaseStart + (releaseEnd - releaseStart) * progress,
          value: releaseLevel * level,
        })),
      ];
      let future = points.filter((point) => point.time > from);
      if (part.timeline && from > attackEnd && from + 0.025 < note.noteEnd) {
        future = [{ time: from + 0.025, value: this.timelineValue(body, from + 0.025) },
          ...future.filter((point) => point.time > from + 0.025)];
      }
      // Cancel the previous schedule before writing one continuous envelope.
      if (part.gain.gain.cancelAndHoldAtTime) part.gain.gain.cancelAndHoldAtTime(from);
      else part.gain.gain.cancelScheduledValues(from);
      part.gain.gain.setValueAtTime(current, from);
      future.forEach((point) => part.gain.gain.linearRampToValueAtTime(point.value, point.time));
      part.timeline = [{time:from,value:current}, ...future];
    });
    note.stop = releaseEnd + 0.02;
    note.oscillators.forEach((osc) => osc.stop(note.stop));
  }

  playNote(id, frequency, velocity, time, duration) {
    const context = this.context, bus = this.buses.get(id);
    if (!context || !bus) return;
    const selected = this.waves[id];
    const tone = VOICE_TONE[id];
    const start = Math.max(time, context.currentTime + 0.001);
    const peak = velocity * tone.peak;
    const oscillators = [];
    const waveGains = {};
    const parts = [];
    const envelope = (destination, level, profile = {}) => {
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(destination);
      parts.push({ gain, peak: level, envelope: profile, timeline: null });
      return gain;
    };
    const oscillator = (wave, hz, destination, detune = 0, glide = tone.glide) => {
      const node = context.createOscillator();
      if (wave === "pulse") node.setPeriodicWave(this.getPulseWave(context));
      else node.type = wave;
      node.frequency.setValueAtTime(hz, start);
      if (glide) {
        node.detune.setValueAtTime(detune + glide.cents, start);
        node.detune.linearRampToValueAtTime(detune, start + glide.time);
      } else {
        node.detune.value = detune;
      }
      node.connect(destination);
      oscillators.push(node);
      return node;
    };

    // Parallel, phase-aligned sources let the selector crossfade a sounding note
    // while preserving its pitch, envelope and transport event.
    const mainEnvelope = envelope(bus.input, peak);
    for (const wave of [selected, ...Object.keys(WAVE_GAIN).filter((wave) => wave !== selected)]) {
      const gain = context.createGain();
      gain.gain.value = wave === selected ? WAVE_GAIN[wave] : 0;
      gain.connect(mainEnvelope);
      waveGains[wave] = gain;
      oscillator(wave, frequency, gain);
    }

    for (const partial of tone.partials) {
      const destination = partial.transient ? bus.punchControl : bus.input;
      oscillator(partial.wave, frequency * partial.ratio, envelope(destination, peak * partial.level, partial), partial.detune);
    }
    oscillator("sine", frequency / 2, envelope(bus.subInput, peak), 0, null);

    const note = { id, start, noteEnd: start + duration, parts, oscillators, waveGains, stop: 0 };
    this.activeNotes.add(note);
    oscillators.forEach((osc) => osc.start(start));
    this.automateNote(note, start);
    oscillators[0].onended = () => {
      this.activeNotes.delete(note);
      oscillators.forEach((osc) => osc.disconnect());
      Object.values(waveGains).forEach((gain) => gain.disconnect());
      parts.forEach((part) => part.gain.disconnect());
    };
    return note;
  }

  getPulseWave(context) {
    if (this.pulseWave) return this.pulseWave;
    const real = new Float32Array(33);
    const imaginary = new Float32Array(33);
    const duty = 0.25;
    for (let harmonic = 1; harmonic < imaginary.length; harmonic += 1) {
      // Complete Fourier series for a DC-free pulse with 25% duty.
      const phase = Math.PI * 2 * harmonic * duty;
      real[harmonic] = Math.sin(phase) * 2 / (Math.PI * harmonic);
      imaginary[harmonic] = (1 - Math.cos(phase)) * 2 / (Math.PI * harmonic);
    }
    this.pulseWave = context.createPeriodicWave(real, imaginary);
    return this.pulseWave;
  }

  defaults(id = 1) {
    const tone = id === 1 ? 7 : 6;
    return {
      volume: id === 1 ? 0.68 : 0.70,
      decay: id === 1 ? 0.39 : 0.64,
      tempo: FIXED_TEMPO,
      release: id === 1 ? 0.19 : 0.59,
      drive: 1,
      sub: 1,
      gain: 5,
      tone,
      res: 3,
      cutoff: normalized10(tone),
      attack: id === 1 ? 0.061 : 0.39,
      sustain: id === 1 ? 1 : 6,
      punch: id === 1 ? 7 : 4,
      pattern: 1,
    };
  }

  outputGain(id, value) {
    return clamp01(value) * VOICE_TONE[id].output;
  }

  cutoffFrequency(id, value) {
    const tone = VOICE_TONE[id];
    return tone.cutoffMin * (tone.cutoffMax / tone.cutoffMin) ** clamp01(value);
  }

  subGain(id, value) {
    return normalized10(value) * VOICE_TONE[id].sub;
  }

  inputGain(value) {
    return 0.42 + normalized10(value) * 1.28;
  }

  resonance(value) {
    return -2.5 + normalized10(value) * 8.5;
  }

  sustainLevel(value) {
    // The peak and release time stay fixed. Only the post-decay plateau moves.
    return 0.12 + Math.pow(normalized10(value), 0.85) * 0.88;
  }

  punchGain(value) {
    return 0.24 + normalized10(value) * 0.76;
  }

  driveAmount(value, id = 1) {
    return 0.55 + normalized10(value) * (id === 1 ? 1.1 : 0.9);
  }

  driveMix(value, id = 1) {
    const wet = normalized10(value) * (id === 1 ? 0.38 : 0.33);
    return { dry: 1 - wet, wet };
  }

  driveCurve(value) {
    const amount = 1.08 + normalized10(value) * 2.35;
    const normalization = Math.tanh(amount);
    const curve = new Float32Array(2049);
    for (let index = 0; index < curve.length; index += 1) {
      const x = (index * 2) / (curve.length - 1) - 1;
      curve[index] = Math.tanh(x * amount) / normalization;
    }
    return curve;
  }

  stepDuration() {
    return 60 / this.tempo / 4;
  }

  echoTime(id) {
    return (60 / this.tempo) * VOICE_TONE[id].echo.beats;
  }

  duration(value) {
    if (value === "16n") return this.stepDuration();
    if (value === "8n") return this.stepDuration() * 2;
    return this.stepDuration() * 4;
  }

  frequency(note) {
    const match = note.match(/^([A-G])([#]?)(\d)$/);
    if (!match) return 110;
    const semitones = {
      C: 0,
      "C#": 1,
      D: 2,
      "D#": 3,
      E: 4,
      F: 5,
      "F#": 6,
      G: 7,
      "G#": 8,
      A: 9,
      "A#": 10,
      B: 11,
    };
    return 440 * 2 ** ((semitones[match[1] + match[2]] + (Number(match[3]) - 4) * 12 - 9) / 12);
  }
}
