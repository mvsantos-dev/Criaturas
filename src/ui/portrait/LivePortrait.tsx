import { useEffect, useRef } from 'react';
import { FACE, type Look } from '@core';
import { faceOf, type Feeling } from './expression';
import { paintBackdrop } from './backdrop';
import { paintShell } from './paintShell';
import { CALM, PORTRAIT_H, PORTRAIT_W, paintPortrait } from './paintPortrait';

/** O olhar anda em degraus de um pixel, como tudo nela. */
const stepOf = (value: number): number => (value > 0.34 ? 1 : value < -0.34 ? -1 : 0);

/** Quadros por segundo do retrato. Pixel art respira melhor devagar. */
const FPS = 14;
/** Quanto tempo ela espera o seu mouse antes de voltar a olhar o mundo. */
const STARE = 3.5;

const pointer = { x: 0, y: 0, at: -Infinity };
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.at = performance.now() / 1000;
    },
    { passive: true },
  );
}

/** A tela e o buffer em que se pinta. O fundo é apagado a cada quadro. */
function screenOf(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(PORTRAIT_W, PORTRAIT_H);
  return { ctx, image };
}

interface LivePortraitProps {
  look: Look;
  stage: number;
  feeling: Feeling;
  place: number;
  darkness: number;
  rain: number;
  /** 0..1 enquanto está na casca; -1 depois. */
  egg?: number;
  onTouch?: () => void;
}

/**
 * ELA, DE PERTO E VIVA.
 *
 * Pisca quando quer, respira, abana a cauda, e procura o seu cursor com os
 * olhos. É a coisa mais simples da tela e a que mais trabalha: um bicho que te
 * acompanha com o olhar deixa de ser um desenho.
 *
 * O React entrega o que mudou e sai do caminho; quem anima é um relógio próprio.
 */
export function LivePortrait(props: LivePortraitProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const canvas = ref.current;
    const screen = canvas && screenOf(canvas);
    if (!canvas || !screen) return;

    let raf = 0;
    let last = 0;
    let blinkAt = 1.5;
    let blinkFor = 0;
    let glanceX = 0;
    let glanceY = 0;
    let glanceAt = 0;
    let gazeX = 0;
    let gazeY = 0;

    const draw = (now: number): void => {
      raf = requestAnimationFrame(draw);
      const time = now / 1000;
      const dt = time - last;
      if (dt < 1 / FPS) return;
      last = time;
      const { look, stage, feeling, place, darkness, rain } = latest.current;
      const face = faceOf(feeling);

      if (time > blinkAt) {
        blinkFor = 0.13;
        // De vez em quando, duas seguidas.
        blinkAt = time + (Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 4);
      }
      blinkFor -= dt;

      const box = canvas.getBoundingClientRect();
      let wantX: number;
      let wantY: number;
      // Quem tem medo de você olha para o lado.
      const shy = feeling.bond < -0.25 || feeling.scar > 0.4;
      if (time - pointer.at < STARE) {
        const dx = pointer.x - (box.left + box.width / 2);
        const dy = pointer.y - (box.top + box.height / 2);
        const far = Math.hypot(dx, dy) || 1;
        const pull = Math.min(1, far / 160);
        wantX = (dx / far) * pull * (shy ? -1 : 1);
        wantY = (dy / far) * pull;
      } else {
        if (time > glanceAt) {
          glanceAt = time + 1.2 + Math.random() * 2.6;
          glanceX = Math.random() < 0.4 ? 0 : Math.random() * 2 - 1;
          glanceY = Math.random() < 0.6 ? 0 : Math.random() - 0.4;
        }
        wantX = glanceX;
        wantY = glanceY;
      }
      const ease = Math.min(1, dt * 9);
      gazeX += (wantX - gazeX) * ease;
      gazeY += (wantY - gazeY) * ease;

      const asleep = face === FACE.asleep;
      const pace = asleep ? 1.4 : feeling.fear > 0.5 ? 9 : 2.6;
      const breath = Math.sin(time * pace);
      const { data } = screen.image;
      paintBackdrop(data, place, darkness, rain, time);
      const { egg = -1 } = latest.current;
      if (egg >= 0) {
        paintShell(data, look, egg, feeling.affection, time);
        screen.ctx.putImageData(screen.image, 0, 0);
        return;
      }
      // A boca se mexe devagar no sono e depressa no susto.
      const frame = Math.floor((time * pace) / 4) % 2;
      paintPortrait(
        data,
        look,
        stage,
        {
          face,
          frame,
          glance: { x: stepOf(gazeX), y: stepOf(gazeY) },
          blink: blinkFor > 0,
          bob: breath > 0.3 ? 1 : 0,
          dirt: feeling.dirt,
        },
        Math.sin(time * 1.1) > 0.75,
      );
      if (asleep) drawSnore(data, time);
      screen.ctx.putImageData(screen.image, 0, 0);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={ref}
      className="portrait"
      width={PORTRAIT_W}
      height={PORTRAIT_H}
      onPointerDown={() => latest.current.onTouch?.()}
      aria-hidden
    />
  );
}

const Z = ['###', '.#.', '###'];

/** O “z” do sono, com o mesmo pixel do cenário. */
function drawSnore(data: Uint8ClampedArray, time: number): void {
  for (let i = 0; i < 2; i++) {
    const t = (time * 0.4 + i * 0.5) % 1;
    const x0 = Math.round(28 + t * 4);
    const y0 = Math.round(12 - t * 12);
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        if (Z[y >> 1]![x >> 1] !== '#') continue;
        const px = x0 * 2 + x;
        const py = y0 * 2 + y;
        if (px < 0 || py < 0 || px >= PORTRAIT_W || py >= PORTRAIT_H) continue;
        const at = (py * PORTRAIT_W + px) * 4;
        data[at] = 255;
        data[at + 1] = 253;
        data[at + 2] = 240;
        data[at + 3] = 255;
      }
    }
  }
}

/**
 * Um retrato parado, para a família e para a árvore da vida.
 *
 * `gone` é quem já se foi: a mesma cara, de olhos fechados e em tom de
 * lembrança. Não é uma lápide — é uma fotografia antiga.
 */
export function StillPortrait({
  look,
  stage = 1,
  gone = false,
}: {
  look: Look;
  stage?: number;
  gone?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const screen = canvas && screenOf(canvas);
    if (!screen) return;
    paintPortrait(screen.image.data, look, stage, {
      ...CALM,
      face: gone ? FACE.asleep : FACE.calm,
    });
    screen.ctx.putImageData(screen.image, 0, 0);
  }, [look, stage, gone]);
  return (
    <canvas
      ref={ref}
      className={gone ? 'still still--gone' : 'still'}
      width={PORTRAIT_W}
      height={PORTRAIT_H}
      aria-hidden
    />
  );
}
