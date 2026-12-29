import { FEEL_ART, FEEL_INK, type Feel } from '@core';
import { Container, Graphics, Text } from 'pixi.js';

/**
 * OS BALÕES DE FALA.
 *
 * A palavra era um texto solto que nascia dezesseis pixels acima do pé de quem
 * falou e subia dali. De longe, passava. De perto — que é onde se olha uma
 * criatura de quem se gosta — dezesseis pixels é a barriga, e a palavra saía POR
 * CIMA DO ROSTO dela, no único instante em que o jogador queria ver o rosto.
 *
 * Um balão de verdade resolve isto e mais duas coisas. Ele tem DONO: fica preso
 * na cabeça de quem disse e anda junto, então numa roda de amigas dá para saber
 * quem falou. E tem o tamanho da TELA, não o do mundo: lê-se igual de longe e de
 * perto.
 *
 * O desenho é o dos balões do artista — creme, contorno escuro, quina comida,
 * rabicho embaixo — porque quem fala dentro dele é um bicho dele.
 */

export type SpeechTone =
  /** Uma criatura falando na língua dela. */
  | 'creature'
  /** Uma criatura falando COM VOCÊ: tem moldura dourada, para ser notada. */
  | 'plea'
  /** Você falando. Sem rabicho: a voz vem de cima. */
  | 'god'
  /** Não é fala: é o jogo contando, em letra miúda, por que ela não foi. */
  | 'note'
  /** Não é fala: é o que ela sente, num desenho, dentro de uma nuvem. */
  | 'thought';

export interface Speech {
  text: string;
  /** Uma segunda linha, menor: a tradução, quando você já a decifrou. */
  under?: string | undefined;
  tone?: SpeechTone;
  /** O desenho, num pensamento. */
  feel?: Feel;
  /** Segundos no ar. */
  life?: number;
}

interface Bubble {
  view: Container;
  speaker: number;
  /** Recado e fala da mesma criatura convivem: um não apaga o outro. */
  note: boolean;
  thought: boolean;
  x: number;
  y: number;
  text: string;
  width: number;
  height: number;
  age: number;
  life: number;
  /** Quanto este balão subiu para não ficar em cima do vizinho. */
  lift: number;
}

/** Um pixel do balão, em pixels de tela. */
const DOT = 2;
const FADE = 0.45;
const POP = 0.16;
const LIFE = 4;
/** Mais que isto na tela ao mesmo tempo não é conversa, é ruído. */
const CROWD = 9;
/** E pensamentos, menos: seis nuvens já contam como está o jardim. */
const THOUGHTS = 6;

const COLORS: Record<SpeechTone, { edge: number; fill: number; ink: number; soft: number }> = {
  creature: { edge: 0x241a12, fill: 0xfdf6dc, ink: 0x3a2c1e, soft: 0x8a6f4e },
  plea: { edge: 0x9a5b12, fill: 0xfff1b8, ink: 0x4a2c08, soft: 0x9a6a20 },
  god: { edge: 0x2b3a63, fill: 0xeaf2ff, ink: 0x24325c, soft: 0x5a6b9c },
  thought: { edge: 0x5a4a5e, fill: 0xffffff, ink: 0x3a2c1e, soft: 0x8a6f4e },
  note: { edge: 0x2a1d15, fill: 0x3d2b20, ink: 0xfff3d8, soft: 0xd8c4a0 },
};

export class SpeechBubbles {
  private readonly alive: Bubble[] = [];

  constructor(private readonly layer: Container) {}

  /**
   * Põe uma fala no ar. `speaker` negativo = a fala é do lugar, não de alguém.
   *
   * Uma criatura diz uma coisa por vez: a fala nova toma o lugar da anterior, e
   * a MESMA fala repetida só renova o tempo — palavras iguais empilhadas sobre a
   * mesma cabeça são o desenho de um jogo travado.
   */
  say(speaker: number, x: number, y: number, speech: Speech): boolean {
    const note = speech.tone === 'note';
    const thought = speech.tone === 'thought';
    // Quem está falando não precisa de nuvem.
    if (thought && this.alive.some((b) => b.speaker === speaker && !b.thought)) return false;
    const mine =
      speaker >= 0
        ? this.alive.find((b) => b.speaker === speaker && b.note === note)
        : this.alive.find((b) => b.speaker < 0 && Math.hypot(b.x - x, b.y - y) < 24);
    if (mine && mine.text === speech.text) {
      mine.life = Math.max(mine.life, mine.age + 2);
      return false;
    }
    if (mine) this.drop(mine);
    if (thought && this.alive.filter((b) => b.thought).length >= THOUGHTS) return false;
    // Lotado: quem PEDE alguma coisa a você passa na frente de quem conversa.
    if (this.alive.length >= CROWD) {
      const cloud = this.alive.find((b) => b.thought);
      if (thought || (!cloud && (!speech.tone || speech.tone === 'creature'))) return false;
      this.drop(cloud ?? this.alive[0]!);
    }

    const { view, width, height } = draw(speech);
    this.layer.addChild(view);
    this.alive.push({
      view,
      speaker,
      note,
      thought,
      x,
      y,
      text: speech.text,
      width,
      height,
      age: 0,
      life: speech.life ?? LIFE,
      lift: 0,
    });
    return true;
  }

  /**
   * Um quadro. `locate` diz onde está o topo da cabeça de cada uma; quem saiu
   * de cena deixa o balão onde ele estava até sumir.
   */
  update(
    dt: number,
    zoom: number,
    locate: (speaker: number) => { x: number; y: number } | null,
    /** A plaquinha do nome, que fica por cima de tudo: ninguém fala atrás dela. */
    plate: { x: number; y: number; width: number; height: number } | null = null,
  ): void {
    // De muito longe o balão encolhe um pouco: em tamanho cheio ele cobriria o
    // bando inteiro que está falando.
    const scale = Math.min(1, Math.max(0.72, zoom / 1.8)) / zoom;
    for (let i = this.alive.length - 1; i >= 0; i--) {
      const bubble = this.alive[i]!;
      bubble.age += dt;
      if (bubble.age >= bubble.life) {
        this.drop(bubble);
        continue;
      }
      if (bubble.speaker >= 0) {
        const head = locate(bubble.speaker);
        if (head) {
          bubble.x = head.x;
          bubble.y = head.y;
        }
      }
    }

    // DOIS BALÕES NÃO SE ATROPELAM: o mais novo sobe até caber.
    for (let i = 0; i < this.alive.length; i++) {
      const bubble = this.alive[i]!;
      let wanted = 0;
      if (
        plate &&
        Math.abs(plate.x - bubble.x) < plate.width / 2 + (bubble.width / 2) * scale &&
        bubble.y > plate.y - plate.height &&
        bubble.y - bubble.height * scale < plate.y
      ) {
        wanted = bubble.y - (plate.y - plate.height);
      }
      for (let tries = 0; tries < 4; tries++) {
        const clash = this.alive.find(
          (other, j) =>
            j < i &&
            Math.abs(other.x - bubble.x) < ((other.width + bubble.width) / 2 + 4) * scale &&
            Math.abs(other.y - other.lift - (bubble.y - wanted)) <
              ((other.height + bubble.height) / 2 + 4) * scale,
        );
        if (!clash) break;
        wanted = bubble.y - (clash.y - clash.lift) + (clash.height + 5) * scale;
      }
      bubble.lift += (wanted - bubble.lift) * Math.min(1, dt * 10);

      const born = Math.min(1, bubble.age / POP);
      // Um pulinho ao nascer: passa do tamanho e volta.
      const pop = born < 1 ? 0.6 + 0.55 * born - 0.15 * born * born : 1;
      bubble.view.scale.set(scale * pop);
      bubble.view.position.set(bubble.x, bubble.y - bubble.lift);
      bubble.view.alpha = Math.min(1, (bubble.life - bubble.age) / FADE);
    }
  }

  clear(): void {
    while (this.alive.length > 0) this.drop(this.alive[0]!);
  }

  private drop(bubble: Bubble): void {
    const i = this.alive.indexOf(bubble);
    if (i >= 0) this.alive.splice(i, 1);
    this.layer.removeChild(bubble.view);
    bubble.view.destroy({ children: true });
  }
}

/** Desenha o balão com o pé do rabicho em (0, 0). */
function draw(speech: Speech): { view: Container; width: number; height: number } {
  if (speech.tone === 'thought' && speech.feel) return cloud(speech.feel);
  const tone = speech.tone ?? 'creature';
  const color = COLORS[tone];
  const view = new Container();

  const line = (text: string, size: number, fill: number, weight: 'bold' | 'normal'): Text => {
    const label = new Text({
      text,
      style: {
        fontFamily: 'ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace',
        fontSize: size,
        fontWeight: weight,
        fill,
      },
      // Texto fino num jogo de pixel grande serrilha: rasterizado ao triplo.
      resolution: 3,
    });
    label.anchor.set(0.5, 0);
    return label;
  };
  const main =
    tone === 'note'
      ? line(speech.text, 11, color.ink, 'normal')
      : line(speech.text, 14, color.ink, 'bold');
  const under = speech.under ? line(speech.under, 10, color.soft, 'normal') : null;

  const inner = Math.max(main.width, under?.width ?? 0) + 14;
  const width = Math.ceil(inner / (DOT * 2)) * DOT * 2 + DOT * 2;
  const height =
    Math.ceil((main.height + (under ? under.height - 1 : 0) + 6) / DOT) * DOT + DOT * 2;
  const tail = tone === 'god' || tone === 'note' ? 0 : DOT * 3;
  const top = -height - tail;
  const left = -width / 2;

  const box = new Graphics();
  // Quina comida: três retângulos cruzados em vez de um arredondado liso.
  const plate = (inset: number, fill: number): void => {
    box
      .rect(left + inset + DOT, top + inset, width - (inset + DOT) * 2, height - inset * 2)
      .rect(left + inset, top + inset + DOT, width - inset * 2, height - (inset + DOT) * 2)
      .fill(fill);
  };
  plate(0, color.edge);
  plate(DOT, color.fill);
  if (tail > 0) {
    box
      .rect(-DOT * 2, -tail - DOT, DOT * 4, DOT)
      .fill(color.fill)
      .rect(-DOT * 2, -tail, DOT * 4, DOT)
      .fill(color.edge)
      .rect(-DOT, -tail - DOT, DOT * 2, DOT * 2)
      .fill(color.fill)
      .rect(-DOT, -tail + DOT, DOT * 2, DOT)
      .fill(color.edge);
  }
  main.position.set(0, top + DOT + 2);
  if (under) under.position.set(0, top + DOT + 1 + main.height);

  view.addChild(box, main);
  if (under) view.addChild(under);
  return { view, width, height };
}

/**
 * A NUVEM: um pensamento, e não uma fala.
 *
 * Balão com rabicho é o que se DIZ. O que se sente vem numa nuvem de bolinhas
 * subindo — todo mundo que leu um gibi sabe a diferença, e não é preciso explicar.
 */
const PUFF = [
  '....eeeee.eeee...',
  '..eefffffeffffe..',
  '.efffffffffffffe.',
  '.efffffffffffffe.',
  'efffffffffffffffe',
  'efffffffffffffffe',
  'efffffffffffffffe',
  'efffffffffffffffe',
  'efffffffffffffffe',
  'efffffffffffffffe',
  'efffffffffffffffe',
  '.efffffffffffffe.',
  '.efffffffffffffe.',
  '..eeffffefffffe..',
  '....eeeeeeeeee...',
  '.................',
  '.......eee.......',
  '.......efe.......',
  '.......eee.......',
  '.................',
  '........e........',
];

/** Maior que o de um balão: é para se ler do outro lado do lago. */
const PUFF_DOT = 3;

function cloud(feel: Feel): { view: Container; width: number; height: number } {
  const view = new Container();
  const box = new Graphics();
  const width = PUFF[0]!.length * PUFF_DOT;
  const height = PUFF.length * PUFF_DOT;
  const paint = (
    rows: readonly string[],
    left: number,
    top: number,
    ink: (c: string) => number | undefined,
  ): void => {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = ink(row[x]!);
        if (color === undefined) continue;
        box.rect(left + x * PUFF_DOT, top + y * PUFF_DOT, PUFF_DOT, PUFF_DOT).fill(color);
      }
    });
  };
  paint(PUFF, -width / 2, -height, (c) =>
    c === 'e' ? COLORS.thought.edge : c === 'f' ? COLORS.thought.fill : undefined,
  );
  paint(FEEL_ART[feel], -4.5 * PUFF_DOT, -height + PUFF_DOT * 3, (c) => FEEL_INK[c]);
  view.addChild(box);
  return { view, width, height };
}
