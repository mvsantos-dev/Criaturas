import { MEANING, POSE, clamp01, subjects } from '@core';
import { Transform, type World } from '@engine';
import { Behavior, Emotions, Identity, Memory, Mind, Needs, Nest, Personality } from '@creatures';
import { Item, PropsResource, SceneryResource, VARIANT, swayPropsNear, modThing } from '@world';
import { chronicle } from './chronicle';
import { CRAFT, discover, knowOf, learn, perform, show } from './crafts';
import { plantSeed } from './sceneryActions';
import { shakeFruitFrom } from './toolActions';
import { utter } from './systems/tongueSystem';

/**
 * Rotinas: pequenas histórias, em vez de ações soltas.
 *
 * O cérebro de utilidade escolhe UMA ação por vez. Isso basta para sobreviver,
 * mas nunca produz "achou uma fruta, olhou em volta, comeu um pedaço, levou o
 * outro para a amiga, uma terceira roubou, elas discutiram e depois fizeram as
 * pazes" — porque cada elo dessa corrente é uma decisão independente que não
 * conhece a anterior.
 *
 * Uma rotina é uma sequência curta de passos com condição de saída. Enquanto
 * dura, ela **conduz** a mente (define intenção e alvo) e o cérebro não
 * interfere; qualquer urgência de verdade — fome, medo, dor — a cancela. É a
 * camada mais fina possível capaz de encadear acontecimentos: nada aqui
 * substitui o cérebro, só amarra o que ele já sabia fazer.
 */

export const ROUTINE = {
  none: 0,
  /** Pega uma fruta e leva para alguém de quem gosta. */
  bringFood: 1,
  /** Toma o que a outra está carregando. */
  steal: 2,
  /** Encara quem roubou e reclama. */
  protest: 3,
  /** Procura quem brigou com ela e faz as pazes. */
  makeUp: 4,
  /** Cata um objeto de que gostou e leva para o canto dela. */
  keepGift: 5,
  /** Vira e revira uma coisa nova, para saber o que é. */
  examine: 6,
  /** Derruba uma fruta batendo no galho com um graveto. */
  knock: 7,
  /** Enterra uma semente. */
  plant: 8,
  /** Leva uma fruta para casa antes de escurecer. */
  stash: 9,
  /** Abraça uma coisa macia até passar. */
  cuddle: 10,
  /** Escolhe uma coisa bonita e dá para a amiga. */
  present: 11,
} as const;

export const ROUTINE_NAMES: readonly string[] = [
  '',
  'leva comida para alguém',
  'rouba',
  'reclama',
  'faz as pazes',
  'guarda um tesouro',
  'examina uma coisa nova',
  'derruba uma fruta com o graveto',
  'planta uma semente',
  'guarda comida para a noite',
  'abraça uma coisa macia',
  'leva um presente para alguém',
];

/** Contexto que cada passo recebe. */
export interface Beat {
  world: World;
  self: number;
  /** Outra criatura envolvida (amiga, ladra, vítima) ou -1. */
  other: number;
  /** Objeto envolvido (a fruta) ou -1. */
  item: number;
  /** Segundos dentro do passo atual. */
  elapsed: number;
  /** O lugar escolhido para esta cena: a árvore, a cova da semente. */
  x: number;
  y: number;
}

export interface Step {
  /** Intenção imposta à mente durante o passo. */
  intent: Mind['intent'];
  /** Para onde ir. `null` = fica onde está. */
  aim: (beat: Beat) => { x: number; y: number; entity: number } | null;
  /** O passo terminou? */
  done: (beat: Beat) => boolean;
  /** O que o corpo faz enquanto isto dura. Só para passos parados. */
  pose?: number;
  /** Efeito ao concluir. */
  finish?: (beat: Beat) => void;
  /** Tempo máximo antes de desistir do passo (e da rotina). */
  limit: number;
}

/**
 * A que distância um passo de aproximação se dá por cumprido.
 *
 * Tem de ser MAIOR que a distância em que a criatura para de andar (que é o
 * tamanho do corpo dela, até uns 13px). Com 12 a rotina travava para sempre no
 * primeiro passo: a criatura chegava, parava, e o passo continuava achando que
 * ela não tinha chegado.
 */
const REACH = 26;

const at = (world: World, entity: number) => world.store(Transform).get(entity);

const near = (world: World, a: number, b: number, reach = REACH): boolean => {
  const first = at(world, a);
  const second = at(world, b);
  if (!first || !second) return false;
  return Math.hypot(first.x - second.x, first.y - second.y) <= reach;
};

const aimAt = (world: World, entity: number) => {
  const spot = at(world, entity);
  return spot ? { x: spot.x, y: spot.y, entity } : null;
};

const nameOf = (world: World, entity: number): string =>
  world.store(Identity).get(entity)?.name ?? 'alguém';

/** Põe o objeto na "boca" da criatura. */
export function pickUp(world: World, carrier: number, itemId: number): boolean {
  const item = world.store(Item).get(itemId);
  if (!item || item.held || item.carriedBy >= 0) return false;
  item.carriedBy = carrier;
  item.vx = 0;
  item.vy = 0;
  item.hidden = false;
  item.stack = 0;
  return true;
}

/** Larga o que estiver carregando, onde estiver. */
export function dropCarried(world: World, carrier: number): void {
  world.store(Item).forEach((item) => {
    if (item.carriedBy === carrier) item.carriedBy = -1;
  });
}

/** O objeto que aquela criatura está carregando, ou -1. */
export function carriedBy(world: World, carrier: number): number {
  let found = -1;
  world.store(Item).forEach((item, entity) => {
    if (found < 0 && item.carriedBy === carrier) found = entity;
  });
  return found;
}

// ---------------------------------------------------------------------------
// As rotinas
// ---------------------------------------------------------------------------

/**
 * Levar comida para alguém.
 *
 * Vai até a fruta, para e olha em volta (é o beat que faz a cena respirar),
 * pega, atravessa o jardim e entrega. A entrega vale mais que a comida: fica
 * na memória das duas.
 */
const bringFood: Step[] = [
  {
    // `search`, e não `seekFood`: com `seekFood` o sistema de ação COMIA a
    // fruta ao chegar perto, e a criatura nunca chegava a pegá-la para levar.
    // `search` caminha até encostar e não faz mais nada — que é o necessário.
    intent: 'search',
    aim: ({ world, item }) => aimAt(world, item),
    done: ({ world, self, item }) => near(world, self, item, 20),
    limit: 14,
  },
  {
    // Olha em volta antes de pegar — conferindo se alguém está vendo.
    intent: 'watch',
    aim: () => null,
    done: ({ elapsed }) => elapsed > 1.2,
    limit: 3,
  },
  {
    intent: 'search',
    aim: ({ world, item }) => aimAt(world, item),
    done: ({ world, self, item }) => pickUp(world, self, item),
    limit: 3,
  },
  {
    intent: 'share',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ world, self, other }) => near(world, self, other),
    limit: 22,
  },
  {
    intent: 'share',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ elapsed }) => elapsed > 0.4,
    limit: 2,
    finish: ({ world, self, other, item }) => {
      const gift = world.store(Item).get(item);
      const needs = world.store(Needs).get(other);
      if (!gift || gift.carriedBy !== self || !needs) return;

      needs.hunger = clamp01(needs.hunger - 0.35);
      world.destroyEntity(item);

      const theirs = world.store(Emotions).get(other);
      const mine = world.store(Emotions).get(self);
      if (theirs) theirs.happiness = clamp01(theirs.happiness + 0.25);
      if (mine) mine.happiness = clamp01(mine.happiness + 0.15);

      // O laço é o que fica: as duas guardam a cena.
      world.store(Memory).get(other)?.record(subjects.creature(self), 1, 0.7);
      world
        .store(Memory)
        .get(other)
        ?.addEpisode({
          text: `${nameOf(world, self)} me trouxe comida`,
          valence: 1,
          intensity: 0.8,
          emotion: 'gratidão',
          tick: world.tick,
          x: at(world, other)?.x ?? 0,
          y: at(world, other)?.y ?? 0,
          actor: nameOf(world, self),
        });
      world.store(Memory).get(self)?.record(subjects.creature(other), 0.7, 0.5);
    },
  },
];

/** Tomar o que a outra está carregando. */
const steal: Step[] = [
  {
    intent: 'attack',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ world, self, other }) => near(world, self, other, 22),
    limit: 14,
  },
  {
    intent: 'attack',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ elapsed }) => elapsed > 0.3,
    limit: 2,
    finish: ({ world, self, other, item }) => {
      const loot = world.store(Item).get(item);
      if (!loot || loot.carriedBy !== other) return;
      loot.carriedBy = self;

      const victim = world.store(Emotions).get(other);
      if (victim) {
        victim.anger = clamp01(victim.anger + 0.5);
        victim.happiness = clamp01(victim.happiness - 0.2);
      }
      const thief = world.store(Emotions).get(self);
      if (thief) thief.happiness = clamp01(thief.happiness + 0.1);

      world.store(Memory).get(other)?.record(subjects.creature(self), -0.8, 0.6);
      world
        .store(Memory)
        .get(other)
        ?.addEpisode({
          text: `${nameOf(world, self)} roubou minha comida`,
          valence: -0.8,
          intensity: 0.7,
          emotion: 'indignação',
          tick: world.tick,
          x: at(world, other)?.x ?? 0,
          y: at(world, other)?.y ?? 0,
          actor: nameOf(world, self),
        });
    },
  },
];

/** Encarar quem roubou e reclamar. Barulho, sem sangue. */
const protest: Step[] = [
  {
    intent: 'attack',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ world, self, other }) => near(world, self, other, 24),
    limit: 12,
  },
  {
    // Frente a frente, reclamando.
    intent: 'attack',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ elapsed }) => elapsed > 2.5,
    limit: 4,
    finish: ({ world, self, other }) => {
      // A reclamação constrange: quem roubou perde o gosto pela coisa.
      const thief = world.store(Emotions).get(other);
      if (thief) {
        thief.stress = clamp01(thief.stress + 0.25);
        thief.happiness = clamp01(thief.happiness - 0.1);
      }
      const mine = world.store(Emotions).get(self);
      if (mine) mine.anger = clamp01(mine.anger - 0.3);
    },
  },
];

/** Procurar quem brigou e fazer as pazes. */
const makeUp: Step[] = [
  {
    intent: 'socialize',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ world, self, other }) => near(world, self, other),
    limit: 20,
  },
  {
    intent: 'socialize',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ elapsed }) => elapsed > 1.5,
    limit: 3,
    finish: ({ world, self, other }) => {
      for (const [a, b] of [
        [self, other],
        [other, self],
      ] as const) {
        const emotions = world.store(Emotions).get(a);
        if (emotions) {
          emotions.anger = clamp01(emotions.anger - 0.5);
          emotions.happiness = clamp01(emotions.happiness + 0.2);
          emotions.loneliness = clamp01(emotions.loneliness - 0.3);
        }
        // Fazer as pazes não apaga a mágoa, mas empurra de volta para o azul.
        world.store(Memory).get(a)?.record(subjects.creature(b), 0.6, 0.45);
      }
      world
        .store(Memory)
        .get(self)
        ?.addEpisode({
          text: `Fiz as pazes com ${nameOf(world, other)}`,
          valence: 0.7,
          intensity: 0.5,
          emotion: 'alívio',
          tick: world.tick,
          x: at(world, self)?.x ?? 0,
          y: at(world, self)?.y ?? 0,
          actor: nameOf(world, other),
        });
    },
  },
];

/**
 * GUARDAR UM TESOURO.
 *
 * A criatura vai até a coisa, para e olha, pega e leva para o canto dela. E
 * então a coisa FICA lá — é o que transforma um ninho em casa: um lugar com as
 * coisas dela dentro.
 *
 * É aqui que o gosto nasce. Nenhuma criatura vem do genoma gostando de flores;
 * o que existe é uma curiosa que topou com uma flor e guardou a lembrança. Da
 * segunda vez ela vai direto, e da terceira o jogador já sabe: essa é a que
 * gosta de flores. O acaso oferece, a memória decide, e o gosto é a soma.
 */
const keepGift: Step[] = [
  {
    intent: 'search',
    aim: ({ world, item }) => aimAt(world, item),
    done: ({ world, self, item }) => near(world, self, item, 16),
    limit: 18,
  },
  {
    // O beat de reparar na coisa antes de pegar: é o que faz parecer escolha.
    intent: 'search',
    aim: ({ world, item }) => aimAt(world, item),
    pose: POSE.examine,
    done: ({ elapsed }) => elapsed > 1.4,
    limit: 3,
    finish: ({ world, self, item }) => {
      const thing = world.store(Item).get(item);
      if (thing) discover(world, self, thing.variant);
      pickUp(world, self, item);
    },
  },
  {
    intent: 'sleep',
    aim: ({ world, self }) => {
      const nest = world.store(Nest).get(self);
      return nest ? { x: nest.x, y: nest.y, entity: -1 } : null;
    },
    done: ({ world, self }) => {
      const nest = world.store(Nest).get(self);
      const here = at(world, self);
      if (!nest || !here) return true;
      return Math.hypot(nest.x - here.x, nest.y - here.y) < 18;
    },
    limit: 30,
    finish: ({ world, self, item, other }) => {
      const treasure = world.store(Item).get(item);
      if (!treasure || treasure.carriedBy !== self) return;
      treasure.carriedBy = -1;

      const emotions = world.store(Emotions).get(self);
      if (emotions) {
        emotions.happiness = clamp01(emotions.happiness + 0.18);
        emotions.loneliness = clamp01(emotions.loneliness - 0.2);
        emotions.stress = clamp01(emotions.stress - 0.1);
      }
      // O gosto por AQUELE tipo de coisa, que é o que vai fazer ela escolher
      // igual da próxima vez.
      const memory = world.store(Memory).get(self);
      // O GOSTO SAI DO HUMOR DO MOMENTO, e não de um número fixo. Com 0,8 para
      // todo mundo, toda criatura acabava gostando de tudo igual — e opinião
      // igual não é gosto, é tabela. Duas que guardaram a mesma pena em dias
      // diferentes têm de ficar com opiniões diferentes sobre penas: é disso, e
      // só disso, que se pode fazer tradição, porque numa fruta venenosa todo
      // jardim acaba concordando e numa pena não há verdade a descobrir.
      const humor = emotions?.happiness ?? 0.5;
      memory?.record(subjects.thing(treasure.variant), 0.35 + humor * 0.75, 0.4);
      memory?.record(subjects.player(), 0.25, 0.1);
      memory?.addEpisode({
        text:
          other >= 0
            ? `Guardei ${thingName(world, treasure.variant, 'uma coisa')} que ${nameOf(world, other)} me deu`
            : `Achei ${thingName(world, treasure.variant, 'uma coisa')} e guardei no meu canto`,
        valence: 0.75,
        intensity: 0.5,
        emotion: 'contentamento',
        tick: world.tick,
        x: at(world, self)?.x ?? 0,
        y: at(world, self)?.y ?? 0,
        actor: null,
      });
      chronicle(
        world,
        `tesouro-${treasure.variant}`,
        `${nameOf(world, self)} guardou ${thingName(world, treasure.variant, 'uma coisa')} no canto dela`,
        true,
      );
    },
  },
];

/** Anda até o objeto e o pega. O começo de quase toda cena com uma coisa. */
const fetch = (limit = 16): Step => ({
  intent: 'search',
  aim: ({ world, item }) => aimAt(world, item),
  done: ({ world, self, item }) => near(world, self, item, 16) && pickUp(world, self, item),
  limit,
});

/** Leva o que carrega até o lugar da cena. */
const carryTo = (reach: number, limit: number): Step => ({
  intent: 'search',
  aim: ({ x, y }) => ({ x, y, entity: -1 }),
  done: ({ world, self, x, y }) => {
    const here = at(world, self);
    return !!here && Math.hypot(here.x - x, here.y - y) < reach;
  },
  limit,
});

/** Lembrança de um feito, no lugar em que ela está. */
function remember(
  world: World,
  self: number,
  text: string,
  emotion: string,
  actor: string | null = null,
): void {
  world
    .store(Memory)
    .get(self)
    ?.addEpisode({
      text,
      valence: 0.8,
      intensity: 0.55,
      emotion,
      tick: world.tick,
      x: at(world, self)?.x ?? 0,
      y: at(world, self)?.y ?? 0,
      actor,
    });
}

/**
 * EXAMINAR. Chega perto, para, vira a cabeça. É o passo que faltava entre "existe uma
 * coisa ali" e "eu sei para que serve": sem ele, um graveto era só um graveto.
 */
const examine: Step[] = [
  {
    intent: 'search',
    aim: ({ world, item }) => aimAt(world, item),
    done: ({ world, self, item }) => near(world, self, item, 16),
    limit: 14,
  },
  {
    intent: 'watch',
    aim: () => null,
    pose: POSE.examine,
    done: ({ elapsed }) => elapsed > 2.6,
    limit: 4,
    finish: ({ world, self, item }) => {
      const thing = world.store(Item).get(item);
      if (thing) discover(world, self, thing.variant);
    },
  },
];

/** Errar o galho é parte de aprender: quem mal sabe acerta uma em duas. */
const KNOCK_LUCK = 0.35;

/**
 * DERRUBAR FRUTA. A primeira ferramenta do jardim.
 *
 * O graveto vai na boca até a árvore, bate, e ou cai alguma coisa ou não cai. A
 * fruta fica no chão, para quem chegar primeiro: ela, que está com fome, ou quem
 * estava olhando.
 */
const knock: Step[] = [
  fetch(),
  carryTo(24, 18),
  {
    intent: 'watch',
    aim: () => null,
    pose: POSE.pull,
    done: ({ elapsed }) => elapsed > 1.8,
    limit: 3,
    finish: ({ world, self, x, y }) => {
      dropCarried(world, self);
      const tree = world
        .getResource(SceneryResource)
        .find((piece) => piece.kind === 'tree' && Math.hypot(piece.x - x, piece.y - y) < 20);
      if (!tree) return;
      if (world.hasResource(PropsResource)) {
        swayPropsNear(world.getResource(PropsResource), tree.x, tree.y, 40);
      }
      const luck = KNOCK_LUCK + knowOf(world, self, CRAFT.knock) * 0.6;
      if (!world.rng.chance(luck) || shakeFruitFrom(world, tree) < 0) {
        // Não caiu nada. Ela entende um pouco melhor assim mesmo.
        learn(world, self, CRAFT.knock, 0.05, { kind: 'self' });
        return;
      }
      const emotions = world.store(Emotions).get(self);
      if (emotions) emotions.happiness = clamp01(emotions.happiness + 0.12);
      world.store(Memory).get(self)?.record(subjects.place(tree.x, tree.y), 0.7, 0.2);
      remember(world, self, 'Derrubei uma fruta com o graveto', 'orgulho');
      perform(world, self, CRAFT.knock);
    },
  },
];

/** PLANTAR. Ela enterra e vai embora; a árvore é para quem estiver aqui depois. */
const plant: Step[] = [
  fetch(),
  carryTo(15, 18),
  {
    intent: 'watch',
    aim: () => null,
    pose: POSE.plant,
    done: ({ elapsed }) => elapsed > 2.6,
    limit: 4,
    finish: ({ world, self, item, x, y }) => {
      dropCarried(world, self);
      if (!plantSeed(world, item, x, y, 0)) return;
      const emotions = world.store(Emotions).get(self);
      if (emotions) emotions.happiness = clamp01(emotions.happiness + 0.15);
      world.store(Memory).get(self)?.record(subjects.place(x, y), 0.8, 0.35);
      remember(world, self, 'Plantei uma árvore', 'orgulho');
      chronicle(
        world,
        'plantou-sozinha',
        `${nameOf(world, self)} plantou uma árvore, e ninguém mandou`,
        true,
      );
      perform(world, self, CRAFT.plant);
    },
  },
];

/** GUARDAR COMIDA. A fruta espera do lado da cama; a noite fica mais curta. */
const stash: Step[] = [
  fetch(),
  carryTo(20, 30),
  {
    intent: 'watch',
    aim: () => null,
    done: ({ elapsed }) => elapsed > 0.5,
    limit: 2,
    finish: ({ world, self }) => {
      dropCarried(world, self);
      const emotions = world.store(Emotions).get(self);
      if (emotions) emotions.stress = clamp01(emotions.stress - 0.1);
      remember(world, self, 'Guardei comida para a noite', 'contentamento');
      perform(world, self, CRAFT.stash);
    },
  },
];

/** ABRAÇAR. Não resolve nada, e passa. */
const cuddle: Step[] = [
  fetch(20),
  {
    intent: 'watch',
    aim: () => null,
    done: ({ elapsed }) => elapsed > 6,
    limit: 8,
    finish: ({ world, self, item }) => {
      const thing = world.store(Item).get(item);
      dropCarried(world, self);
      const emotions = world.store(Emotions).get(self);
      if (emotions) {
        emotions.loneliness = clamp01(emotions.loneliness - 0.35);
        emotions.stress = clamp01(emotions.stress - 0.3);
        emotions.fear = clamp01(emotions.fear - 0.2);
        emotions.happiness = clamp01(emotions.happiness + 0.12);
      }
      if (thing) {
        world.store(Memory).get(self)?.record(subjects.thing(thing.variant), 0.9, 0.2);
        remember(
          world,
          self,
          `Abracei ${thingName(world, thing.variant, 'uma coisa macia')} até passar`,
          'alívio',
        );
      }
      perform(world, self, CRAFT.cuddle);
    },
  },
];

/**
 * DAR UM PRESENTE. A coisa não serve para nada: por isso é presente.
 *
 * Fica na memória das duas, e deixa em quem ganhou um gosto por aquele tipo de
 * coisa. É assim que uma família inteira acaba gostando de concha.
 */
const present: Step[] = [
  fetch(),
  {
    intent: 'share',
    aim: ({ world, other }) => aimAt(world, other),
    done: ({ world, self, other }) => near(world, self, other),
    limit: 24,
  },
  {
    intent: 'watch',
    aim: () => null,
    pose: POSE.offer,
    done: ({ elapsed }) => elapsed > 1.5,
    limit: 3,
    finish: ({ world, self, other, item }) => {
      const thing = world.store(Item).get(item);
      dropCarried(world, self);
      if (!thing || !near(world, self, other, REACH * 2)) return;
      const name = thingName(world, thing.variant, 'uma coisa');
      const theirs = world.store(Emotions).get(other);
      const mine = world.store(Emotions).get(self);
      if (theirs) {
        theirs.happiness = clamp01(theirs.happiness + 0.25);
        theirs.loneliness = clamp01(theirs.loneliness - 0.25);
      }
      if (mine) mine.happiness = clamp01(mine.happiness + 0.18);
      const taste = world.store(Memory).get(other);
      taste?.record(subjects.creature(self), 1, 0.35);
      taste?.record(subjects.thing(thing.variant), 0.8, 0.25);
      world.store(Memory).get(self)?.record(subjects.creature(other), 0.8, 0.2);
      remember(
        world,
        other,
        `${nameOf(world, self)} me deu ${name}`,
        'gratidão',
        nameOf(world, self),
      );
      remember(
        world,
        self,
        `Dei ${name} para ${nameOf(world, other)}`,
        'carinho',
        nameOf(world, other),
      );
      chronicle(
        world,
        'primeiro-presente-delas',
        `${nameOf(world, self)} deu ${name} para ${nameOf(world, other)}, só porque sim`,
        true,
      );
      utter(world, self, [MEANING.gift, MEANING.friend], { to: other });
      if (world.store(Behavior).get(other)?.pose === POSE.none) show(world, other, POSE.thank);
    },
  },
];

/**
 * Como cada coisa guardada se chama, para a lembrança e para o livro.
 *
 * As cinco de cima vieram da mão do jogador; as cinco de baixo são as bugigangas
 * do chão, que passaram a valer tesouro e não tinham nome. Sem nome, três
 * páginas diferentes do livro diziam a MESMA frase — "guardou uma coisa no canto
 * dela" —, e uma primeira vez que se repete deixa de ser a primeira. O teste do
 * livro pegou isso contando frases repetidas entre os marcos.
 */
const THING_NAMES: Record<number, string> = {
  [VARIANT.bear]: 'um ursinho',
  [VARIANT.giftFlower]: 'uma flor',
  [VARIANT.pillow]: 'uma almofada',
  [VARIANT.shinyRock]: 'uma pedra bonita',
  [VARIANT.giftFeather]: 'uma pena',
  [VARIANT.stick]: 'um graveto',
  [VARIANT.seed]: 'uma semente',
  [VARIANT.feather]: 'uma peninha',
  [VARIANT.stone]: 'uma pedrinha',
  [VARIANT.shell]: 'uma concha',
};

const thingName = (world: World, variant: number, unknown: string): string =>
  modThing(world, variant)?.one ?? THING_NAMES[variant] ?? unknown;

export const ROUTINE_STEPS: Record<number, Step[]> = {
  [ROUTINE.bringFood]: bringFood,
  [ROUTINE.steal]: steal,
  [ROUTINE.protest]: protest,
  [ROUTINE.makeUp]: makeUp,
  [ROUTINE.keepGift]: keepGift,
  [ROUTINE.examine]: examine,
  [ROUTINE.knock]: knock,
  [ROUTINE.plant]: plant,
  [ROUTINE.stash]: stash,
  [ROUTINE.cuddle]: cuddle,
  [ROUTINE.present]: present,
};

/** Quanto uma criatura quer começar cada rotina, dado o que há por perto. */
export function appetiteFor(routine: number, world: World, self: number, other: number): number {
  const traits = world.store(Personality).get(self);
  const emotions = world.store(Emotions).get(self);
  const needs = world.store(Needs).get(self);
  const memory = world.store(Memory).get(self);
  if (!traits || !emotions || !needs || !memory) return 0;
  const liking = other >= 0 ? memory.valenceOf(subjects.creature(other)) : 0;

  switch (routine) {
    case ROUTINE.bringFood:
      // Gentileza + afeto por aquela criatura, e só com a barriga cheia.
      return (
        (traits.kindness * 1.2 + liking * 0.9) * (1 - needs.hunger) * (1 - emotions.fear) * 0.9
      );
    case ROUTINE.steal:
      // Fome + malandragem, e não se rouba de quem se gosta.
      return (
        (needs.hunger * 1.4 + traits.aggression * 0.7) *
        (1 - traits.kindness * 0.9) *
        (1 - liking) *
        (1 - emotions.fear)
      );
    case ROUTINE.protest:
      return emotions.anger * 1.5 + traits.aggression * 0.5 - traits.kindness * 0.3;
    case ROUTINE.makeUp:
      // Gentis e sociáveis não aguentam ficar de mal.
      return (traits.kindness * 1.1 + traits.sociability * 0.8) * (1 - emotions.anger) * 0.9;
    case ROUTINE.keepGift:
      // Curiosidade e brincadeira levam à coisa; o medo e a fome tiram a
      // vontade. O gosto entra na conta em `begin`, que sabe QUAL coisa é.
      return (
        (traits.curiosity * 1.1 + traits.playfulness * 0.7 + emotions.curiosity * 0.5) *
        (1 - needs.hunger * 0.8) *
        (1 - emotions.fear)
      );
    case ROUTINE.examine:
      return (
        (0.2 + traits.curiosity * 0.8 + emotions.curiosity * 0.5) *
        (1 - needs.hunger * 0.8) *
        (1 - emotions.fear)
      );
    case ROUTINE.knock:
      // A fome é o motivo; saber é o que faz valer a caminhada.
      return (
        (0.35 + needs.hunger * 0.7 + knowOf(world, self, CRAFT.knock) * 0.25) * (1 - emotions.fear)
      );
    case ROUTINE.plant:
      return (
        (0.4 +
          traits.kindness * 0.3 +
          traits.curiosity * 0.25 +
          knowOf(world, self, CRAFT.plant) * 0.2) *
        (1 - needs.hunger * 0.8) *
        (1 - emotions.fear)
      );
    case ROUTINE.stash:
      return (
        (0.6 + knowOf(world, self, CRAFT.stash) * 0.4) * (1 - needs.hunger) * (1 - emotions.fear)
      );
    case ROUTINE.cuddle:
      return 0.35 + Math.max(emotions.loneliness, emotions.stress, emotions.fear) * 0.8;
    case ROUTINE.present:
      return (
        (traits.kindness * 0.9 + liking * 0.6 + emotions.happiness * 0.2) *
        (1 - needs.hunger * 0.8) *
        (1 - emotions.fear)
      );
    default:
      return 0;
  }
}
