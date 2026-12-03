import type { CSSProperties } from "react";
import { referenceMarkup } from "../referenceSvg";

const deckArtwork = referenceMarkup(67, 68);
const recordLabel = referenceMarkup(69, 70, 71);
const armArtwork = referenceMarkup(72, 75, 76);
const armHandle = referenceMarkup(77);
const playArrow = referenceMarkup(78);
const faderTrack = referenceMarkup(73, 74);
const faderThumb = referenceMarkup(79);

export default function Turntable({ playing, drums, volume, tempo, onPlay, onDrums, onVolume }: {
  playing: boolean;
  drums: boolean;
  volume: number;
  tempo: number;
  onPlay: () => void;
  onDrums: () => void;
  onVolume: (volume: number) => void;
}) {
  const thumbY = 958 - volume * 116;
  return (
    <section className="turntable" aria-label="Turntable">
      <svg viewBox="595 674 491 310" className={playing ? "turntable__face is-playing" : "turntable__face"}>
        <g className="turntable__artwork" aria-hidden="true">
          <g dangerouslySetInnerHTML={{ __html: deckArtwork }} />
          <g
            className="turntable__record"
            style={{ "--rotation-period": `${240 / tempo}s` } as CSSProperties}
            dangerouslySetInnerHTML={{ __html: recordLabel }}
          />
          <g dangerouslySetInnerHTML={{ __html: faderTrack }} />
          <g dangerouslySetInnerHTML={{ __html: armArtwork }} />
          <g
            className={`turntable__arm${drums ? " is-active" : ""}`}
            dangerouslySetInnerHTML={{ __html: armHandle }}
          />
          {playing
            ? <rect x={606} y={821} width={25} height={25} rx={4} fill="white" />
            : <g dangerouslySetInnerHTML={{ __html: playArrow }} />}
          <g transform={`translate(0 ${thumbY - 873})`} dangerouslySetInnerHTML={{ __html: faderThumb }} />
        </g>
        <foreignObject x={595} y={792} width={53} height={83}>
          <button
            type="button"
            className="vector-button turntable__play"
            aria-label={playing ? "Stop playback" : "Start playback"}
            title={playing ? "Stop playback" : "Start playback"}
            onClick={onPlay}
          />
        </foreignObject>
        <foreignObject x={954} y={711} width={88} height={88}>
          <button
            type="button"
            className="vector-button turntable__drums"
            aria-label="Drums"
            aria-pressed={drums}
            title="Toggle drums · keys 1–5 toggle individual layers"
            onClick={onDrums}
          />
        </foreignObject>
        <foreignObject x={1026.5} y={834} width={44} height={132}>
          <input
            className="vector-range turntable__volume"
            type="range"
            aria-label="Master volume"
            aria-orientation="vertical"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(event) => onVolume(Number(event.currentTarget.value))}
          />
        </foreignObject>
      </svg>
    </section>
  );
}
