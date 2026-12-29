import { POSE, clamp01, subjects, type Look, type TieSign } from '@core';
import { Transform, defineComponent, type System, type World } from '@engine';
import {
  Appearance,
  Behavior,
  Bio,
  Bond,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Nest,
  Personality,
} from '@creatures';
import { makeNoise } from '@world';
import { isBaby, isElder } from './age';
import { chronicle } from './chronicle';
import { free, pose } from './company';
import { craftsOf, KNOWS } from './crafts';
import { CreatureIndexResource } from './creatureIndex';
import { asKin, personOf, wordsOf, type Kin } from './registry';

/**
 * OS LAÇOS.
 *
 * Gostar já existia: é um número na memória de cada uma, e cada uma tem o seu. O que
 * faltava era o que nasce ENTRE duas — a amizade, que só existe se as duas quiserem; a
 * rivalidade, que também precisa das duas; e a admiração, que é o contrário: basta uma.
 *
 * Um laço tem começo, e as duas se lembram dele. Tem idade. Pode acabar.
 *
 * E a rivalidade precisava de motivo. Medido: num jardim de setenta criaturas havia cem
 * pares de amigas e nenhum, nem um, que se desgostasse — não havia o que disputar. Agora
 * há três coisas, e nenhuma é maldade: a mesma fruta, a mesma amiga e o meu canto.
 */
export interface Tie {
  who: number;
  /** O número da vida dela: o da entidade é reaproveitado. */
  serial: number;
  /** -1 rivais, 0 conhecidas, 1 amigas, 2 melhores amigas. */
  stage: number;
  since: number;
  /** O que ela lembra de como começou. */
  how: string | null;
  duels: number;
  wins: number;
  /** Antes disto não se encaram de novo. */
  rest: number;
}

export interface Ties {
  list: Tie[];
  /** Quem ela quer ser quando crescer, ou -1. */
  idol: number;
  idolSerial: number;
  idolSince: number;
  /** Quantas coisas já aprendeu imitando. */
  learned: number;
  rest: number;
  /** Já olhou em volta uma vez. O que ela sentia ANTES disso não é notícia. */
  met: boolean;
}
export const Ties = defineComponent<Ties>('Ties');

/** De quanto em quanto tempo ela pensa nas outras, em tiques. */
const EVERY = 40;
const FRIENDS = 0.35;
const BEST = 0.72;
const APART = 0.06;
const RIVALS = -0.16;
const OVER_IT = -0.05;
/** Ninguém tem raiva para mais do que isto. Medido sem teto: 278 pares num jardim de sessenta. */
const MOST_RIVALS = 2;
/** Abaixo disto os gênios combinam, e a mesma fruta é só uma fruta. */
const CLASH = 0.66;
/** Perto o bastante para acontecer agora, na frente de alguém. */
const FACE_TO_FACE = 110;
/** Um filhote passa a olhar para alguém; gente grande só para quem é muito melhor. */
const ADMIRES = 0.62;
const IDOL_EVERY = 600;
const ECHO_NEAR = 95;
const ECHO_AFTER = 0.35;

/** O que dá para imitar: gesto grande, que se reconhece de longe. */
const COPYABLE: ReadonlySet<number> = new Set([
  ...[POSE.stretch, POSE.sit, POSE.lookUp, POSE.sniff, POSE.shake, POSE.roll, POSE.groom],
  ...[POSE.dig, POSE.play, POSE.perk, POSE.cheer, POSE.pray, POSE.lie, POSE.scratch],
]);

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';
const serialOf = (world: World, id: number): number => personOf(world, id)?.serial ?? -1;
export const likes = (world: World, a: number, b: number): number =>
  world.store(Memory).get(a)?.valenceOf(subjects.creature(b)) ?? 0;

export function tiesOf(world: World, id: number): Ties {
  const store = world.store(Ties);
  let card = store.get(id);
  if (!card) {
    card = { list: [], idol: -1, idolSerial: -1, idolSince: 0, learned: 0, rest: 0, met: false };
    store.set(id, card);
  }
  return card;
}

export const tieWith = (world: World, id: number, other: number): Tie | undefined =>
  world.hasComponent(Ties)
    ? world
        .store(Ties)
        .get(id)
        ?.list.find((tie) => tie.who === other)
    : undefined;

export const stageOf = (world: World, id: number, other: number): number =>
  tieWith(world, id, other)?.stage ?? 0;

function tieFor(world: World, id: number, other: number): Tie {
  const found = tieWith(world, id, other);
  if (found) return found;
  const tie: Tie = {
    ...{ who: other, serial: serialOf(world, other), stage: 0, since: world.tick, how: null },
    ...{ duels: 0, wins: 0, rest: 0 },
  };
  tiesOf(world, id).list.push(tie);
  return tie;
}

const others: number[] = [];
const around: number[] = [];

export const tiesSystem: System = {
  name: 'ties',
  update(world) {
    if (!world.hasComponent(Ties)) return;
    world.store(Creature).forEach((_tag, id) => {
      if ((world.tick + id * 3) % 6 === 0) echo(world, id);
      if ((world.tick + id * 11) % EVERY !== 0) return;
      const card = tiesOf(world, id);
      prune(world, card);
      friction(world, id);
      others.length = 0;
      world
        .store(Memory)
        .get(id)
        ?.forEachAbout('creature:', (subject) => {
          const other = Number(subject.slice('creature:'.length));
          if (other !== id && world.store(Creature).has(other)) others.push(other);
        });
      // Um jardim de antes dos laços já tinha amigas: elas só não tinham este nome.
      for (const other of others) settle(world, id, other, !card.met);
      card.met = true;
      if ((world.tick + id * 11) % IDOL_EVERY < EVERY) admire(world, id, card);
    });
  },
};

/** Quem se foi, e quem nasceu com o número de quem se foi. */
function prune(world: World, card: Ties): void {
  const here = (id: number, serial: number): boolean =>
    world.store(Creature).has(id) && serialOf(world, id) === serial;
  for (let i = card.list.length - 1; i >= 0; i--) {
    const tie = card.list[i]!;
    if (!here(tie.who, tie.serial)) card.list.splice(i, 1);
  }
  if (card.idol >= 0 && !here(card.idol, card.idolSerial)) card.idol = -1;
}

// --- O QUE AS SEPARA ----------------------------------------------------------------

const rivalsOf = (card: Ties): number =>
  card.list.reduce((count, tie) => count + (tie.stage === -1 ? 1 : 0), 0);

/**
 * O QUANTO DUAS NÃO COMBINAM.
 *
 * Gênio conta — duas de pavio curto, uma boa e uma má. Mas num jardim que desce inteiro de
 * uma primeira criatura mansa os gênios saem todos parecidos, e ninguém brigaria nunca.
 * O resto é o que não se explica: há pares que não se batem, e é sempre o mesmo par.
 */
function clash(world: World, a: number, b: number): number {
  const [mine, theirs] = [world.store(Personality).get(a), world.store(Personality).get(b)];
  if (!mine || !theirs) return 0;
  const [low, high] = [serialOf(world, a), serialOf(world, b)].sort((x, y) => x - y);
  const luck = (Math.imul(low! * 7919 + high! * 104729 + 13, 2654435761) >>> 8) % 1000;
  return (
    luck / 1000 +
    Math.min(mine.aggression, theirs.aggression) * 0.7 +
    Math.abs(mine.kindness - theirs.kindness) * 0.5
  );
}

/** Os três motivos. Cada um pesa conforme quem ela é. */
function friction(world: World, id: number): void {
  const here = world.store(Transform).get(id);
  const mind = world.store(Mind).get(id);
  const traits = world.store(Personality).get(id);
  const bio = world.store(Bio).get(id);
  if (!here || !mind || !traits || !bio || isBaby(bio) || mind.intent === 'sleep') return;
  if (!world.hasResource(CreatureIndexResource)) return;
  const temper = 0.35 + traits.aggression * 0.7 + (1 - traits.kindness) * 0.35;
  const nest = world.store(Nest).get(id);
  const best = world.store(Bond).get(id)?.friend ?? -1;
  const full = rivalsOf(tiesOf(world, id)) >= MOST_RIVALS;
  world.getResource(CreatureIndexResource).query(here.x, here.y, 90, around);
  for (const other of around) {
    if (other === id || kinship(world, id, other)) continue;
    const at = world.store(Transform).get(other);
    const their = world.store(Mind).get(other);
    const body = world.store(Bio).get(other);
    if (!at || !their || !body || isBaby(body)) continue;
    if (full && stageOf(world, id, other) !== -1) continue;
    const spark = (clash(world, id, other) - CLASH) * 5;
    if (spark <= 0) continue;
    let rub = 0;
    // A mesma fruta. Uma vai ficar sem.
    if (mind.intent === 'seekFood' && their.intent === 'seekFood') {
      if (mind.targetEntity >= 0 && mind.targetEntity === their.targetEntity) rub += 0.14;
    }
    // O meu canto, e não é minha amiga.
    if (nest && nest.attachment > 0.3 && stageOf(world, id, other) < 1) {
      const inside = Math.hypot(at.x - nest.x, at.y - nest.y) < 34;
      if (inside) rub += 0.12 * Math.max(0, traits.territoriality - 0.35);
    }
    // A mesma amiga: ciúme é gostar de menos gente do que se queria.
    if (best >= 0 && other !== best && world.store(Bond).get(other)?.friend === best) {
      const friend = world.store(Transform).get(best);
      if (friend && Math.hypot(at.x - friend.x, at.y - friend.y) < 80) {
        rub += 0.13 * (0.3 + traits.territoriality);
      }
    }
    if (rub <= 0) continue;
    world
      .store(Memory)
      .get(id)
      ?.record(subjects.creature(other), -0.75, rub * temper * Math.min(1.4, spark));
    // Cara feia se vê, e se devolve.
    if (likes(world, id, other) < -0.05) {
      world.store(Memory).get(other)?.record(subjects.creature(id), -0.6, 0.09);
      const emotions = world.store(Emotions).get(id);
      if (emotions) emotions.anger = clamp01(emotions.anger + 0.12);
    }
  }
}

// --- O QUE NASCE ENTRE DUAS -----------------------------------------------------------

/** O laço é um só, e as duas o guardam. Só muda quando estão frente a frente. */
function settle(world: World, a: number, b: number, old = false): void {
  const mine = likes(world, a, b);
  const theirs = likes(world, b, a);
  const known = tieWith(world, a, b);
  const stage = known?.stage ?? 0;
  const least = Math.min(mine, theirs);
  let next = stage;
  if (stage >= 1) {
    const top = world.store(Bond).get(a)?.friend === b && world.store(Bond).get(b)?.friend === a;
    if (least < APART) next = 0;
    else if (stage === 1 && top && least > BEST) next = 2;
    // A melhor é uma só. Quando o coração muda, a outra continua amiga.
    else if (stage === 2 && (least < FRIENDS || taken(world, a, b) || taken(world, b, a))) next = 1;
  } else if (least > FRIENDS) next = 1;
  else if (stage === 0 && mine < RIVALS && theirs < RIVALS) {
    const room = [a, b].every((one) => rivalsOf(tiesOf(world, one)) < MOST_RIVALS);
    next = room ? -1 : 0;
  } else if (stage === -1 && least > OVER_IT) next = 0;
  if (next === stage) return;

  const here = world.store(Transform).get(a);
  const there = world.store(Transform).get(b);
  if (!here || !there) return;
  // Amizade e briga acontecem na frente uma da outra. Esfriar acontece de longe.
  const near = Math.hypot(here.x - there.x, here.y - there.y) < FACE_TO_FACE;
  if (!near && next !== 0 && !old) return;
  for (const [id, other] of [
    [a, b],
    [b, a],
  ] as const) {
    const tie = tieFor(world, id, other);
    tie.stage = next;
    tie.since = world.tick;
    if (next !== 0) tie.how = recall(world, id, other, next > 0);
  }
  if (!old) tell(world, a, b, stage, next, here);
}

/** Ela já é inseparável de outra, de quem hoje gosta mais? */
function taken(world: World, id: number, best: number): boolean {
  const friend = world.store(Bond).get(id)?.friend ?? -1;
  return friend >= 0 && friend !== best && likes(world, id, friend) > likes(world, id, best) + 0.08;
}

/** A lembrança mais forte que uma tem da outra, do lado certo. */
function recall(world: World, id: number, other: number, good: boolean): string | null {
  const name = nameOf(world, other);
  let best: { text: string; intensity: number } | null = null;
  for (const episode of world.store(Memory).get(id)?.episodes ?? []) {
    if (episode.actor !== name || episode.valence > 0 !== good) continue;
    if (!best || episode.intensity > best.intensity) best = episode;
  }
  return best?.text ?? null;
}

const SAID: Readonly<Record<string, (name: string) => string>> = {
  '1': (name) => `${name} e eu somos amigas agora`,
  '2': (name) => `Não existe ninguém como ${name}`,
  '-1': (name) => `Não vou com a cara de ${name}`,
  peace: (name) => `${name} e eu fizemos as pazes`,
  apart: (name) => `${name} e eu já não somos amigas`,
};

function tell(
  world: World,
  a: number,
  b: number,
  was: number,
  now: number,
  at: { x: number; y: number },
): void {
  // De melhor amiga para amiga não é notícia: é a vida.
  if (was === 2 && now === 1) return;
  // Mãe e filhote já se gostam na casca. Ninguém escreve isso no diário.
  if (now > 0 && kinship(world, a, b)) return;
  const kind = now !== 0 ? String(now) : was < 0 ? 'peace' : 'apart';
  for (const [id, other] of [
    [a, b],
    [b, a],
  ] as const) {
    world
      .store(Memory)
      .get(id)
      ?.addEpisode({
        text: SAID[kind]!(nameOf(world, other)),
        valence: kind === '-1' ? -0.5 : kind === 'apart' ? -0.4 : 0.8,
        intensity: now === 2 ? 0.9 : 0.6,
        emotion: kind === '-1' ? 'raiva' : kind === 'apart' ? 'tristeza' : 'alegria',
        tick: world.tick,
        ...{ x: at.x, y: at.y, actor: nameOf(world, other) },
      });
    if (now > 0 && free(world, id)) pose(world, id, POSE.hug, 1.8);
  }
  const [one, two] = [nameOf(world, a), nameOf(world, b)];
  if (now > 0) makeNoise(world, 'hug', at.x, at.y, 0.7);
  if (now === 1) {
    chronicle(world, 'primeira-amizade', `${one} e ${two} ficaram amigas: as primeiras`, true);
  } else if (now === 2) {
    chronicle(world, `inseparaveis-${a}-${b}`, `${one} e ${two} são inseparáveis`);
  } else if (now === -1) {
    makeNoise(world, 'huff', at.x, at.y, 0.6);
    // Só as primeiras: num jardim cheio, isto acontece o tempo todo.
    chronicle(world, 'primeira-rivalidade', `${one} e ${two} não se bicam: as primeiras`, true);
  } else if (was < 0) {
    chronicle(world, `pazes-${a}-${b}`, `${one} e ${two} fizeram as pazes`);
  }
}

// --- QUEM ELA QUER SER ------------------------------------------------------------------

/** O que se admira: quem sabe coisas, quem viveu muito — e de quem se gosta. */
function admire(world: World, id: number, card: Ties): void {
  const bio = world.store(Bio).get(id);
  if (!bio) return;
  const small = isBaby(bio);
  const mine = skill(world, id);
  let best = -1;
  // Trocar de ídolo custa: quem ela já imita larga na frente.
  let score = small ? 0.3 : ADMIRES;
  for (const other of others) {
    const their = world.store(Bio).get(other);
    const liked = likes(world, id, other);
    if (!their || liked < 0.22 || their.age <= bio.age) continue;
    const gap = skill(world, other) - mine;
    if (gap <= 0 && !small) continue;
    const worth =
      liked * 0.5 + gap + (isElder(their) ? 0.12 : 0) + (other === card.idol ? 0.15 : 0);
    if (worth <= score) continue;
    score = worth;
    best = other;
  }
  if (best === card.idol || best < 0) return;
  card.idol = best;
  card.idolSerial = serialOf(world, best);
  card.idolSince = world.tick;
  const at = world.store(Transform).get(id);
  const [who, whom] = [nameOf(world, id), nameOf(world, best)];
  world
    .store(Memory)
    .get(id)
    ?.addEpisode({
      text: `Quando eu crescer quero ser igual a ${whom}`,
      valence: 0.7,
      intensity: 0.6,
      emotion: 'admiração',
      tick: world.tick,
      ...{ x: at?.x ?? 0, y: at?.y ?? 0, actor: whom },
    });
  chronicle(world, 'primeiro-idolo', `${who} começou a imitar tudo o que ${whom} faz`, true);
}

function skill(world: World, id: number): number {
  let known = 0;
  for (const level of craftsOf(world, id).know) if (level >= KNOWS) known += 1;
  return Math.min(1, wordsOf(world, id) / 12) * 0.6 + known * 0.13;
}

/**
 * O ECO: a de cima se espreguiça, e meio segundo depois a pequena também.
 *
 * Ninguém combinou nada, e não ensina nada. É só o que se vê quando alguém admira alguém.
 */
function echo(world: World, id: number): void {
  const card = world.store(Ties).get(id);
  if (!card || card.idol < 0) return;
  const theirs = world.store(Behavior).get(card.idol);
  if (!theirs || !COPYABLE.has(theirs.pose) || theirs.elapsed < ECHO_AFTER) return;
  const mine = world.store(Behavior).get(id);
  const here = world.store(Transform).get(id);
  const there = world.store(Transform).get(card.idol);
  if (!mine || !here || !there || mine.pose !== POSE.none || !free(world, id)) return;
  if (Math.hypot(here.x - there.x, here.y - there.y) > ECHO_NEAR) return;
  const left = theirs.duration - theirs.elapsed;
  if (left < 0.5) return;
  pose(world, id, theirs.pose, left + 0.3);
}

// --- PARENTESCO ------------------------------------------------------------------------

export type Kinship = 'mãe' | 'pai' | 'de quem brotou' | 'filhote' | 'irmã' | 'irmão';

/** O que a outra é dela, no papel. */
export function kinship(world: World, id: number, other: number): Kinship | null {
  const me = personOf(world, id);
  const them = personOf(world, other);
  if (!me || !them) return null;
  if (me.parentA === them.serial || me.parentB === them.serial) {
    return them.sex === 'F' ? 'mãe' : them.sex === 'M' ? 'pai' : 'de quem brotou';
  }
  if (them.parentA === me.serial || them.parentB === me.serial) return 'filhote';
  const shared = [me.parentA, me.parentB].some(
    (one) => one >= 0 && (one === them.parentA || one === them.parentB),
  );
  return shared ? (them.sex === 'M' ? 'irmão' : 'irmã') : null;
}

// --- PARA QUEM MOSTRA --------------------------------------------------------------------

export interface TieView extends Kin {
  stage: number;
  kin: Kinship | null;
  /** O que uma sente pela outra, -1..1. Quase nunca é igual. */
  mine: number;
  theirs: number;
  /** Segundos desde que é assim. */
  for: number;
  how: string | null;
  duels: number;
  wins: number;
}
export interface TiesView {
  list: TieView[];
  idol: Kin | null;
  fans: Kin[];
  learned: number;
}

export function readTies(world: World, id: number): TiesView {
  const view: TiesView = { list: [], idol: null, fans: [], learned: 0 };
  if (!world.hasComponent(Ties) || !world.store(Creature).has(id)) return view;
  const card = world.store(Ties).get(id);
  world.store(Creature).forEach((_tag, other) => {
    if (other === id) return;
    const person = personOf(world, other);
    if (!person) return;
    if (world.store(Ties).get(other)?.idol === id) view.fans.push(asKin(person));
    const tie = card?.list.find((one) => one.who === other);
    const mine = likes(world, id, other);
    const kin = kinship(world, id, other);
    if (!tie?.stage && !kin && Math.abs(mine) < 0.3) return;
    view.list.push({
      ...asKin(person),
      ...{ stage: tie?.stage ?? 0, kin, mine, theirs: likes(world, other, id) },
      for: tie ? (world.tick - tie.since) / 20 : 0,
      ...{ how: tie?.how ?? null, duels: tie?.duels ?? 0, wins: tie?.wins ?? 0 },
    });
  });
  const rank = (one: TieView): number =>
    one.stage === 2 ? 4 : one.stage === -1 ? 2.5 + Math.abs(one.mine) : one.stage * 2 + one.mine;
  view.list.sort((a, b) => rank(b) - rank(a));
  view.learned = card?.learned ?? 0;
  const idol = card && card.idol >= 0 ? personOf(world, card.idol) : null;
  if (idol) view.idol = asKin(idol);
  return view;
}

/** Quem é quem para a escolhida: um sinal em cima da cabeça de cada uma. */
export function readMarks(world: World, id: number | null): Array<{ id: number; mark: TieSign }> {
  if (id === null || !world.hasComponent(Ties)) return [];
  const card = world.store(Ties).get(id);
  if (!card) return [];
  const marks = new Map<number, TieSign>();
  world.store(Ties).forEach((theirs, other) => {
    if (theirs.idol === id) marks.set(other, 'fan');
  });
  for (const { who, stage } of card.list) {
    if (stage === 2) marks.set(who, 'best');
    else if (stage === 1) marks.set(who, 'friend');
    else if (stage === -1) marks.set(who, 'rival');
  }
  if (card.idol >= 0) marks.set(card.idol, 'idol');
  return [...marks].map(([who, mark]) => ({ id: who, mark }));
}

/** A TEIA: quem é de quem, no jardim inteiro. */
export interface Web {
  nodes: Array<{ id: number; name: string; look: Look; baby: boolean }>;
  links: Array<{ a: number; b: number; kind: 'best' | 'friend' | 'rival' | 'idol' }>;
}

export function readWeb(world: World): Web {
  const web: Web = { nodes: [], links: [] };
  if (!world.hasComponent(Ties)) return web;
  world.store(Creature).forEach((_tag, id) => {
    const look = world.store(Appearance).get(id)?.look;
    const bio = world.store(Bio).get(id);
    if (!look || !bio) return;
    web.nodes.push({ id, name: nameOf(world, id), look, baby: isBaby(bio) });
    const card = world.store(Ties).get(id);
    if (!card) return;
    for (const { who, stage } of card.list) {
      if (who <= id || stage === 0) continue;
      web.links.push({
        a: id,
        b: who,
        kind: stage === 2 ? 'best' : stage > 0 ? 'friend' : 'rival',
      });
    }
    if (card.idol >= 0) web.links.push({ a: id, b: card.idol, kind: 'idol' });
  });
  return web;
}
