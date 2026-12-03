import { useEffect, useRef, type PointerEvent } from "react";
import type { KnobName } from "../script.js";
import ReferenceKnobArtwork, { knobDesigns } from "./ReferenceKnobArtwork";

const LAST_STEP = 10;
const KNOB_START_ANGLE = 22;
const DEGREES_PER_STEP = 35;
const HIT_RADIUS = 50;

function clampStep(value: number) {
  return Math.min(LAST_STEP, Math.max(1, Math.round(value)));
}

interface DragState {
  pointer: number;
  centerX: number;
  centerY: number;
  lastAngle: number;
  position: number;
  lastStep: number;
}

export default function Knob({ name, value, onChange }: {
  name: KnobName;
  value: number;
  onChange: (value: number) => void;
}) {
  const { label, x, y } = knobDesigns[name];
  const drag = useRef<DragState | null>(null);
  const faceRef = useRef<HTMLButtonElement>(null);
  const step = clampStep(value);
  const angle = KNOB_START_ANGLE + (step - 1) * DEGREES_PER_STEP;

  useEffect(() => {
    const face = faceRef.current;
    if (!face) return;
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      onChange(clampStep(step + (event.deltaY < 0 ? 1 : -1)));
    };
    face.addEventListener("wheel", onWheel, { passive: false });
    return () => face.removeEventListener("wheel", onWheel);
  }, [onChange, step]);

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds = event.currentTarget.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    drag.current = {
      pointer: event.pointerId,
      centerX,
      centerY,
      lastAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX) * (180 / Math.PI),
      position: step - 1,
      lastStep: step,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const pointer = drag.current;
    if (!pointer || pointer.pointer !== event.pointerId) return;

    const angleAtPointer = Math.atan2(event.clientY - pointer.centerY, event.clientX - pointer.centerX) * (180 / Math.PI);
    const delta = (angleAtPointer - pointer.lastAngle + 540) % 360 - 180;
    pointer.lastAngle = angleAtPointer;
    pointer.position = Math.min(LAST_STEP - 1, Math.max(0, pointer.position + delta / DEGREES_PER_STEP));

    const next = clampStep(pointer.position + 1);
    if (next === pointer.lastStep) return;
    pointer.lastStep = next;
    onChange(next);
  }

  function onPointerEnd(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerId === drag.current?.pointer) drag.current = null;
  }

  return (
    <g className="knob">
      <ReferenceKnobArtwork name={name} angle={angle} />
      <foreignObject x={x - HIT_RADIUS} y={y - HIT_RADIUS} width={2 * HIT_RADIUS} height={2 * HIT_RADIUS}>
        <button
          ref={faceRef}
          className="knob__face vector-button"
          type="button"
          role="slider"
          aria-label={label}
          aria-valuemin={1}
          aria-valuemax={LAST_STEP}
          aria-valuenow={step}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onLostPointerCapture={onPointerEnd}
          onKeyDown={(event) => {
            const values: Record<string, number> = {
              ArrowUp: step + 1, ArrowRight: step + 1,
              ArrowDown: step - 1, ArrowLeft: step - 1,
              Home: 1, End: LAST_STEP,
            };
            const next = values[event.key];
            if (next === undefined) return;
            event.preventDefault();
            onChange(clampStep(next));
          }}
        />
      </foreignObject>
    </g>
  );
}
