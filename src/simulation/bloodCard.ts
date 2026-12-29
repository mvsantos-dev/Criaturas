import { CHEM, CHEM_COUNT, GERMS, GERM_COUNT, REMEDY, clamp01, type RemedyId } from '@core';
import { defineComponent, type World } from '@engine';

/**
 * A FICHA DO SANGUE: o que há nele, e o que dá para dizer dela por isso.
 *
 * Separada de quem o faz correr (`blood.ts`) porque muita gente precisa LER o sangue —
 * o ensino, o passo, o desenho —, e quem lê não pode arrastar consigo o jardim inteiro.
 */
export interface Blood {
  /** 0..1 de cada substância, na ordem de `CHEM`. */
  level: number[];
  /** 0..1 de cada doença, na ordem de `GERM`. */
  germ: number[];
  /** A defesa contra cada uma. Fica depois de curada, e some devagar. */
  shield: number[];
  /** Qual está derrubando ela, para saber quando passou; -1 = nenhuma. */
  down: number;
  /** Segundos até o próximo espirro, ou enjoo. */
  fit: number;
  /** Quem ajudou da última vez: o remédio que você deu, ou -1. */
  given: number;
}
export const Blood = defineComponent<Blood>('Blood');

export const createBlood = (): Blood => ({
  level: new Array<number>(CHEM_COUNT).fill(0),
  germ: new Array<number>(GERM_COUNT).fill(0),
  shield: new Array<number>(GERM_COUNT).fill(0),
  down: -1,
  fit: 6,
  given: -1,
});

/** Todo mundo tem sangue; quem veio de um jardim de antes disto ganha agora. */
export function bloodOf(world: World, id: number): Blood {
  const store = world.store(Blood);
  let blood = store.get(id);
  if (!blood) {
    blood = createBlood();
    store.set(id, blood);
  }
  return blood;
}

export const peek = (world: World, id: number): Blood | undefined =>
  world.hasComponent(Blood) ? world.store(Blood).get(id) : undefined;

export function dose(world: World, id: number, chem: number, amount: number): void {
  if (!world.hasComponent(Blood)) return;
  const { level } = bloodOf(world, id);
  level[chem] = clamp01((level[chem] ?? 0) + amount);
}

// --- O QUE SE SENTE DE FORA --------------------------------------------------------

/** Daqui para cima ela está doente, e dá para ver. */
export const ILL = 0.22;
export const TOXINS = [CHEM.toadstool, CHEM.rot, CHEM.sting] as const;
/** Qual doença, ou qual veneno, e com que força. */
export interface Illness {
  kind: 'germ' | 'toxin';
  which: number;
  strength: number;
  /** "resfriada", "envenenada". */
  state: string;
  remedy: RemedyId;
}

export function illnessOf(world: World, id: number): Illness | null {
  const blood = peek(world, id);
  if (!blood) return null;
  let worst: Illness | null = null;
  for (let g = 0; g < GERM_COUNT; g++) {
    const strength = blood.germ[g]!;
    if (strength < ILL || (worst && strength <= worst.strength)) continue;
    const { state, remedy } = GERMS[g]!;
    worst = {
      kind: 'germ',
      which: g,
      strength,
      state,
      remedy: (remedy - CHEM.mint + REMEDY.mint) as RemedyId,
    };
  }
  for (const chem of TOXINS) {
    const strength = blood.level[chem]!;
    if (strength < ILL || (worst && strength <= worst.strength)) continue;
    worst = {
      kind: 'toxin',
      which: chem,
      strength,
      state: chem === CHEM.rot ? 'enjoada' : 'envenenada',
      remedy: chem === CHEM.rot ? REMEDY.mint : REMEDY.boldo,
    };
  }
  return worst;
}

/** O passo que o sangue permite: o susto empurra, a doença segura. */
export function bloodPace(world: World, id: number): number {
  const blood = peek(world, id);
  if (!blood) return 1;
  const worst = Math.max(...blood.germ, ...TOXINS.map((one) => blood.level[one]!));
  return (1 + blood.level[CHEM.adrenaline]! * 0.18) * (1 - Math.max(0, worst - 0.15) * 0.45);
}

/** O quanto uma lição pega agora: gosto ajuda, aperto atrapalha. */
export function eagerness(world: World, id: number): number {
  const blood = peek(world, id);
  if (!blood) return 1;
  return 1 + blood.level[CHEM.dopamine]! * 0.5 - blood.level[CHEM.cortisol]! * 0.25;
}

/** Do que ela morreu, se foi por dentro. */
export function killedBy(world: World, id: number): 'sick' | 'poison' | null {
  const ill = illnessOf(world, id);
  return ill ? (ill.kind === 'germ' ? 'sick' : 'poison') : null;
}
