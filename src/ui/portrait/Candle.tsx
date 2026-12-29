import { useEffect, useRef } from 'react';
import { CREST, EARS, FACE, STAGE, STANDING_STANCE, TAIL, drawFigure, type Look } from '@core';

/**
 * O OVO CONTRA A LUZ.
 *
 * Quem cria galinha faz isto de verdade: põe uma lanterna atrás da casca e olha a
 * sombra. Aqui a sombra é a da própria criatura, desenhada pelo mesmo traço que vai
 * desenhá-la depois — só que numa cor só, e com o que ainda não se formou de fora.
 */
const W = 30;
const H = 34;
const ROWS = [
  8, 12, 16, 18, 20, 22, 22, 24, 24, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 26, 26, 26, 24,
  22, 20, 16,
];
const GLOW = [0xffd98a, 0xffc766, 0xf5ab4b] as const;
const SHADOW = [0xd98c3a, 0xa85e2c, 0x8a4524] as const;

export function Candle({
  look,
  clarity,
  progress,
}: {
  look: Look;
  clarity: number;
  progress: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ look, clarity, progress });
  latest.current = { look, clarity, progress };

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const image = ctx.createImageData(W, H);
    let raf = 0;
    let last = 0;
    const draw = (now: number): void => {
      raf = requestAnimationFrame(draw);
      if (now - last < 66) return;
      last = now;
      paint(image.data, latest.current, now / 1000);
      ctx.putImageData(image, 0, 0);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="candle" width={W} height={H} aria-hidden />;
}

function paint(
  data: Uint8ClampedArray,
  { look, clarity, progress }: { look: Look; clarity: number; progress: number },
  time: number,
): void {
  data.fill(0);
  const put = (x: number, y: number, rgb: number): void => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    data[i] = (rgb >> 16) & 255;
    data[i + 1] = (rgb >> 8) & 255;
    data[i + 2] = rgb & 255;
    data[i + 3] = 255;
  };
  const top = 3;
  const inside = (x: number, y: number): boolean => {
    const width = ROWS[y - top];
    return width !== undefined && Math.abs(x + 0.5 - W / 2) < width / 2 - 1;
  };
  // A luz respira.
  const swell = Math.sin(time * 1.6) * 0.6;
  ROWS.forEach((width, row) => {
    const y = top + row;
    for (let i = 0; i < width; i++) {
      const x = (W - width) / 2 + i;
      const far = Math.hypot((x + 0.5 - W / 2) / 12, (y - 18) / 14);
      put(x, y, GLOW[far < 0.42 + swell * 0.06 ? 0 : far < 0.8 ? 1 : 2]!);
    }
  });

  // O coração: a única coisa que se vê no começo, e bate até o fim.
  const beat = time % 1.1 < 0.14 || (time % 1.1 > 0.26 && time % 1.1 < 0.38);
  const shade = SHADOW[Math.min(2, clarity)]!;
  if (clarity === 0) {
    const radius = 3 + (progress / 0.22) * 2.4 + (beat ? 0.6 : 0);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (Math.hypot((x - 15) / 1.15, y - 19) < radius) put(x, y, shade);
      }
    }
  } else {
    // Mexendo: perto da hora ela não para quieta.
    const restless = clarity >= 3 ? 5 : 1.1;
    const push = Math.round(Math.sin(time * restless) * (clarity >= 3 ? 1.2 : 0.8));
    const shape: Look =
      clarity === 1
        ? { ...look, ears: EARS.round, tail: TAIL.none, crest: CREST.none, coat: 0 }
        : look;
    const dx = 15 - STANDING_STANCE.headX - 6 + push;
    const dy = 17 - STANDING_STANCE.headY;
    drawFigure(
      (x, y) => {
        if (inside(x + dx, y + dy)) put(x + dx, y + dy, shade);
      },
      STANDING_STANCE,
      { look: shape, stage: STAGE.baby, frame: 0, face: FACE.asleep },
    );
  }
  if (beat)
    for (const [x, y] of [
      [14, 23],
      [16, 23],
      [15, 24],
    ] as const)
      put(x, y, 0xe0566a);
}
