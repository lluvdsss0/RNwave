import type { VoiceId } from "../audio.js";
import { referenceMarkup } from "../referenceSvg";

const switches = { 1: referenceMarkup(144, 145, 147), 2: referenceMarkup(146, 148) };

export default function ReferenceSwitchGlyph({ id }: { id: VoiceId }) {
  return (
    <g
      className="reference-switch-glyph"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: switches[id] }}
    />
  );
}
