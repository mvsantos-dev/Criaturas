import { MACHINE, clamp01, createRng, subjects, type Look } from '@core';
import { Transform, defineResource, type World } from '@engine';
import {
  GENE,
  expressLook,
  hiddenRareOf,
  rareOdds,
  rareOf,
  splice,
  vigorOf,
  type Donor,
  type GeneKey,
  type Genome,
  type RareOdds,
  type Recipe,
} from '@genetics';
import {
  Creature,
  CreatureGenome,
  Egg,
  Emotions,
  Identity,
  Memory,
  Mind,
  spawnCreature,
} from '@creatures';
import { TerrainResource, isWaterAt } from '@world';
import { GENE_TEXT } from './biography';
import { chronicle } from './chronicle';
import { discover } from './discoveries';
import { Machine } from './machines';
import { moment } from './moments';
import { misty } from './regions';
import { RegistryResource, personOf } from './registry';
import { isFull } from './room';
import { isBuddingPhase } from './species';

/**
 * O LABORATÓRIO.
 *
 * No Creatures havia uma máquina que juntava os genes de duas criaturas e devolvia
 * um ovo — e as duas morriam nela. Aqui basta um fio de pelo. Ela leva um susto, e
 * vai embora cuidar da vida; o fio fica na geladeira.
 *
 * E é na geladeira que mora o sentido disto. Um fio não envelhece: quem morreu na
 * terceira geração ainda pode ser avó de alguém na trigésima. Não traz ninguém de
 * volta — quem sai do ovo é outra, com outro nome, que não se lembra de nada —, mas
 * a orelha é aquela.
 *
 * O PREÇO DE MANDAR. Dá para escolher de quem vem cada gene, e cada escolha faz o ovo
 * demorar mais. Sem escolher nada, é a sorte de sempre, e é de graça.
 */
export interface Sample {
  id: number;
  /** Quem era, no registro do jardim. -1: não é daqui. */
  serial: number;
  /** O nome no dia em que o fio foi tirado. O do registro vale mais. */
  name: string;
  generation: number;
  genome: number[];
  /** Quando foi guardado. */
  tick: number;
  /** De que jardim veio, se não foi deste. */
  home?: string;
}

export interface Lab {
  freezer: Sample[];
  next: number;
  /** A sorte da máquina. Própria: o que "pode nascer" não muda enquanto se olha. */
  luck: number;
  /** Quantos ovos já saíram daqui. */
  made: number;
  /** Até que instante a máquina descansa. */
  busy: number;
}

export const LabResource = defineResource<Lab>('Lab');

export const createLab = (seed: number): Lab => ({
  freezer: [],
  next: 1,
  luck: (seed ^ 0x51ab0c3d) >>> 0,
  made: 0,
  busy: 0,
});

export const MOST_SAMPLES = 12;
/** Quantos genes se podem escolher a dedo num ovo só. */
export const MOST_CHOICES = 6;
/** Segundos de casca a mais por gene escolhido. */
const CHOICE_SECONDS = 14;
/** E o descanso da máquina entre um ovo e outro. */
const REST_SECONDS = 75;
/** Quantos "pode nascer assim" se mostram. */
const LITTER = 6;

const labOf = (world: World): Lab | null =>
  world.hasResource(LabResource) ? world.getResource(LabResource) : null;

const genomeOf = (sample: Sample): Genome => Float32Array.from(sample.genome);

const find = (lab: Lab, id: number | null): Sample | null =>
  id === null ? null : (lab.freezer.find((one) => one.id === id) ?? null);

/** O nome de hoje: ela pode ter sido batizada depois do fio. */
function nameOf(world: World, sample: Sample): string {
  if (sample.serial < 0 || !world.hasResource(RegistryResource)) return sample.name;
  return world.getResource(RegistryResource).people.get(sample.serial)?.name ?? sample.name;
}

// --- O FIO DE PELO ---------------------------------------------------------------------

export type SampleReply = 'taken' | 'have' | 'full' | 'gone';

/** Tira um fio. Ela sente, e lembra — bem ou mal, conforme o que acha de você. */
export function takeSample(world: World, entity: number): SampleReply {
  const lab = labOf(world);
  const genome = world.store(CreatureGenome).get(entity);
  const person = personOf(world, entity);
  if (!lab || !genome || !person || !world.store(Creature).has(entity)) return 'gone';
  if (lab.freezer.some((one) => one.serial === person.serial)) return 'have';
  if (lab.freezer.length >= MOST_SAMPLES) return 'full';
  lab.freezer.push({
    id: lab.next++,
    serial: person.serial,
    name: person.name,
    generation: person.generation,
    genome: Array.from(genome),
    tick: world.tick,
  });

  const mind = world.store(Mind).get(entity);
  if (mind) mind.surprise = Math.max(mind.surprise, 1.2);
  const memory = world.store(Memory).get(entity);
  const at = world.store(Transform).get(entity);
  const friendly = (memory?.valenceOf(subjects.player()) ?? 0) > 0.1;
  const feel = world.store(Emotions).get(entity);
  if (feel) feel.stress = clamp01(feel.stress + (friendly ? 0.03 : 0.12));
  memory?.addEpisode({
    text: friendly
      ? 'Você levou um fiozinho do meu pelo. Nem doeu'
      : 'Você arrancou um fio do meu pelo',
    valence: friendly ? 0.2 : -0.3,
    intensity: 0.4,
    emotion: friendly ? 'curiosidade' : 'susto',
    tick: world.tick,
    x: at?.x ?? 0,
    y: at?.y ?? 0,
  });
  discover(world, 'act:sample', entity);
  return 'taken';
}

export function dropSample(world: World, id: number): boolean {
  const lab = labOf(world);
  const at = lab ? lab.freezer.findIndex((one) => one.id === id) : -1;
  if (!lab || at < 0) return false;
  lab.freezer.splice(at, 1);
  return true;
}

// --- O OVO ------------------------------------------------------------------------------

export type MixReply = 'placed' | 'crowded' | 'busy' | 'nowhere' | 'gone';

/**
 * Junta dois fios — ou um só — e põe o ovo no jardim.
 *
 * Um fio só dá uma cópia, e a conta do parentesco vale para ela também: mais parente
 * de alguém do que da própria não existe, então ela vive menos.
 */
export function mixSamples(
  world: World,
  first: number,
  second: number | null,
  recipe: Recipe,
  x: number,
  y: number,
): { reply: MixReply; egg: number } {
  const no = (reply: MixReply): { reply: MixReply; egg: number } => ({ reply, egg: -1 });
  const lab = labOf(world);
  const a = lab && find(lab, first);
  const b = lab && (find(lab, second) ?? a);
  if (!lab || !a || !b) return no('gone');
  if (world.tick < lab.busy) return no('busy');
  if (isFull(world)) return no('crowded');
  const spot = cradle(world, x, y);
  if (!spot) return no('nowhere');

  const rng = createRng(lab.luck);
  const chosen = a === b ? {} : trim(recipe);
  const genome = splice(genomeOf(a), genomeOf(b), chosen, rng);
  lab.luck = rng.getState();
  lab.busy = world.tick + REST_SECONDS * 20;
  lab.made += 1;

  const [one, two] = [nameOf(world, a), nameOf(world, b)];
  const egg = spawnCreature(world, spot.x, spot.y, {
    ageFraction: 0,
    asEgg: true,
    genome,
    generation: Math.max(a.generation, b.generation) + 1,
    // Quem não é daqui não tem lugar na árvore desta família.
    parentA: a.serial >= 0 ? one : b.serial >= 0 ? two : null,
    parentB: a !== b && a.serial >= 0 && b.serial >= 0 ? two : null,
    ...(isBuddingPhase(world) ? { sex: 'none' as const } : {}),
  });
  const shell = world.store(Egg).get(egg);
  if (shell) shell.duration += Object.keys(chosen).length * CHOICE_SECONDS;

  const child = world.store(Identity).get(egg)?.name ?? '?';
  world
    .store(Memory)
    .get(egg)
    ?.addEpisode({
      text:
        a === b ? `Nasci de um fio de pelo de ${one}` : `Nasci no laboratório, de ${one} e ${two}`,
      valence: 0.4,
      intensity: 1,
      emotion: 'nascimento',
      tick: world.tick,
      x: spot.x,
      y: spot.y,
    });
  const text =
    a === b ? `Um ovo do fio de pelo de ${one}` : `Um ovo do laboratório: ${one} e ${two}`;
  if (chronicle(world, 'primeiro-laboratorio', `${text} — o primeiro`, true)) {
    moment(world, {
      kind: 'birth',
      title: 'O primeiro ovo do laboratório',
      text: `${child} está a caminho. Ninguém perdeu mais que um fio de pelo.`,
      who: egg,
    });
  } else chronicle(world, `laboratorio-${lab.made}`, text);
  discover(world, a === b ? 'act:copy' : 'act:mix', egg);
  return { reply: 'placed', egg };
}

/** Os primeiros que cabem. A tela não deixa passar; um pedido torto, sim. */
function trim(recipe: Recipe): Recipe {
  const lines = Object.entries(recipe).filter(
    ([key, donor]) =>
      GENE_TEXT.some(([known]) => known === key) && (donor === 'a' || donor === 'b'),
  );
  return Object.fromEntries(lines.slice(0, MOST_CHOICES)) as Recipe;
}

/** Onde pôr: na chocadeira, se houver uma; senão, o chão seco mais perto dali. */
function cradle(world: World, x: number, y: number): { x: number; y: number } | null {
  let from = { x, y };
  let nursed = false;
  if (world.hasComponent(Machine)) {
    world.store(Machine).forEach((one, id) => {
      const at = world.store(Transform).get(id);
      if (nursed || one.kind !== MACHINE.incubator || one.held || !at) return;
      from = { x: at.x + 22, y: at.y + 12 };
      nursed = true;
    });
  }
  const terrain = world.getResource(TerrainResource);
  const free = (px: number, py: number): boolean => {
    if (px < 20 || py < 20 || px > world.config.width - 20 || py > world.config.height - 20) {
      return false;
    }
    if (isWaterAt(terrain, px, py) || misty(world, px, py)) return false;
    let clear = true;
    world.store(Egg).forEach((_egg, id) => {
      const at = world.store(Transform).get(id);
      if (at && Math.hypot(at.x - px, at.y - py) < 16) clear = false;
    });
    return clear;
  };
  for (let ring = 0; ring < 60; ring++) {
    const turns = ring === 0 ? 1 : 6 + ring;
    for (let i = 0; i < turns; i++) {
      const turn = (i / turns) * Math.PI * 2;
      const px = from.x + Math.cos(turn) * ring * 14;
      const py = from.y + Math.sin(turn) * ring * 14;
      if (free(px, py)) return { x: px, y: py };
    }
  }
  return null;
}

// --- PARA LER ---------------------------------------------------------------------------

export interface SampleView {
  id: number;
  name: string;
  look: Look;
  generation: number;
  /** A entidade, se ainda vive. -1: já se foi, ou não é daqui. */
  entity: number;
  serial: number;
  home: string | null;
  /** Os genes, de 0 a 1, na ordem em que se leem. */
  strand: number[];
  /** A raridade que se vê e a que ela carrega calada. */
  rare: number;
  secret: number;
}

export interface LabView {
  samples: SampleView[];
  most: number;
  choices: number;
  /** Segundos até a máquina poder de novo. */
  rest: number;
  /** Muda a cada ovo: é quando os "pode nascer assim" mudam. */
  made: number;
}

export function readLab(world: World): LabView {
  const lab = labOf(world);
  const people = world.hasResource(RegistryResource)
    ? world.getResource(RegistryResource).people
    : null;
  return {
    most: MOST_SAMPLES,
    choices: MOST_CHOICES,
    rest: lab ? Math.max(0, Math.ceil((lab.busy - world.tick) / 20)) : 0,
    made: lab?.made ?? 0,
    samples: (lab?.freezer ?? []).map((sample) => {
      const genome = genomeOf(sample);
      return {
        id: sample.id,
        name: nameOf(world, sample),
        look: expressLook(genome),
        generation: sample.generation,
        entity: people?.get(sample.serial)?.entity ?? -1,
        serial: sample.serial,
        home: sample.home ?? null,
        strand: GENE_TEXT.map(([key]) => genome[GENE[key]] ?? 0.5),
        rare: rareOf(genome),
        secret: hiddenRareOf(genome),
      };
    }),
  };
}

export interface LabLine {
  key: GeneKey;
  name: string;
  low: string;
  high: string;
  a: number;
  b: number;
}

export interface Mixture {
  lines: LabLine[];
  /** -1 parente demais, 0 tanto faz, 1 sangue distante. */
  blood: -1 | 0 | 1;
  odds: RareOdds[];
  /** Algumas das que podem nascer. Não é promessa: é o tipo de coisa que sai. */
  litter: Look[];
  /** Segundos a mais de casca pelas escolhas. */
  extra: number;
}

/** O que aqueles dois fios dizem, lado a lado, e o que pode sair deles. */
export function readMixture(
  world: World,
  first: number,
  second: number | null,
  recipe: Recipe,
): Mixture | null {
  const lab = labOf(world);
  const one = lab && find(lab, first);
  if (!lab || !one) return null;
  const two = find(lab, second) ?? one;
  const [a, b] = [genomeOf(one), genomeOf(two)];
  const chosen = one === two ? {} : trim(recipe);
  const vigor = vigorOf(a, b);
  // A mesma sorte para os mesmos fios: mexer num gene muda só o que ele muda.
  const salt = (lab.luck ^ Math.imul(one.id, 0x9e3779b1) ^ Math.imul(two.id, 0x85ebca77)) >>> 0;
  return {
    lines: GENE_TEXT.map(([key, name, low, high]) => ({
      key,
      name,
      low,
      high,
      a: a[GENE[key]] ?? 0.5,
      b: b[GENE[key]] ?? 0.5,
    })),
    blood: vigor < -0.02 ? -1 : vigor > 0.02 ? 1 : 0,
    odds: rareOdds(a, b),
    litter: Array.from({ length: LITTER }, (_, i) =>
      expressLook(splice(a, b, chosen, createRng((salt + i * 7919) >>> 0))),
    ),
    extra: Object.keys(chosen).length * CHOICE_SECONDS,
  };
}

export type { Donor, GeneKey, RareOdds, Recipe };
