import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  EGG_FRAMES,
  EGG_H,
  EGG_W,
  eggFrameAt,
  FACE,
  FACES,
  HEAD_H,
  HEAD_W,
  type FaceId,
  ANCESTRAL_LOOK,
  COAT,
  CREST,
  EARS,
  PART,
  TAIL,
  type Look,
} from '@core';
import { readRaster } from '../anim/inkWidth';
import { CLIP_FACE } from './clipFaces';
import { CELL_GAP, CELL_H, CELL_W, readPose, type Raster } from './pose';
import { CELL_OUT_H, CELL_OUT_W, PAD_TOP, PAD_X, STAGE, paintStrip } from './stripPainter';
import { paintEgg } from './eggPainter';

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
  return paintStrip(strip, poses, { look, stage });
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

describe('a cara é a de sempre', () => {
  it('o primeiro de todos sai idêntico à folha original, pixel por pixel', () => {
    // O estilo do jogo é este bichinho: cor chapada, sem contorno, olho de três
    // por três. Já se tentou "melhorar" isso com volume e sombreado, e o autor
    // do jogo pediu de volta. Este teste é o pedido dele, por escrito.
    for (const key of ['idle', 'caminhar', 'correr', 'olharLados', 'virarDir']) {
      const strip = strips.get(key)!;
      const image = paint(key, ANCESTRAL_LOOK);
      let different = 0;
      for (let f = 0; f < framesOf(strip); f++) {
        for (let y = 0; y < CELL_H; y++) {
          for (let x = 0; x < CELL_W; x++) {
            const from = (y * strip.width + f * (CELL_W + CELL_GAP) + x) * 4;
            const to = ((y + PAD_TOP) * image.width + f * CELL_OUT_W + x + PAD_X) * 4;
            const alpha = strip.data[from + 3]!;
            // A sombra é do jardim, não do bicho.
            if (alpha > 0 && alpha < 128) continue;
            if (alpha !== image.data[to + 3]) different += 1;
            else if (alpha > 0) {
              for (let c = 0; c < 3; c++) {
                if (strip.data[from + c] !== image.data[to + c]) {
                  different += 1;
                  break;
                }
              }
            }
          }
        }
      }
      expect(different, `${key}: pixels diferentes da folha`).toBe(0);
    }
  });

  it('cada emoção tem um rosto que não é o de outra', () => {
    const drawn = new Map<string, string>();
    for (const [name, id] of Object.entries(FACE)) {
      const face = FACES[id].frames[0]!.join('/');
      expect(drawn.get(face), `${name} tem a cara de outra emoção`).toBeUndefined();
      drawn.set(face, name);
      for (const frame of FACES[id].frames) {
        expect(frame, name).toHaveLength(HEAD_H);
        for (const row of frame) expect(row, name).toHaveLength(HEAD_W);
      }
    }
  });

  it('triste e bravo não se confundem: a sobrancelha cai para lados opostos', () => {
    const brow = (id: FaceId): [number, number] => {
      const [top] = FACES[id].frames[0]!;
      return [top.indexOf('K'), top.lastIndexOf('K')];
    };
    const [sadLeft, sadRight] = brow(FACE.sad);
    const [angryLeft, angryRight] = brow(FACE.angry);
    // Na tristeza, a ponta alta está no meio da testa; na raiva, nas beiradas.
    expect(sadLeft).toBeGreaterThan(angryLeft);
    expect(sadRight).toBeLessThan(angryRight);
  });

  it('o humor muda o rosto de quem só está andando, e não a boca de quem mastiga', () => {
    const wear = (key: string, mood: FaceId) => {
      const strip = strips.get(key)!;
      const poses = Array.from({ length: framesOf(strip) }, (_u, i) => readPose(strip, i)!);
      return { poses, image: paintStrip(strip, poses, { look: ANCESTRAL_LOOK, mood }) };
    };
    const walking = (mood: FaceId): string => wear('caminhar', mood).image.data.join();
    expect(walking(FACE.sad) === walking(FACE.calm)).toBe(false);
    expect(walking(FACE.sad) === walking(FACE.angry)).toBe(false);

    const calm = wear('comer', FACE.calm);
    const sad = wear('comer', FACE.sad);
    calm.poses.forEach((pose, f) => {
      if (pose.calmMouth) return;
      for (let v = 5; v < HEAD_H; v++) {
        const y = pose.headY + v + PAD_TOP;
        const x = f * CELL_OUT_W + pose.headX + PAD_X;
        const row = ({ data, width }: Raster): string =>
          data.slice((y * width + x) * 4, (y * width + x + HEAD_W) * 4).join();
        expect(row(sad.image), `boca do quadro ${f}`).toBe(row(calm.image));
      }
    });
  });

  it('toda cena de emoção citada na tabela existe na folha', () => {
    for (const key of Object.keys(CLIP_FACE)) expect(strips.has(key), key).toBe(true);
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
