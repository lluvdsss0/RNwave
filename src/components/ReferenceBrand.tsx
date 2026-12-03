import { referenceMarkup } from "../referenceSvg";

const titleArtwork = referenceMarkup(80, 81, 82, 83, 84, 85);

export default function ReferenceBrand() {
  return (
    <svg
      className="brand"
      viewBox="710 32 260 155"
      role="img"
      aria-label="Listen to your nostalgia"
      dangerouslySetInnerHTML={{ __html: titleArtwork }}
    />
  );
}
