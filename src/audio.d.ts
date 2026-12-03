export type WaveType = "pulse" | "sine" | "sawtooth" | "triangle";
export type VoiceId = 1 | 2;

export interface SynthParameters {
  volume: number;
  decay: number;
  tempo: number;
  gain: number;
  tone: number;
  res: number;
  cutoff: number;
  attack: number;
  release: number;
  /** Post-decay amplitude level, stepped from 1 to 10. */
  sustain: number;
  drive: number;
  sub: number;
  punch: number;
  pattern: number;
}

export type StepListener = (step: number) => void;

export declare const FIXED_TEMPO: number;
export declare const MIN_TEMPO: number;
export declare const MAX_TEMPO: number;
export declare const DEFAULT_MASTER_VOLUME: number;
export declare const PHRASE_STEPS: number;

export declare class AudioEngine {
  readonly waves: Record<VoiceId, WaveType | "square">;
  readonly params: Record<VoiceId, SynthParameters>;
  readonly enabledVoices: ReadonlySet<VoiceId>;
  readonly playbackInterrupted: boolean;
  readonly analyser: AnalyserNode | null;
  defaults(id?: VoiceId): SynthParameters;
  onStep(listener: StepListener): () => void;
  enableVoice(id: VoiceId): Promise<void>;
  disableVoice(id: VoiceId): void;
  toggleVoice(id: VoiceId): Promise<void>;
  togglePlayback(): Promise<void>;
  resumePlayback(): Promise<void>;
  setEchoEnabled(enabled: boolean): void;
  startNote(id: string, frequency: number): Promise<void>;
  stopAll(): void;
  dispose(): void;
  setWave(id: VoiceId, type: WaveType | "square"): void;
  setMasterVolume(value: number): void;
  setParameter<K extends keyof SynthParameters>(id: VoiceId, name: K, value: SynthParameters[K]): void;
}
