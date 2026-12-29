import type { NoiseKind } from '@world';
import type { Burst, Renderer } from '@rendering';

/**
 * O QUE UM BARULHO FAZ NA TELA.
 *
 * O som é do mesmo nome e quem o toca é o áudio. Isto é a outra metade: a poeira, o
 * estalo, o tremor — e é por saírem os dois do MESMO bilhete que a pedra não bate em
 * silêncio nem levanta poeira antes de chegar.
 */
interface Mark {
  burst?: Burst;
  /** Pixels de tremor na força máxima. */
  jolt?: number;
  /** Anéis no chão. */
  ring?: { reach: number; color: number };
  /** Só acima desta força: a bola rolando não solta faísca. */
  from?: number;
}

const MARKS: Partial<Record<NoiseKind, Mark>> = {
  thud: { burst: 'thud', jolt: 3.4 },
  crumble: { burst: 'rubble', jolt: 1.6 },
  scrape: { burst: 'scrape' },
  kick: { burst: 'smack' },
  header: { burst: 'smack' },
  bounce: { burst: 'scrape', from: 0.45 },
  clack: { burst: 'smack', from: 0.3 },
  splash: { burst: 'splash' },
  cheer: { burst: 'cheer' },
  slap: { burst: 'smack', jolt: 2.2 },
  roar: { jolt: 9, ring: { reach: 190, color: 0xff6a4a } },
  faint: { burst: 'thud' },
  rise: { burst: 'shadow', jolt: 5 },
  bite: { burst: 'smack', jolt: 4 },
  burn: { burst: 'ember' },
  warp: { ring: { reach: 34, color: 0xb98cf0 } },
  fizz: { burst: 'splash' },
  sneeze: { burst: 'sneeze' },
  queasy: { burst: 'queasy' },
  fever: { burst: 'fever' },
  pluck: { burst: 'leaf' },
  music: { ring: { reach: 135, color: 0xffd98a } },
};

export function markNoise(
  renderer: Renderer,
  kind: NoiseKind,
  x: number,
  y: number,
  strength: number,
): void {
  const mark = MARKS[kind];
  if (!mark || strength < (mark.from ?? 0)) return;
  if (mark.burst) renderer.burst(mark.burst, x, y);
  if (mark.ring) renderer.wave(x, y, mark.ring.reach, mark.ring.color);
  if (mark.jolt) {
    // Longe da vista, o chão não treme.
    const at = renderer.onScreen(x, y);
    const near = Math.max(0, 1.4 - Math.max(Math.abs(at.x), Math.abs(at.y)));
    renderer.jolt(mark.jolt * strength * Math.min(1, near));
  }
}
