import type { KnobName } from "../script.js";
import { referenceMarkup } from "../referenceSvg";

export const knobDesigns = {
  drive: { label: "Distort", x: 218.009, y: 479.761, start: 17 },
  sub: { label: "Sub", x: 391.509, y: 479.761, start: 22 },
  gain: { label: "Gain", x: 130.822, y: 605.238, start: 27 },
  tone: { label: "Tone", x: 304.298, y: 605.238, start: 32 },
  res: { label: "Res", x: 477.794, y: 605.238, start: 37 },
} as const;

export default function ReferenceKnobArtwork({ name, angle }: { name: KnobName; angle: number }) {
  const { x, y, start } = knobDesigns[name];
  return (
    <g className="knob__artwork" aria-hidden="true">
      <g dangerouslySetInnerHTML={{ __html: referenceMarkup(start, start + 1, start + 2) }} />
      <g
        className="knob__rotor"
        transform={`rotate(${angle} ${x} ${y})`}
        dangerouslySetInnerHTML={{ __html: referenceMarkup(start + 3) }}
      />
      <g className="knob__caption" dangerouslySetInnerHTML={{ __html: referenceMarkup(start + 4) }} />
    </g>
  );
}
