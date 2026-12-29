import { POSE, WORD_TEXT, clamp01, subjects } from '@core';
import { Transform, type World } from '@engine';
import {
  Attributes,
  Bio,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
  Words,
} from '@creatures';
import { makeNoise } from '@world';
import { isBaby, isElder } from './age';
import { chronicle } from './chronicle';
import { begin, end, free, go, pose, type Company } from './company';
import { CRAFT_COUNT, KNOWS, knowOf, learn, type Craft } from './crafts';
import { runFrom } from './faith';
import { Ties, tieWith, tiesOf } from './ties';

/**
 * CARA A CARA, E LADO A LADO.
 *
 * As duas cenas que os laços fazem acontecer: duas rivais se ENCARAM, até uma piscar; e
 * quem admira IMITA — três gestos, um atrás do outro, meio segundo atrasada — e sai de lá
 * sabendo uma coisa que não sabia.
 */
const FACE_NEAR = 95;
const MIMIC_NEAR = 100;
/** Tiques até se encararem de novo, e até imitar de novo. */
const DUEL_RESTS = 1500;
const MIMIC_RESTS = 1300;
const STARES = 2.6;
/** Forças parecidas demais: ninguém pisca, e as duas acabam rindo. */
const EVEN = 0.045;
const GESTURE = 1.7;
const LATE = 0.5;

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

/** Há alguém ali por quem ela largaria o que está fazendo? */
export function tempted(world: World, id: number): boolean {
  const here = world.store(Transform).get(id);
  const traits = world.store(Personality).get(id);
  const bio = world.store(Bio).get(id);
  if (!here || !traits || !bio || !world.hasComponent(Ties)) return false;
  const card = tiesOf(world, id);
  const within = (other: number, reach: number): boolean => {
    const at = world.store(Transform).get(other);
    return !!at && Math.hypot(at.x - here.x, at.y - here.y) < reach && free(world, other);
  };
  for (const tie of card.list) {
    if (tie.stage !== -1 || world.tick < tie.rest || !within(tie.who, FACE_NEAR)) continue;
    if (!world.rng.chance(0.12 + traits.aggression * 0.3 + traits.bravery * 0.1)) continue;
    begin(world, 'duel', id, tie.who);
    return true;
  }
  if (card.idol < 0 || world.tick < card.rest || !within(card.idol, MIMIC_NEAR)) return false;
  if (!world.rng.chance(isBaby(bio) ? 0.3 : 0.12)) return false;
  card.rest = world.tick + MIMIC_RESTS;
  begin(world, 'mimic', id, card.idol);
  return true;
}

// --- ENCARAR ----------------------------------------------------------------------------

/** Tamanho conta, e coragem conta mais. Doente ou velha, menos. */
function might(world: World, id: number): number {
  const traits = world.store(Personality).get(id);
  const needs = world.store(Needs).get(id);
  const bio = world.store(Bio).get(id);
  const size = (world.store(Attributes).get(id)?.size ?? 18) / 22;
  return (
    size * 0.35 +
    (traits?.bravery ?? 0.5) * 0.35 +
    (traits?.aggression ?? 0.4) * 0.2 +
    (needs?.health ?? 1) * 0.2 -
    (bio && isElder(bio) ? 0.08 : 0) +
    world.rng.next() * 0.3
  );
}

export function duel(world: World, id: number, mine: Company): void {
  const other = mine.with;
  const here = world.store(Transform).get(id)!;
  const there = world.store(Transform).get(other)!;
  const away = Math.hypot(there.x - here.x, there.y - here.y);
  if (mine.turn === 0) {
    if (mine.age > 7) return end(world, id, other);
    go(world, id, there.x, there.y, 'socialize');
    go(world, other, here.x, here.y, 'socialize');
    if (away > (world.store(Attributes).get(id)?.size ?? 16) * 2 + 6) return;
    mine.turn = 1;
    mine.clock = 0;
    makeNoise(world, 'huff', here.x, here.y);
    return;
  }
  if (mine.turn === 1) {
    // Paradas, de peito aberto. Quem anda primeiro perdeu.
    for (const one of [id, other]) {
      const at = one === id ? here : there;
      go(world, one, at.x, at.y, 'socialize');
      pose(world, one, POSE.brave, STARES);
      const emotions = world.store(Emotions).get(one)!;
      emotions.anger = Math.max(emotions.anger, 0.4);
    }
    if (mine.clock < STARES) return;
    settleDuel(world, id, other, here, there);
  }
}

function settleDuel(
  world: World,
  id: number,
  other: number,
  here: { x: number; y: number },
  there: { x: number; y: number },
): void {
  end(world, id, other);
  const gap = might(world, id) - might(world, other);
  const ties = [tieWith(world, id, other), tieWith(world, other, id)];
  for (const tie of ties) {
    if (!tie) continue;
    tie.duels += 1;
    tie.rest = world.tick + DUEL_RESTS;
  }
  const names = [nameOf(world, id), nameOf(world, other)] as const;
  if (Math.abs(gap) < EVEN) {
    // Ninguém piscou. É assim que se começa a respeitar alguém.
    for (const [a, b] of [
      [id, other],
      [other, id],
    ] as const) {
      pose(world, a, POSE.laugh, 1.6);
      world.store(Memory).get(a)?.record(subjects.creature(b), 0.8, 0.4);
      world.store(Emotions).get(a)!.anger = 0;
      note(world, a, here, `${nameOf(world, b)} e eu nos encaramos até cair na risada`, 0.5, b);
    }
    makeNoise(world, 'giggle', here.x, here.y, 0.7);
    chronicle(world, `empate-${id}-${other}`, `${names[0]} e ${names[1]} se encararam até rir`);
    return;
  }
  const [winner, loser] = gap > 0 ? [id, other] : [other, id];
  const won = ties[gap > 0 ? 0 : 1];
  if (won) won.wins += 1;
  pose(world, winner, POSE.proud, 1.8);
  const proud = world.store(Emotions).get(winner)!;
  proud.happiness = clamp01(proud.happiness + 0.12);
  proud.anger = clamp01(proud.anger - 0.3);
  const beaten = world.store(Emotions).get(loser)!;
  beaten.fear = clamp01(beaten.fear + 0.18);
  beaten.happiness = clamp01(beaten.happiness - 0.1);
  const mind = world.store(Mind).get(loser)!;
  const at = loser === id ? here : there;
  runFrom(world, loser, mind, at, loser === id ? there : here, 110);
  world.store(Memory).get(winner)?.record(subjects.creature(loser), -0.25, 0.06);
  world.store(Memory).get(loser)?.record(subjects.creature(winner), -0.45, 0.1);
  makeNoise(world, 'yelp', at.x, at.y, 0.3);
  note(world, winner, at, `Encarei ${nameOf(world, loser)}, e ela desviou primeiro`, 0.5, loser);
  note(world, loser, at, `${nameOf(world, winner)} me encarou, e eu desviei`, -0.4, winner);
  chronicle(
    world,
    'primeiro-encontro-de-rivais',
    `${nameOf(world, winner)} encarou ${nameOf(world, loser)} até ela desviar os olhos`,
    true,
  );
}

function note(
  world: World,
  id: number,
  at: { x: number; y: number },
  text: string,
  valence: number,
  about: number,
): void {
  world
    .store(Memory)
    .get(id)
    ?.addEpisode({
      text,
      valence,
      intensity: 0.5,
      emotion: valence > 0 ? 'orgulho' : 'vergonha',
      tick: world.tick,
      ...{ x: at.x, y: at.y, actor: nameOf(world, about) },
    });
}

// --- IMITAR -----------------------------------------------------------------------------

const GESTURES = [POSE.stretch, POSE.roll, POSE.lookUp, POSE.shake, POSE.cheer, POSE.dig];

export function mimic(world: World, id: number, mine: Company): void {
  const idol = mine.with;
  const here = world.store(Transform).get(id)!;
  const there = world.store(Transform).get(idol)!;
  if (mine.turn === 0) {
    if (mine.age > 9) return end(world, id, idol);
    go(world, id, there.x, there.y, 'socialize');
    go(world, idol, there.x, there.y, 'watch');
    if (Math.hypot(there.x - here.x, there.y - here.y) > 40) return;
    mine.turn = 1;
    mine.clock = 0;
    return;
  }
  go(world, id, here.x, here.y, 'watch');
  go(world, idol, there.x, there.y, 'watch');
  // A outra faz; meio segundo depois, ela também.
  const gesture = GESTURES[(idol + mine.turn * 2 + mine.side + 6) % GESTURES.length]!;
  if (mine.clock < GESTURE) pose(world, idol, gesture, GESTURE);
  if (mine.clock > LATE && mine.clock < GESTURE + LATE) pose(world, id, gesture, GESTURE);
  if (mine.clock < GESTURE + LATE) return;
  if (mine.turn < 3) {
    mine.turn += 1;
    mine.clock = 0;
    return;
  }
  end(world, id, idol);
  // A outra percebe. E acha graça.
  pose(world, idol, POSE.laugh, 1.4);
  pose(world, id, POSE.cheer, 1.4);
  makeNoise(world, 'giggle', there.x, there.y, 0.6);
  world.store(Memory).get(idol)?.record(subjects.creature(id), 0.9, 0.25);
  world.store(Memory).get(id)?.record(subjects.creature(idol), 0.9, 0.12);
  for (const one of [id, idol]) {
    const needs = world.store(Needs).get(one)!;
    const emotions = world.store(Emotions).get(one)!;
    needs.play = clamp01(needs.play - 0.2);
    emotions.happiness = clamp01(emotions.happiness + 0.08);
    emotions.loneliness = clamp01(emotions.loneliness - 0.2);
  }
  const got = pickUp(world, id, idol);
  if (got) tiesOf(world, id).learned += 1;
  note(world, id, here, `Imitei ${nameOf(world, idol)}${got ? `. ${got}` : ''}`, 0.6, idol);
}

/** O que passa de uma para a outra: uma palavra, um ofício, ou um gosto. */
function pickUp(world: World, id: number, idol: number): string | null {
  const [mine, theirs] = [world.store(Words).get(id), world.store(Words).get(idol)];
  const crafts: Craft[] = [];
  for (let craft = 0; craft < CRAFT_COUNT; craft++) {
    if (knowOf(world, idol, craft as Craft) < KNOWS) continue;
    if (knowOf(world, id, craft as Craft) < KNOWS) crafts.push(craft as Craft);
  }
  if (crafts.length > 0 && world.rng.chance(0.5)) {
    const craft = world.rng.pick(crafts);
    return learn(world, id, craft, 0.3, { kind: 'kin', id: idol }) ? 'Aprendi um truque' : null;
  }
  const word = mine && theirs ? theirs.somethingToTeach(mine) : -1;
  if (word >= 0) {
    return mine!.hear(word, 0.34) ? `Agora sei dizer “${WORD_TEXT[word]}”` : null;
  }
  return taste(world, id, idol);
}

/** Gostar do que a outra gosta, e temer o que ela teme. */
function taste(world: World, id: number, idol: number): string | null {
  const memory = world.store(Memory).get(id);
  let subject = '';
  let strongest = 0.3;
  let good = true;
  for (const prefix of ['thing:', 'food:', 'player']) {
    world
      .store(Memory)
      .get(idol)
      ?.forEachAbout(prefix, (about, trace) => {
        const feeling = trace.valence * trace.strength;
        const apart = Math.abs(feeling - (memory?.valenceOf(about) ?? 0));
        if (Math.abs(feeling) < 0.25 || apart <= strongest) return;
        strongest = apart;
        subject = about;
        good = feeling > 0;
      });
  }
  if (!subject || !memory) return null;
  memory.record(subject, good ? 0.9 : -0.9, 0.3);
  return good ? 'Passei a gostar do que ela gosta' : 'Passei a ter medo do que ela teme';
}
