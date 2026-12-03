import type { AudioEngine, WaveType } from "../audio.js";
import { referenceMarkup } from "../referenceSvg";
import { WAVE_TYPES } from "../script.js";

const tiles = {
  pulse: { x: 206, y: 717, width: 180.203, angle: 3.11348, artwork: referenceMarkup(9, 10), marker: [24, -170] },
  sine: { x: 231.133, y: 769.317, width: 139.017, angle: 5.48506, artwork: referenceMarkup(13, 14), marker: [47, -115] },
  sawtooth: { x: 163, y: 833.452, width: 280.665, angle: -1.73665, artwork: referenceMarkup(86, 87), marker: [-15, -60] },
  triangle: { x: 179, y: 890, width: 254.8, angle: -2.67686, artwork: referenceMarkup(90, 91), marker: [0, 0] },
};

const markerArtwork = referenceMarkup(94);

export default function WaveSelector({ wave, onWave }: {
  wave: AudioEngine["waves"][1];
  onWave: (wave: WaveType) => void;
}) {
  const [markerX, markerY] = tiles[wave === "square" ? "pulse" : wave].marker;
  return (
    <g className="wave-selector" role="group" aria-label="Wave type">
      {WAVE_TYPES.map((type) => {
        const { x, y, width, angle, artwork } = tiles[type];
        return (
          <g className={`wave-tile wave-tile--${type}`} key={type}>
            <g className="wave-tile__artwork" aria-hidden="true" dangerouslySetInnerHTML={{ __html: artwork }} />
            <foreignObject x={x} y={y} width={width} height={60.7331} transform={`rotate(${angle} ${x} ${y})`}>
              <button
                type="button"
                className={`wave-button vector-button wave-button--${type}`}
                aria-pressed={wave === type}
                onClick={() => onWave(type)}
              >
                <span className="sr-only">{type}</span>
              </button>
            </foreignObject>
          </g>
        );
      })}
      <g
        className="wave-selector__marker"
        aria-hidden="true"
        transform={`translate(${markerX} ${markerY})`}
        dangerouslySetInnerHTML={{ __html: markerArtwork }}
      />
    </g>
  );
}
