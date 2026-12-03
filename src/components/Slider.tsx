import { MAX_TEMPO, MIN_TEMPO } from "../audio.js";
import { referenceMarkup } from "../referenceSvg";

const settings = {
  volume: { label: "Volume", order: 0 },
  decay: { label: "Decay", order: 1 },
  tempo: { label: "Tempo", order: 2 },
  release: { label: "Release", order: 3 },
} as const;

export type SliderName = keyof typeof settings;

const railX = 66;
const railWidth = 476;
const thumbWidth = 53.5758;
const thumbX = 95.2109 + thumbWidth / 2;
const thumbArtwork = referenceMarkup(98, 99);

export default function Slider({ name, value, onChange }: {
  name: SliderName;
  value: number;
  onChange: (value: number) => void;
}) {
  const { label, order } = settings[name];
  const tempo = name === "tempo";
  const min = tempo ? MIN_TEMPO : 0;
  const max = tempo ? MAX_TEMPO : 1;
  const ratio = (value - min) / (max - min);
  const x = railX + thumbWidth / 2 + ratio * (railWidth - thumbWidth);
  const offsetY = 70 * order;
  const y = 118 + offsetY;
  const labelNode = 112 + order * 2;

  return (
    <g className="analog-slider">
      <g className="analog-slider__artwork" aria-hidden="true">
        <rect x={railX} y={y} width={railWidth} height={22} rx={11} fill="#FFB1DA" />
        <rect x={railX} y={y} width={x - railX} height={22} rx={9.625} fill="#090909" />
        <g
          className="analog-slider__thumb"
          transform={`translate(${x - thumbX} ${offsetY})`}
          dangerouslySetInnerHTML={{ __html: thumbArtwork }}
        />
        <g dangerouslySetInnerHTML={{ __html: referenceMarkup(labelNode, labelNode + 1) }} />
      </g>
      <foreignObject className="analog-slider__control" x={railX} y={y - 11} width={railWidth} height={44}>
        <input
          className="vector-range"
          aria-label={label}
          aria-valuetext={tempo ? `${value} BPM` : undefined}
          title={tempo ? `Shared tempo · ${value} BPM` : undefined}
          type="range"
          min={min}
          max={max}
          step={tempo ? 1 : 0.01}
          value={value}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        />
      </foreignObject>
    </g>
  );
}
