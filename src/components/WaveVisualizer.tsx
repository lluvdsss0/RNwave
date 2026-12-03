import { useEffect, useRef } from "react";

const bars = [
  { x: 783, y: 266, height: 15 },
  { x: 803, y: 241, height: 40 },
  { x: 823, y: 219, height: 84 },
  { x: 843, y: 261, height: 84 },
  { x: 863, y: 261, height: 40 },
  { x: 883, y: 285, height: 15 },
];

export default function WaveVisualizer({ analyser }: { analyser: AnalyserNode | null }) {
  const barRefs = useRef<Array<SVGRectElement | null>>([]);

  useEffect(() => {
    if (!analyser) return;
    let frame = 0;
    const spectrum = new Uint8Array(analyser.frequencyBinCount);

    function draw() {
      if (!analyser) return;
      analyser.getByteFrequencyData(spectrum);
      bars.forEach((bar, index) => {
        const sample = Math.max(...spectrum.subarray(1 + index * 3, 4 + index * 3));
        const scale = 1 + (sample / 255) ** 1.2 * 0.18;
        const center = bar.y + bar.height / 2;
        barRefs.current[index]?.setAttribute("transform", `translate(0 ${center * (1 - scale)}) scale(1 ${scale})`);
      });
      frame = window.requestAnimationFrame(draw);
    }

    draw();
    return () => window.cancelAnimationFrame(frame);
  }, [analyser]);

  return (
    <svg
      className="wave-visualizer"
      viewBox="783 207 114 150"
      role="img"
      aria-label="Audio output"
      fill="#0084FF"
      fillOpacity={0.29}
    >
      {bars.map((bar, index) => (
        <rect
          key={bar.x}
          ref={(node) => { barRefs.current[index] = node; }}
          x={bar.x}
          y={bar.y}
          width={14}
          height={bar.height}
          rx={7}
        />
      ))}
    </svg>
  );
}
