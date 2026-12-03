import { useCallback, useEffect, useRef, useState } from "react";
import Knob from "./components/Knob";
import Slider, { type SliderName } from "./components/Slider";
import Turntable from "./components/Turntable";
import ReferenceBrand from "./components/ReferenceBrand";
import ReferenceSwitchGlyph from "./components/ReferenceSwitchGlyph";
import WaveSelector from "./components/WaveSelector";
import WaveVisualizer from "./components/WaveVisualizer";
import { AudioEngine, DEFAULT_MASTER_VOLUME, type SynthParameters, type VoiceId, type WaveType } from "./audio.js";
import { createSynthController, KEYBOARD_NOTES, KNOB_NAMES } from "./script.js";
import { referenceDefs, referenceMarkup } from "./referenceSvg";

const voiceIds = [1, 2] as const;
const voiceNames = { 1: "Crystal Drops", 2: "Glass Air" };
const sliderNames: SliderName[] = ["volume", "decay", "tempo", "release"];
const background = referenceMarkup(0, 1, 2, 3, 4, 5, 6);
const panelArtwork = referenceMarkup(7);

function VoicePanel({ id, parameters, wave, onParameter, onWave }: {
  id: VoiceId;
  parameters: SynthParameters;
  wave: AudioEngine["waves"][VoiceId];
  onParameter: (name: keyof SynthParameters, value: number) => void;
  onWave: (wave: WaveType) => void;
}) {
  return (
    <section className={`voice-panel voice-panel--${id}`} aria-label={voiceNames[id]}>
      <svg viewBox="40 40 527 942">
        <g aria-hidden="true" dangerouslySetInnerHTML={{ __html: panelArtwork }} />
        <g className="slider-stack">
          {sliderNames.map((name) => (
            <Slider key={name} name={name} value={parameters[name]} onChange={(value) => onParameter(name, value)} />
          ))}
        </g>
        <g className="knob-bank">
          {KNOB_NAMES.map((name) => (
            <Knob key={name} name={name} value={parameters[name]} onChange={(value) => onParameter(name, value)} />
          ))}
        </g>
        <WaveSelector wave={wave} onWave={onWave} />
      </svg>
    </section>
  );
}

export default function App() {
  const [controller] = useState(() => createSynthController(new AudioEngine()));
  const { engine } = controller;
  const [parameters, setParameters] = useState(() => ({ ...engine.params }));
  const [waves, setWaves] = useState(() => ({ ...engine.waves }));
  const [enabled, setEnabled] = useState({ 1: false, 2: false });
  const [echo, setEcho] = useState(true);
  const [masterVolume, setMasterVolume] = useState(DEFAULT_MASTER_VOLUME);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [error, setError] = useState("");
  const activeNotes = useRef(new Set<string>());

  const runAudio = useCallback(async (action: () => Promise<void>) => {
    try {
      await action();
      setEnabled({ 1: engine.enabledVoices.has(1), 2: engine.enabledVoices.has(2) });
      setAnalyser(controller.analyser);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start audio.");
    }
  }, [controller, engine]);

  useEffect(() => {
    const heldKeys = activeNotes.current;
    const recover = () => {
      if (engine.playbackInterrupted) void runAudio(() => controller.resumePlayback());
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") recover();
    };
    function down(event: KeyboardEvent) {
      if (!event.repeat) recover();
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable=true]"))) return;
      const key = event.key.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(KEYBOARD_NOTES, key) && !heldKeys.has(key)) {
        event.preventDefault();
        heldKeys.add(key);
        void runAudio(() => controller.startNote(key, KEYBOARD_NOTES[key]));
      }
    }
    const up = (event: KeyboardEvent) => heldKeys.delete(event.key.toLowerCase());
    const clear = () => heldKeys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    window.addEventListener("pointerup", recover);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      window.removeEventListener("pointerup", recover);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      controller.dispose();
    };
  }, [controller, engine, runAudio]);

  return (
    <main className="synth-shell">
      <svg aria-hidden="true" className="reference-defs" width={0} height={0} dangerouslySetInnerHTML={{ __html: referenceDefs }} />
      <svg
        aria-hidden="true"
        className="synth-background"
        viewBox="0 0 1680 1024"
        preserveAspectRatio="xMidYMin slice"
        dangerouslySetInnerHTML={{ __html: background }}
      />

      <header className="center-heading">
        <h1 className="sr-only">RNwave</h1>
        <ReferenceBrand />
        <div className="wave-position"><WaveVisualizer analyser={analyser} /></div>
      </header>

      <section className="voice-switches" aria-label="Voice switches">
        <svg viewBox="711 480 258 65">
          {voiceIds.map((id) => {
            const x = id === 1 ? 711 : 845;
            return (
              <g className={`voice-switch voice-switch--${id}`} key={id}>
                <ReferenceSwitchGlyph id={id} />
                {enabled[id] && <rect className="voice-switch__active" x={x + 2} y={482} width={120} height={61} rx={8} />}
                <foreignObject x={x} y={480} width={124} height={65}>
                  <button
                    className="vector-button"
                    type="button"
                    aria-label={`Voice ${id}`}
                    aria-description={voiceNames[id]}
                    aria-pressed={enabled[id]}
                    title={voiceNames[id]}
                    onClick={() => void runAudio(() => controller.toggleVoice(id))}
                  />
                </foreignObject>
              </g>
            );
          })}
        </svg>
      </section>

      {voiceIds.map((id) => (
        <VoicePanel
          key={id}
          id={id}
          parameters={parameters[id]}
          wave={waves[id]}
          onParameter={(name, value) => {
            controller.setParameter(id, name, value);
            setParameters({ 1: { ...engine.params[1] }, 2: { ...engine.params[2] } });
          }}
          onWave={(wave) => {
            controller.setWave(id, wave);
            setWaves({ ...engine.waves });
          }}
        />
      ))}

      <Turntable
        playing={enabled[1] || enabled[2]}
        echo={echo}
        volume={masterVolume}
        tempo={parameters[1].tempo}
        onPlay={() => void runAudio(() => controller.togglePlayback())}
        onEcho={() => {
          controller.setEchoEnabled(!echo);
          setEcho(!echo);
        }}
        onVolume={(value) => {
          controller.setMasterVolume(value);
          setMasterVolume(value);
        }}
      />

      {error && <p className="audio-error" role="alert">{error}</p>}
    </main>
  );
}
