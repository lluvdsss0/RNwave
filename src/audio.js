// The transport is deliberately independent from the React render cycle.  All
// voices and drums use the same 16th-note clock, so enabling a layer halfway
// through a phrase joins the current musical position instead of restarting it.
export const FIXED_TEMPO = 112;
export const MIN_TEMPO = 64;
export const MAX_TEMPO = 168;
export const DEFAULT_MASTER_VOLUME = 0.75;
const STEPS_PER_BAR = 16;
const BARS_PER_PHRASE = 8;
export const PHRASE_STEPS = STEPS_PER_BAR * BARS_PER_PHRASE;
const LOOK_AHEAD_SECONDS = 0.12;
const SCHEDULER_INTERVAL_MS = 25;

// ---- НОВАЯ ПАРТИТУРА: Em–C–G–D, два прохода по четыре такта ----------------
// Ноты записаны в реальном регистре. Один гармонический план для всех Pattern.
const bassChords = [
  { root: "E1", fifth: "B1", third: "G1", octave: "E2", approach: "D2" },
  { root: "C2", fifth: "G1", third: "E2", octave: "C3", approach: "B1" },
  { root: "G1", fifth: "D2", third: "B1", octave: "G2", approach: "A1" },
  { root: "D2", fifth: "A1", third: "F#2", octave: "D3", approach: "F#1" },
];
const upperChords = [
  { open: ["E3","B3"], third: ["G3"], color: ["E3","G3","B3"], answer: ["B3"], lead: ["E3"], turn: ["G3"] },
  { open: ["C3","G3"], third: ["E3"], color: ["C3","E3","G3"], answer: ["G3"], lead: ["C3"], turn: ["E3"] },
  { open: ["G3","D4"], third: ["B3"], color: ["G3","B3","D4"], answer: ["D4"], lead: ["G3"], turn: ["B3"] },
  { open: ["D3","A3"], third: ["F#3"], color: ["D3","F#3","A3"], answer: ["A3"], lead: ["D3"], turn: ["F#3"] },
];
const BASS_HARMONY = [...bassChords, ...bassChords];
const UPPER_HARMONY = [...upperChords, ...upperChords];
// Событие: [шаг 0..15, имя ноты/созвучия, длина в шестнадцатых, акцент 0..1].
// Рифф «тоника — повтор — квинта»: 0/6/8/14 совпадают с kick, 3/11 дают синкопу.
// Во втором проходе меняется только окончание; восьмой такт ведёт F#1 -> E1.
const BASS_BARS = [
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
// Последняя фраза заканчивается до басового перехода 13/15. Паузы намеренные.
const UPPER_BARS = [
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

// These are the five vector drum buttons already present in the reference UI.
// The sounds themselves are generated below; no audio files are fetched.
export const drumPatterns = [
  [0, 6, 8, 14, 16, 22, 24, 30, 32, 38, 40, 46, 48, 54, 56, 62],
  [4, 12, 20, 28, 36, 44, 52, 60],
  [14, 15, 30, 31, 46, 47, 62, 63],
  [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 62],
  [0],
].map((pattern) => [...pattern, ...pattern.map((step) => step + 64)]);

const VOICE_TONE = {
  1: {
    sequenceRatio: 8,
    peak: 0.60,
    body: 0.10,
    bodyRatio: 2,
    bodyDetune: 0,
    chime: 0.14,
    chimeRatio: 2.76,
    sub: 0.32,
    output: 0.92,
    cutoffMin: 75,
    cutoffMax: 8600,
    lowCut: 49,
    pan: -0.23,
    chorus: { rate: 0.24, depth: 0.0008, mix: 0.032 },
    echo: { beats: 0.5, mix: 0.048, feedback: 0.19 },
  },
  2: {
    sequenceRatio: 2,
    peak: 0.54,
    body: 0.13,
    bodyRatio: 1,
    bodyDetune: -6,
    chime: 0.026,
    chimeRatio: 2,
    sub: 0.26,
    output: 0.92,
    cutoffMin: 115,
    cutoffMax: 8800,
    lowCut: 72,
    pan: 0.23,
    chorus: { rate: 0.31, depth: 0.0028, mix: 0.19 },
    echo: { beats: 0.75, mix: 0.16, feedback: 0.27 },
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

/**
 * One Web Audio graph for the whole instrument.
 *
 * This file owns the composition, transport, note envelopes, synthesis, voice
 * effects, panning, and drums. Keeping those responsibilities here prevents
 * UI renders from creating a second instrument or a second clock.
 */
export class AudioEngine {
  constructor() {
    this.context = null;
    this.masterInput = null;
    this.master = null;
    this.masterOutput = null;
    this.masterVolume = DEFAULT_MASTER_VOLUME;
    this.drumBus = null;
    this.drumGate = null;
    this.analyserNode = null;
    this.buses = new Map();
    this.params = { 1: this.defaults(1), 2: this.defaults(2) };
    this.waves = { 1: "triangle", 2: "triangle" };
    this.tempo = FIXED_TEMPO;
    this.enabledVoices = new Set();
    this.enabledDrums = new Set();
    this.stoppedLayers = null;
    this.schedulerId = null;
    this.nextStepTime = 0;
    this.step = 0;
    this.activePatterns = { 1: 1, 2: 1 };
    this.pendingPatterns = { 1: 1, 2: 1 };
    this.stepListeners = new Set();
    this.noiseBuffers = new Map();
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
    this.enabledVoices.add(id);
    const bus = this.buses.get(id);
    if (bus) bus.gate.gain.setTargetAtTime(1, this.context.currentTime, 0.012);
  }

  disableVoice(id) {
    this.enabledVoices.delete(id);
    const bus = this.buses.get(id);
    if (bus && this.context) bus.gate.gain.setTargetAtTime(0, this.context.currentTime, 0.018);
    this.stopIfIdle();
  }

  async toggleVoice(id) {
    await this.ready();
    if (this.enabledVoices.has(id)) this.disableVoice(id);
    else {
      this.openVoice(id);
      this.ensureTransport();
    }
  }

  async toggleDrum(id) {
    await this.ready();
    if (this.enabledDrums.has(id)) this.enabledDrums.delete(id);
    else this.enabledDrums.add(id);
    this.updateDrumGate();
  }

  async toggleDrums() {
    await this.ready();
    if (this.enabledDrums.size) this.enabledDrums.clear();
    else drumPatterns.forEach((_, id) => this.enabledDrums.add(id));
    this.updateDrumGate();
  }

  updateDrumGate() {
    this.drumGate?.gain.setTargetAtTime(this.enabledDrums.size ? 1 : 0, this.context.currentTime, 0.018);
    if (this.enabledDrums.size || this.enabledVoices.size) this.ensureTransport();
    else this.stopIfIdle();
  }

  async togglePlayback() {
    await this.ready();
    if (this.enabledVoices.size || this.enabledDrums.size) {
      this.stoppedLayers = { voices: [...this.enabledVoices], drums: [...this.enabledDrums] };
      this.stopAll();
      return;
    }
    const layers = this.stoppedLayers ?? { voices: VOICE_IDS, drums: [] };
    layers.voices.forEach((id) => this.openVoice(id));
    layers.drums.forEach((id) => this.enabledDrums.add(id));
    this.updateDrumGate();
  }

  async startNote(_id, frequency) {
    await this.ready();
    this.buses.get(1).gate.gain.setTargetAtTime(1, this.context.currentTime, 0.012);
    this.playNote(1, frequency, 0.9, this.context.currentTime + 0.01, this.duration("8n"));
  }

  stopAll() {
    VOICE_IDS.forEach((id) => {
      this.enabledVoices.delete(id);
      const bus = this.buses.get(id);
      if (bus && this.context) bus.gate.gain.setTargetAtTime(0, this.context.currentTime, 0.018);
    });
    this.enabledDrums.clear();
    this.updateDrumGate();
  }

  dispose() {
    this.stopAll();
    if (this.context) void this.context.close();
    this.context = null;
    this.masterOutput = null;
    this.drumGate = null;
    this.buses.clear();
    this.activeNotes.clear();
    this.pulseWave = null;
    this.analyserNode = null;
  }

  setWave(id, type) {
    if (!Object.hasOwn(WAVE_GAIN, type) || this.waves[id] === type) return;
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
    if (!parameters || !Object.hasOwn(parameters, name) || !Number.isFinite(Number(value))) return;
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
    await context.resume();
    return context;
  }

  getContext() {
    if (this.context) return this.context;
    const Context = audioContextConstructor();
    if (!Context) throw new Error("Web Audio API is not available in this browser.");

    const context = new Context();
    const masterInput = context.createGain();
    const master = context.createDynamicsCompressor();
    const safety = context.createWaveShaper();
    const masterOutput = context.createGain();
    const drumBus = context.createGain();
    const drumCompressor = context.createDynamicsCompressor();
    const drumGate = context.createGain();
    const analyser = context.createAnalyser();

    // Leave headroom in the master.  Loudness is balanced at the voice/drum
    // buses, not by clipping the final output.
    masterInput.gain.value = 0.68;
    master.threshold.value = -7;
    master.knee.value = 10;
    master.ratio.value = 3.5;
    master.attack.value = 0.003;
    master.release.value = 0.18;

    // Procedural drums are intentionally lifted at their own bus.  The
    // compressor keeps the kick/snare transient while preventing the sum from
    // eating all available headroom.
    drumBus.gain.value = 1.42;
    drumCompressor.threshold.value = -16;
    drumCompressor.knee.value = 8;
    drumCompressor.ratio.value = 2.4;
    drumCompressor.attack.value = 0.0015;
    drumCompressor.release.value = 0.1;

    masterInput.connect(master);
    drumBus.connect(drumCompressor);
    drumCompressor.connect(drumGate);
    drumGate.connect(masterInput);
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
    analyser.connect(context.destination);
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    this.context = context;
    this.masterInput = masterInput;
    this.master = master;
    this.masterOutput = masterOutput;
    this.drumBus = drumBus;
    this.drumGate = drumGate;
    this.analyserNode = analyser;
    VOICE_IDS.forEach((id) => this.createBus(id));
    return context;
  }

  createBus(id) {
    // Voice gain feeds both the clean and saturated paths. Tone and Res
    // shape the combined signal, including the chorus and echo returns.
    const context = this.context;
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
    const chorusLfo = context.createOscillator();
    const chorusDepth = context.createGain();
    const delaySend = context.createGain();
    const delay = context.createDelay(1);
    const echoFilter = context.createBiquadFilter();
    const delayFeedback = context.createGain();
    const delayReturn = context.createGain();
    const output = context.createGain();
    const gate = context.createGain();
    const panner = context.createStereoPanner();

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
    effectsInput.connect(filter);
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
    chorusReturn.connect(filter);
    chorusLfo.connect(chorusDepth);
    chorusDepth.connect(chorusDelay.delayTime);
    chorusLfo.start();

    delaySend.gain.value = tone.echo.mix;
    delay.delayTime.value = this.echoTime(id);
    delayFeedback.gain.value = tone.echo.feedback;
    delayReturn.gain.value = 0.68;
    echoFilter.type = "lowpass";
    echoFilter.frequency.value = id === 1 ? 4600 : 3600;
    effectsInput.connect(delaySend);
    delaySend.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    echoFilter.connect(delayReturn);
    delayReturn.connect(filter);

    subInput.connect(subLevel);
    subLevel.connect(subFilter);
    subFilter.connect(input);

    output.gain.value = this.outputGain(id, params.volume);
    gate.gain.value = 0;
    output.connect(gate);
    gate.connect(panner);
    panner.pan.value = tone.pan;
    panner.connect(this.masterInput);

    this.buses.set(id, {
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
      output,
      gate,
    });
  }

  ensureTransport() {
    if (!this.context || this.schedulerId !== null) return;
    this.nextStepTime = this.context.currentTime + 0.06;
    this.schedulerId = globalThis.setInterval(() => this.scheduleAhead(), SCHEDULER_INTERVAL_MS);
    this.scheduleAhead();
  }

  scheduleAhead() {
    if (!this.context) return;
    const horizon = this.context.currentTime + LOOK_AHEAD_SECONDS;
    while (this.nextStepTime < horizon) {
      const currentStep = this.step;
      this.scheduleStep(currentStep, this.nextStepTime);
      this.step = (currentStep + 1) % PHRASE_STEPS;
      this.nextStepTime += this.stepDuration();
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
      const bass = id === 1;
      const harmony = (bass ? BASS_HARMONY : UPPER_HARMONY)[barIndex];
      const events = (bass ? BASS_BARS : UPPER_BARS)[barIndex];
      const color = PATTERN_COLORS[this.activePatterns[id] - 1][bass ? 0 : 1];
      events.forEach(([step, tone, length, velocity]) => {
        if (Math.floor(step) !== stepInBar) return;
        // Полушаговые ответы используют тот же шестнадцатый clock, без второго таймера.
        const hitTime = time + (step % 1) * this.stepDuration();
        const pitches = harmony[tone === "variation" ? color : tone];
        const notes = Array.isArray(pitches) ? pitches : [pitches];
        // Созвучия звучат одновременно; компенсация числа нот сохраняет запас.
        notes.forEach((note) => this.playNote(id, this.frequency(note) * VOICE_TONE[id].sequenceRatio,
          velocity / Math.sqrt(notes.length), hitTime, length * this.stepDuration()));
      });
    });

    this.enabledDrums.forEach((id) => {
      if (drumPatterns[id].includes(currentStep)) this.playDrum(id, time, this.drumVelocity(id, currentStep));
    });

    const delay = Math.max(0, (time - this.context.currentTime) * 1000);
    const clock = this.schedulerId;
    globalThis.setTimeout(() => {
      if (clock !== null && this.schedulerId === clock) {
        this.stepListeners.forEach((listener) => listener(currentStep));
      }
    }, delay);
  }

  stopIfIdle() {
    if (this.enabledVoices.size || this.enabledDrums.size) return;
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
    return points.at(-1).value;
  }

  automateNote(note, now) {
    // Один непротиворечивый график GainNode для каждой составляющей.
    // При движении ручки удерживаем текущую амплитуду и меняем будущие точки.
    const settings = this.envelopeTimes(note.id);
    const attackEnd = note.start + settings.attack;
    const from = Math.max(note.start, now);
    const releaseEnd = Math.max(note.noteEnd + settings.release, from + 0.012);
    const sustain = this.sustainLevel(this.params[note.id].sustain);
    note.parts.forEach((part) => {
      const held = part.transient ? 0 : sustain;
      const decay = part.transient ? Math.min(0.06, settings.decay) : settings.decay;
      const decayEnd = attackEnd + decay;
      const levelAt = (t) => t <= attackEnd
        ? Math.max(0, (t - note.start) / settings.attack)
        : t < decayEnd ? 1 + (held - 1) * (t - attackEnd) / decay : held;
      const points = [{time:note.start,value:0}];
      if (attackEnd < note.noteEnd) points.push({time:attackEnd,value:part.peak});
      if (decayEnd < note.noteEnd) points.push({time:decayEnd,value:held * part.peak});
      points.push({time:note.noteEnd,value:part.peak * levelAt(note.noteEnd)});
      points.push({time:releaseEnd,value:0});
      const current = part.timeline ? this.timelineValue(part.timeline, from) : 0;
      let future = points.filter((point) => point.time > from);
      if (part.timeline && from > attackEnd && from + 0.025 < note.noteEnd) {
        future = [{time:from + 0.025,value:part.peak * levelAt(from + 0.025)},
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
    const envelope = (destination, level, transient = false) => {
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(destination);
      parts.push({ gain, peak: level, transient, timeline: null });
      return gain;
    };
    const oscillator = (wave, hz, destination) => {
      const node = context.createOscillator();
      if (wave === "pulse") node.setPeriodicWave(this.getPulseWave(context));
      else node.type = wave;
      node.frequency.setValueAtTime(hz, start);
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

    const body = oscillator("sine", frequency * tone.bodyRatio, envelope(bus.input, peak * tone.body));
    body.detune.value = tone.bodyDetune;
    oscillator("sine", frequency / 2, envelope(bus.subInput, peak));
    oscillator("sine", frequency * tone.chimeRatio, envelope(bus.punchControl, peak * tone.chime, true));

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

  playDrum(id, time, velocity) {
    if (!this.context || !this.drumBus) return;
    if (id === 0) this.playKick(time, velocity);
    if (id === 1) this.playSnare(time, velocity);
    if (id === 2) this.playTom(time, velocity);
    if (id === 3) this.playNoiseDrum("hat", time, velocity, 0.075, 6400, 0.0, 0.16);
    if (id === 4) this.playNoiseDrum("crash", time, velocity, 0.62, 3600, 0.0, 0.22);
  }

  playKick(time, velocity) {
    const context = this.context;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const peak = 0.72 * velocity;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(142, time);
    oscillator.frequency.exponentialRampToValueAtTime(46, time + 0.13);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
    oscillator.connect(gain);
    gain.connect(this.drumBus);
    oscillator.start(time);
    oscillator.stop(time + 0.25);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  playSnare(time, velocity) {
    const context = this.context;
    const body = context.createOscillator();
    const bodyGain = context.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(190, time);
    body.frequency.exponentialRampToValueAtTime(112, time + 0.08);
    bodyGain.gain.setValueAtTime(0.0001, time);
    bodyGain.gain.linearRampToValueAtTime(0.28 * velocity, time + 0.001);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    body.connect(bodyGain);
    bodyGain.connect(this.drumBus);
    body.start(time);
    body.stop(time + 0.17);

    this.playNoiseDrum("snare", time, velocity, 0.18, 1200, 0.0, 0.48);
    body.onended = () => {
      body.disconnect();
      bodyGain.disconnect();
    };
  }

  playTom(time, velocity) {
    const context = this.context;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(220, time);
    oscillator.frequency.exponentialRampToValueAtTime(108, time + 0.16);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.44 * velocity, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.31);
    oscillator.connect(gain);
    gain.connect(this.drumBus);
    oscillator.start(time);
    oscillator.stop(time + 0.32);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  playNoiseDrum(kind, time, velocity, duration, highpass, lowpass, level) {
    const context = this.context;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = this.noiseBuffer(kind, duration);
    filter.type = lowpass > 0 ? "bandpass" : "highpass";
    filter.frequency.value = highpass;
    if (lowpass > 0) filter.Q.value = Math.max(0.2, lowpass / highpass);
    const peak = level * velocity;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.drumBus);
    source.start(time);
    source.stop(time + duration + 0.01);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  noiseBuffer(kind, duration) {
    const key = `${kind}:${duration}`;
    if (this.noiseBuffers.has(key)) return this.noiseBuffers.get(key);
    const context = this.context;
    const length = Math.ceil(context.sampleRate * duration);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = kind.length * 7919 + length;
    for (let index = 0; index < data.length; index += 1) {
      // Deterministic noise makes the generated percussion stable between
      // runs while remaining a synthesis source rather than a sample asset.
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[index] = (seed / 4294967296) * 2 - 1;
    }
    this.noiseBuffers.set(key, buffer);
    return buffer;
  }

  drumVelocity(id, step) {
    if (id === 0) return step % 8 === 0 ? 1 : 0.84;
    if (id === 1) return 0.94;
    if (id === 2) return 0.78;
    if (id === 3) return step % 4 === 0 ? 0.74 : 0.5;
    return 0.88;
  }

  defaults(id = 1) {
    const tone = id === 1 ? 7 : 6;
    return {
      volume: id === 1 ? 0.56 : 0.64,
      decay: id === 1 ? 0.32 : 0.52,
      tempo: FIXED_TEMPO,
      release: id === 1 ? 0.18 : 0.34,
      drive: 1,
      sub: 1,
      gain: 5,
      tone,
      res: 3,
      cutoff: normalized10(tone),
      attack: id === 1 ? 0.061 : 0.34,
      sustain: id === 1 ? 2 : 5,
      punch: id === 1 ? 6 : 4,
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
    return -2.5 + normalized10(value) * 10.5;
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
