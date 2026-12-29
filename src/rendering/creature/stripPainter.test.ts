import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ANCESTRAL_LOOK, COAT, CREST, EARS, TAIL, type Look } from '@core';
import { readRaster } from '../anim/inkWidth';
import { CELL_GAP, CELL_W, PART, readPose, type Raster } from './pose';
import { CELL_OUT_H, CELL_OUT_W, STAGE, paintStrip } from './stripPainter';
import { EGG_FRAMES, EGG_H, EGG_W, eggFrameAt, paintEgg } from './eggPainter';

/**
 * O CORPO PINTADO SOBRE A ANIMAÇÃO.
 *
 * A aposta deste módulo é que as 1115 imagens desenhadas à mão são todas o mesmo
 * boneco, e que dá para ler onde ele está em cada uma. Se em UMA delas o rosto
 * não for achado, aquela criatura vira o Tintim amarelo por um décimo de segundo
 * no meio de um gesto — um defeito que ninguém sabe descrever e todo mundo vê.
 */
const ROOT = fileURLToPath(new URL('../../assets/creatures/animations', import.meta.url));
const strips = new Map<string, Raster>();
for (const folder of readdirSync(ROOT)) {
  if (folder.includes('.')) continue;
  for (const file of readdirSync(`${ROOT}/${folder}`)) {
    if (file.endsWith('.png'))
      strips.set(file.split('--')[1]!, readRaster(`${ROOT}/${folder}/${file}`, 4));
  }
}
const framesOf = (strip: Raster): number =>
  Math.round((strip.width + CELL_GAP) / (CELL_W + CELL_GAP));

const paint = (key: string, look: Look, stage: number = STAGE.adult): Raster => {
  const strip = strips.get(key)!;
  const poses = Array.from({ length: framesOf(strip) }, (_u, i) => readPose(strip, i));
  return paintStrip(strip, poses, look, stage);
};
const inked = (image: Raster): number => {
  let n = 0;
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i]! > 0) n += 1;
  return n;
};

describe('a pose é lida em todos os quadros', () => {
  it('acha o rosto nas 223 tiras, sem exceção', () => {
    expect(strips.size).toBe(223);
    const missing: string[] = [];
    let total = 0;
    for (const [key, strip] of strips) {
      for (let f = 0; f < framesOf(strip); f++) {
        total += 1;
        const pose = readPose(strip, f);
        if (!pose || pose.parts.filter((p) => p === PART.head).length < 20)
          missing.push(`${key}:${f}`);
      }
    }
    expect(total).toBeGreaterThan(1100);
    expect(missing, 'quadros sem rosto').toEqual([]);
  });

  it('o manequim branco das cenas de convívio não vai para a tela', () => {
    // Nas tiras de "com amigo" a folha marca o lugar dele com um boneco. No
    // jardim o amigo está lá em pessoa.
    const PALE = [0xff, 0xf6, 0xe0].join();
    for (const key of ['conversar', 'acenar', 'seguirAmigo', 'cortejar']) {
      const image = paint(key, ANCESTRAL_LOOK);
      let pale = 0;
      for (let i = 0; i < image.data.length; i += 4) {
        const right = (i / 4) % CELL_OUT_W > 28;
        if (right && image.data[i + 3]! > 0 && [...image.data.slice(i, i + 3)].join() === PALE)
          pale += 1;
      }
      expect(pale, `${key}: sobrou boneco`).toBeLessThan(8);
    }
  });
});

describe('o corpo vem do genoma, o gesto vem da folha', () => {
  it('a mesma aparência dá sempre exatamente o mesmo desenho', () => {
    expect([...paint('idle', ANCESTRAL_LOOK).data]).toEqual([
      ...paint('idle', ANCESTRAL_LOOK).data,
    ]);
  });

  it('cada orelha, cauda, crista e pelagem muda a silhueta', () => {
    const silhouette = (look: Look): string => {
      const { data } = paint('idle', look);
      let mask = '';
      for (let i = 3; i < data.length; i += 4) mask += data[i]! > 0 ? '#' : '.';
      return mask;
    };
    const seen = new Set<string>();
    const looks: Look[] = [];
    for (const ears of Object.values(EARS)) looks.push({ ...ANCESTRAL_LOOK, ears });
    for (const tail of Object.values(TAIL)) if (tail) looks.push({ ...ANCESTRAL_LOOK, tail });
    for (const crest of Object.values(CREST)) if (crest) looks.push({ ...ANCESTRAL_LOOK, crest });
    for (const coat of [COAT.fluffy, COAT.woolly]) looks.push({ ...ANCESTRAL_LOOK, coat });
    for (const look of looks) seen.add(silhouette(look));
    expect(seen.size, 'dois corpos diferentes com o mesmo recorte').toBe(looks.length);
  });

  it('nada do corpo é cortado pela borda do quadro, na maior das criaturas', () => {
    // Galhada, cauda peluda e lã juntas: é a silhueta mais larga que existe.
    const biggest: Look = {
      ...ANCESTRAL_LOOK,
      ears: EARS.antlers,
      tail: TAIL.bushy,
      coat: COAT.woolly,
    };
    const image = paint('idle', biggest);
    for (let x = 0; x < image.width; x++) {
      expect(image.data[x * 4 + 3], `tinta na primeira linha, coluna ${x}`).toBe(0);
    }
    expect(image.height).toBe(CELL_OUT_H);
  });

  it('filhote de chifre ainda não tem chifre', () => {
    const horned: Look = { ...ANCESTRAL_LOOK, ears: EARS.antlers };
    expect(inked(paint('idle', horned, STAGE.baby))).toBeLessThan(
      inked(paint('idle', horned)) * 0.9,
    );
  });
});

describe('a casca conta quem está dentro', () => {
  it('cada corpo tem a sua, e a mesma sempre', () => {
    const blue: Look = { ...ANCESTRAL_LOOK, body: 0x3a8ad0, mark: 0x204080 };
    expect([...paintEgg(blue).data]).toEqual([...paintEgg(blue).data]);
    expect([...paintEgg(blue).data]).not.toEqual([...paintEgg(ANCESTRAL_LOOK).data]);
    expect(paintEgg(blue).width).toBe(EGG_W * EGG_FRAMES);
    expect(paintEgg(blue).height).toBe(EGG_H);
  });

  it('só racha no fim, e percorre todos os quadros até abrir', () => {
    expect(eggFrameAt(0, 0.8)).toBe(0);
    expect(eggFrameAt(0.79, 0.8)).toBe(0);
    const seen = new Set<number>();
    for (let t = 0.8; t <= 1; t += 0.005) seen.add(eggFrameAt(t, 0.8));
    expect([...seen]).toEqual([1, 2, 3, 4, 5]);
    expect(eggFrameAt(1, 0.8)).toBe(EGG_FRAMES - 1);
  });
});
