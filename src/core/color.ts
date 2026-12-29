import { clamp, clamp01 } from './math';

/**
 * COR, do jeito que o olho a vê.
 *
 * Uma espécie que muda de cor ao longo das gerações precisa de uma régua em que
 * "um passo" seja sempre um passo. Em HSL não é: o amarelo e o azul com a mesma
 * "luminosidade" são um claro e outro escuro, e uma linhagem que derivasse do
 * amarelo para o azul ficaria mais escura sem que gene nenhum tivesse mandado.
 *
 * OKLCH resolve isso — claridade, força e matiz são independentes de verdade.
 * Mora no kernel porque três lugares precisam da mesma conta: a genética decide
 * a cor, o desenho do jardim a sombreia e o retrato da ficha a sombreia de novo.
 */

const toLinear = (v: number): number =>
  v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const toGamma = (v: number): number =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;

function oklchToLinear(l: number, c: number, h: number): [number, number, number] {
  const a = c * Math.cos(h * Math.PI * 2);
  const b = c * Math.sin(h * Math.PI * 2);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

/**
 * OKLCH → 0xRRGGBB. `h` em voltas (0..1), não em graus.
 *
 * Nem toda força existe em toda claridade: um azul tão claro quanto o amarelo
 * não pode ser tão vivo. Em vez de cortar canal por canal — que muda o matiz
 * sem avisar —, a força recua até a cor caber na tela.
 */
export function oklch(l: number, c: number, h: number): number {
  const light = clamp01(l);
  let chroma = Math.max(0, c);
  let rgb = oklchToLinear(light, chroma, h);
  for (let i = 0; i < 24 && chroma > 0.002; i++) {
    if (rgb.every((v) => v >= -0.001 && v <= 1.001)) break;
    chroma *= 0.92;
    rgb = oklchToLinear(light, chroma, h);
  }
  const byte = (v: number): number => Math.round(clamp01(toGamma(clamp01(v))) * 255);
  return (byte(rgb[0]) << 16) | (byte(rgb[1]) << 8) | byte(rgb[2]);
}

/** 0xRRGGBB → [claridade, força, matiz em voltas]. */
export function toOklch(rgb: number): [number, number, number] {
  const r = toLinear(((rgb >> 16) & 255) / 255);
  const g = toLinear(((rgb >> 8) & 255) / 255);
  const b = toLinear((rgb & 255) / 255);
  const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const l = 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S;
  const a = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S;
  const bb = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
  const h = Math.atan2(bb, a) / (Math.PI * 2);
  return [l, Math.hypot(a, bb), h < 0 ? h + 1 : h];
}

/** Anda `t` do caminho mais curto entre dois matizes. */
const hueToward = (from: number, to: number, t: number): number => {
  let delta = to - from;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  return from + delta * t;
};

/** Onde moram o sol (amarelo) e a sombra (azul-violeta) na roda de cores. */
const SUN_HUE = 0.27;
const SHADE_HUE = 0.78;

/**
 * A ESCADA DE UMA COR: contorno, sombra, meio-tom, base, luz e brilho.
 *
 * Sombra de pixel art não é a mesma cor com menos luz — isso dá lama. O escuro
 * puxa para o azul e o claro puxa para o amarelo, que é o que o céu e o sol
 * fazem com qualquer coisa ao ar livre. É esta escada que dá volume a um corpo
 * de doze pixels de largura.
 */
export interface Ramp {
  line: number;
  deep: number;
  shade: number;
  base: number;
  light: number;
  shine: number;
}

export function rampOf(rgb: number): Ramp {
  const [l, c, h] = toOklch(rgb);
  const step = (dl: number, dc: number, toward: number, t: number): number =>
    oklch(clamp(l + dl, 0.05, 0.99), c * dc, hueToward(h, toward, t));
  return {
    line: oklch(
      clamp(l * 0.36, 0.14, 0.36),
      Math.min(c * 0.7, 0.09),
      hueToward(h, SHADE_HUE, 0.18),
    ),
    deep: step(-0.21, 0.92, SHADE_HUE, 0.13),
    shade: step(-0.105, 1, SHADE_HUE, 0.07),
    base: rgb,
    light: step(0.055, 0.92, SUN_HUE, 0.1),
    shine: step(0.11, 0.55, SUN_HUE, 0.15),
  };
}

/** Mistura simples de duas cores (0 = a, 1 = b). */
export function blend(a: number, b: number, t: number): number {
  const mix = (shift: number): number => {
    const from = (a >> shift) & 255;
    return Math.round(from + (((b >> shift) & 255) - from) * t);
  };
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

export const cssColor = (rgb: number): string => `#${rgb.toString(16).padStart(6, '0')}`;
