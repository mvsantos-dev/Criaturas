import { POSE } from '@core';

/**
 * O CORPO QUE ACOMPANHA A CENA.
 *
 * As tiras são desenhadas, e o desenho é intocável. Mas um chute em que o corpo não vai
 * à frente, ou um tapa em que ele não balança, é uma figurinha trocada — não é um gesto.
 * Isto só EMPURRA o desenho inteiro por alguns pixels e alguns décimos: um bote, um pulo,
 * um tremor. Nenhum pixel dela muda.
 *
 * Tudo em função de há quantos segundos a pose começou.
 */
export interface Motion {
  /** Para a frente dela, em pixels de tela. */
  forward: number;
  /** Para cima. A sombra fica. */
  hop: number;
  /** Inclinação, positiva para a frente. */
  lean: number;
  wide: number;
  tall: number;
}

const still: Motion = { forward: 0, hop: 0, lean: 0, wide: 1, tall: 1 };
const out: Motion = { ...still };

const bump = (t: number, from: number, to: number): number =>
  t <= from || t >= to ? 0 : Math.sin(((t - from) / (to - from)) * Math.PI);

export function bodyMotion(pose: number, t: number, clock: number, calm = false): Readonly<Motion> {
  if (pose < POSE.kick) return still;
  out.forward = out.hop = out.lean = 0;
  out.wide = out.tall = 1;
  switch (pose) {
    case POSE.kick: {
      // Recua, dispara, e o corpo volta do embalo.
      const wind = bump(t, 0, 0.22);
      const go = bump(t, 0.16, 0.5);
      out.forward = -4 * wind + 8 * go;
      out.lean = -0.16 * wind + 0.2 * go;
      out.hop = 4 * go;
      break;
    }
    case POSE.header: {
      const crouch = bump(t, 0, 0.14);
      const jump = bump(t, 0.1, 0.62);
      out.hop = 15 * jump;
      out.lean = 0.24 * bump(t, 0.2, 0.42);
      out.tall = 1 - 0.14 * crouch + 0.06 * jump;
      out.wide = 1 + 0.1 * crouch;
      break;
    }
    case POSE.trap:
      out.tall = 1 - 0.1 * bump(t, 0, 0.26);
      out.wide = 1 + 0.08 * bump(t, 0, 0.26);
      break;
    case POSE.cheer:
      out.hop = Math.abs(Math.sin(t * 7.5)) * 8;
      out.lean = Math.sin(t * 7.5) * 0.07;
      break;
    case POSE.laugh:
      out.lean = Math.sin(t * 19) * 0.09;
      out.hop = Math.abs(Math.sin(t * 13)) * 2.4;
      break;
    case POSE.slapped: {
      const fade = Math.max(0, 1 - t / 0.6);
      out.forward = -6 * bump(t, 0, 0.3) + Math.sin(t * 46) * 2 * fade;
      out.lean = -0.3 * bump(t, 0, 0.34);
      break;
    }
    case POSE.freeze:
      out.forward = calm ? 0 : Math.sin(clock * 74) * 0.8;
      out.tall = 1.05;
      break;
    case POSE.cower:
    case POSE.huddle:
      out.forward = calm ? 0 : Math.sin(clock * 52) * 0.5;
      out.tall = 0.93 + Math.sin(clock * 5) * 0.012;
      out.wide = 1.03;
      break;
    case POSE.scream:
      out.tall = 1 + 0.07 * Math.abs(Math.sin(t * 9));
      out.wide = 1 - 0.03 * Math.abs(Math.sin(t * 9));
      break;
    case POSE.weep:
      out.tall = 0.97 + Math.abs(Math.sin(t * 6)) * 0.03;
      break;
    case POSE.beg:
      out.hop = Math.abs(Math.sin(t * 5)) * 2;
      break;
    case POSE.brave:
      out.wide = out.tall = 1.06;
      out.forward = 3 * bump(t % 1.1, 0, 0.5);
      break;
    case POSE.hug:
      // Chega para a frente e fica, balançando devagarinho.
      out.forward = 5 * Math.min(1, t / 0.5);
      out.lean = 0.05 + Math.sin(clock * 2.2) * 0.035;
      break;
    case POSE.push: {
      const heave = bump(t % 1.1, 0.2, 0.9);
      out.forward = 3.5 * heave;
      out.lean = 0.1 + 0.08 * heave;
      break;
    }
    default:
      break;
  }
  return out;
}
