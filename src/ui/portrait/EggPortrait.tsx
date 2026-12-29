import { useEffect, useRef } from 'react';
import { EGG_H, EGG_W, drawEgg, eggFrameAt, type Look } from '@core';

/** O ovo pequenino, o mesmo do jardim. */
export function EggPortrait({ look, progress }: { look: Look; progress: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = eggFrameAt(progress);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, EGG_W, EGG_H);
    drawEgg(
      (x, y, rgb) => {
        ctx.fillStyle = `#${rgb.toString(16).padStart(6, '0')}`;
        ctx.fillRect(x, y, 1, 1);
      },
      look,
      frame,
    );
  }, [look, frame]);
  return <canvas ref={ref} className="egglet" width={EGG_W} height={EGG_H} aria-hidden />;
}
