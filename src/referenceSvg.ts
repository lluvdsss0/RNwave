import source from "../ref/Ностальгический 2010.svg?raw";

// Keep the outlined lettering and Figma blur layers from the checked-in
// artwork. Components use the children of the drawing group in paint order.
const reference = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
const drawing = Array.from(reference.children[0].children, (element) => element.outerHTML);

export const referenceDefs = reference.querySelector("defs")?.outerHTML ?? "";

export function referenceMarkup(...indices: number[]) {
  return indices.map((index) => drawing[index]).join("");
}
