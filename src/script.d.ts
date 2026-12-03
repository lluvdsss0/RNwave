import type { AudioEngine, SynthParameters, VoiceId, WaveType, StepListener } from "./audio.js";

export interface SynthController {
  readonly engine: AudioEngine;
  readonly analyser: AnalyserNode | null;
  enableVoice(id: VoiceId): Promise<void>;
  disableVoice(id: VoiceId): void;
  toggleVoice(id: VoiceId): Promise<void>;
  togglePlayback(): Promise<void>;
  resumePlayback(): Promise<void>;
  setEchoEnabled(enabled: boolean): void;
  startNote(id: string, frequency: number): Promise<void>;
  stopAll(): void;
  setWave(id: VoiceId, type: WaveType): void;
  setParameter<K extends keyof SynthParameters>(id: VoiceId, name: K, value: SynthParameters[K]): void;
  setMasterVolume(value: number): void;
  onStep(listener: StepListener): () => void;
  dispose(): void;
}

export declare function createSynthController(engine: AudioEngine): SynthController;

export declare const WAVE_TYPES: readonly WaveType[];
export declare const KEYBOARD_NOTES: Record<string, number>;
export type KnobName = "drive" | "sub" | "gain" | "tone" | "res";
export declare const KNOB_NAMES: readonly KnobName[];
