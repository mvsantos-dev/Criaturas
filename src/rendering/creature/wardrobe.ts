import { lookKey, type Look } from '@core';
import { Rectangle, Texture } from 'pixi.js';
import type { ClipCatalog } from '../anim/clipCatalog';
import { EGG_FRAMES, EGG_H, EGG_W, paintEgg } from './eggPainter';
import { CELL_W, readPose, type Pose, type Raster } from './pose';
import { CELL_OUT_H, CELL_OUT_W, PAD_TOP, PAD_X, paintStrip } from './stripPainter';

/**
 * O GUARDA-ROUPA — de "esta criatura, esta animação" para uma textura.
 *
 * 223 animações vezes sessenta corpos diferentes são treze mil tiras. Nenhuma é
 * pintada antes da hora: cada uma nasce no quadro em que alguém a usa pela
 * primeira vez, custa meio milissegundo, e fica guardada. Quem ninguém mais
 * usa é devolvido à placa de vídeo — uma linhagem que se extinguiu não pode
 * continuar ocupando memória para sempre.
 */

/** Onde o corpo dela fica no quadro pintado, em fração — o umbigo e a sola. */
export const DRESSED_ANCHOR_X = (10 + PAD_X) / CELL_OUT_W;
export const DRESSED_ANCHOR_Y = (23 + PAD_TOP) / CELL_OUT_H;
export const EGG_ANCHOR_Y = (EGG_H - 1) / EGG_H;

/**
 * As cenas de cara fechada.
 *
 * Em todas as outras o rosto é amaciado (ver `soften` em pose.ts). Aqui não: um
 * bicho com medo ou com raiva tem de parecer com medo ou com raiva.
 */
const STERN: ReadonlySet<string> = new Set([
  'ansioso',
  'assustar',
  'bravo',
  'brigar',
  'cair',
  'cairMao',
  'chorando',
  'chorarT',
  'congelar',
  'defenderAmigo',
  'defenderFilhote',
  'desculpas',
  'discutir',
  'doente',
  'empurrarOutro',
  'encolher',
  'esconderRosto',
  'estressado',
  'filhoteCai',
  'filhoteChora',
  'filhoteFoge',
  'fugir',
  'gritar',
  'irritado',
  'medo',
  'morrendo',
  'negarCarinho',
  'negarColo',
  'negarComida',
  'panico',
  'recusarComida',
  'rejeitar',
  'repreender',
  'sacudir',
  'tapa',
  'tremer',
  'triste',
]);

interface Outfit {
  frames: Texture[];
  /** Último instante em que alguém a vestiu. */
  used: number;
}

/** Tiras guardadas antes de começar a devolver as mais esquecidas. */
const MAX_OUTFITS = 900;
/** Ninguém que esteve na tela há menos que isto é devolvido. */
const KEEP_SECONDS = 20;

function toFrames(image: Raster, count: number, width: number): Texture[] {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  const pixels = ctx.createImageData(image.width, image.height);
  pixels.data.set(image.data);
  ctx.putImageData(pixels, 0, 0);
  const { source } = Texture.from(canvas);
  source.scaleMode = 'nearest';
  return Array.from(
    { length: count },
    (_unused, i) =>
      new Texture({ source, frame: new Rectangle(i * width, 0, width, image.height) }),
  );
}

function release(frames: readonly Texture[]): void {
  const source = frames[0]?.source ?? null;
  for (const frame of frames) frame.destroy();
  source?.destroy();
}

export class Wardrobe {
  private catalog: ClipCatalog = new Map();
  private readonly outfits = new Map<string, Outfit>();
  /** A pose não depende de quem veste: lê-se uma vez por animação. */
  private readonly poses = new Map<string, (Pose | null)[]>();
  private readonly keys = new WeakMap<Look, string>();
  private now = 0;

  open(catalog: ClipCatalog): void {
    this.catalog = catalog;
  }

  /** Um passo do relógio, para saber quem ainda está em uso. */
  tick(dt: number): void {
    this.now += dt;
    if (this.outfits.size <= MAX_OUTFITS) return;
    // Do mais esquecido para o mais recente, e só o bastante para caber.
    const stale = [...this.outfits.entries()]
      .filter(([, outfit]) => this.now - outfit.used > KEEP_SECONDS)
      .sort((a, b) => a[1].used - b[1].used)
      .slice(0, Math.ceil(MAX_OUTFITS / 6));
    for (const [key, outfit] of stale) {
      release(outfit.frames);
      this.outfits.delete(key);
    }
  }

  /** Os quadros de uma animação, no corpo desta criatura. */
  dress(look: Look, stage: number, clipKey: string): readonly Texture[] | null {
    const clip = this.catalog.get(clipKey);
    if (!clip) return null;
    const key = `${this.keyOf(look)}|${stage}|${clipKey}`;
    let outfit = this.outfits.get(key);
    if (!outfit) {
      let poses = this.poses.get(clipKey);
      if (!poses) {
        const stern = STERN.has(clipKey);
        poses = Array.from({ length: clip.frameCount }, (_unused, i) =>
          readPose(clip.strip, i, stern),
        );
        this.poses.set(clipKey, poses);
      }
      const image = paintStrip(clip.strip, poses, look, stage, clip.cut ?? CELL_W);
      outfit = { frames: toFrames(image, clip.frameCount, CELL_OUT_W), used: this.now };
      this.outfits.set(key, outfit);
    }
    outfit.used = this.now;
    return outfit.frames;
  }

  egg(look: Look): readonly Texture[] {
    const key = `${this.keyOf(look)}|ovo`;
    let outfit = this.outfits.get(key);
    if (!outfit) {
      outfit = { frames: toFrames(paintEgg(look), EGG_FRAMES, EGG_W), used: this.now };
      this.outfits.set(key, outfit);
    }
    outfit.used = this.now;
    return outfit.frames;
  }

  dispose(): void {
    for (const outfit of this.outfits.values()) release(outfit.frames);
    this.outfits.clear();
    this.poses.clear();
    this.catalog = new Map();
  }

  private keyOf(look: Look): string {
    let key = this.keys.get(look);
    if (key === undefined) {
      key = lookKey(look);
      this.keys.set(look, key);
    }
    return key;
  }
}
