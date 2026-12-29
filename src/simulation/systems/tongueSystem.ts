import {
  MEANING,
  MEANING_COUNT,
  adopt,
  clamp01,
  createTongue,
  favourite,
  freshSounds,
  inheritSounds,
  invent,
  listen,
  mishear,
  settle,
  subjects,
  type TongueState,
} from '@core';
import { Transform, type System, type World } from '@engine';
import {
  Bio,
  Creature,
  Emotions,
  Identity,
  Lineage,
  Memory,
  Mind,
  Needs,
  Nest,
  Tongue,
} from '@creatures';
import { Item, SceneryResource, TerrainResource, WeatherResource, findNearestWater } from '@world';
import { CreatureIndexResource } from '../creatureIndex';
import { chronicle } from '../chronicle';
import { isBaby } from '../age';
import { LineagesResource } from '../lineages';
import { RegistryResource, personOf } from '../registry';
import { PlayerResource } from '../player';
import { SpeechwaysResource, type Speechways } from '../speechways';
import { SpeechResource, passOn } from './teachingSystem';

/**
 * AS CONVERSAS DELAS.
 *
 * Aqui a língua de `core/tongue` ganha boca, ouvido e assunto. Uma criatura fala
 * do que está na frente dela — do lago quando está no lago, da chuva quando chove,
 * de você quando você está por perto —, e é por isso que dá para decifrá-la
 * olhando: a legenda é o próprio jardim.
 *
 * E falar SERVE. "Perigo" gritado por quem viu a pedra cair faz correr quem
 * entende — e só quem entende. Quem veio de longe e fala outra coisa fica parado,
 * olhando. É a primeira vez neste jogo que não falar a língua custa alguma coisa.
 */

/** A que distância uma conversa se ouve, e um grito. */
const TALK_RANGE = 84;
const SHOUT_RANGE = 170;
/** Segundos entre dois assuntos de quem está à toa. */
const QUIET_MIN = 16;
const QUIET_MAX = 38;
/** E de quem parou para conversar. */
const CHAT_MIN = 5;
const CHAT_MAX = 11;
/** Quanto a outra leva para responder. */
const REPLY_MIN = 1.3;
const REPLY_MAX = 2.4;
/** A chance de a conversa continuar depois de uma resposta. */
const GOES_ON = 0.55;
/** Mais que isto numa roda, ninguém escuta mais ninguém. */
const AUDIENCE = 4;
/** A chance de ouvir errado. Filhote ouve errado muito mais. */
const SLIP = 0.035;
const SLIP_BABY = 0.16;
/**
 * O ALARME NÃO ECOA.
 *
 * Quem grita assusta, quem se assusta foge, quem foge grita: na primeira versão
 * um susto virava um jardim inteiro gritando "perigo" sem parar, por minutos —
 * sete mil gritos medidos em vinte e cinco. Quem acabou de ouvir o aviso não o
 * repassa, e o susto de ouvir é menor que o de ver.
 */
const HUSH_AFTER_SHOUT = 50;
const HUSH_AFTER_HEARING = 30;
const WARNED = 0.45;
/** De quanto em quanto tempo se olha a língua do jardim inteiro. */
const CENSUS_EVERY = 30;
/** Quantos precisam concordar para uma palavra ter "pegado", e em que bando. */
const CAUGHT_ON = 0.7;
const CAUGHT_ON_CROWD = 6;
/** Em quantas palavras duas linhagens discordam até serem duas línguas. */
const TWO_TONGUES = 6;
/** Uma linhagem só tem um jeito de falar se for bastante gente concordando. */
const CLAN = 7;
const CLAN_AGREES = 0.5;

const SILENT: ReadonlySet<string> = new Set(['sleep', 'attack', 'flee']);

/** A língua de alguém — criada na primeira vez que se precisa dela. */
export function tongueOf(world: World, id: number): TongueState {
  const store = world.store(Tongue);
  const mine = store.get(id);
  if (mine) return mine;

  // Ela traz de casa o sotaque e as palavras dos pais, meio ouvidas. É por isso
  // que uma família fala parecido, e que o dialeto anda com o sangue sem ser
  // gene nenhum.
  const parent = parentTongue(world, id);
  const { rng } = world;
  const tongue = createTongue(parent ? inheritSounds(parent.sounds, rng) : freshSounds(rng));
  tongue.next = rng.range(2, 14);
  if (parent) {
    for (let meaning = 0; meaning < MEANING_COUNT; meaning++) {
      const saying = favourite(parent, meaning);
      if (!saying || !rng.chance(0.75)) continue;
      const form = rng.chance(SLIP_BABY) ? mishear(saying.form, tongue.sounds, rng) : saying.form;
      adopt(tongue, meaning, form, 0.3);
    }
  }
  store.set(id, tongue);
  return tongue;
}

/** Alguém de quem ela possa ter aprendido a falar: a mãe, o pai, ou qualquer uma. */
function parentTongue(world: World, id: number): TongueState | null {
  const tongues = world.store(Tongue);
  const lineage = world.store(Lineage).get(id);
  const names = [lineage?.parentA, lineage?.parentB].filter(Boolean);
  let family: TongueState | null = null;
  let anyone: TongueState | null = null;
  tongues.forEach((tongue, entity) => {
    anyone ??= tongue;
    if (family || names.length === 0) return;
    if (names.includes(world.store(Identity).get(entity)?.name)) family = tongue;
  });
  return family ?? anyone;
}

/** Como ela diz aquilo. Se nunca precisou, inventa agora. */
export function sayingFor(world: World, id: number, meaning: number): string {
  const tongue = tongueOf(world, id);
  const known = favourite(tongue, meaning);
  if (known) return known.form;
  const bio = world.store(Bio).get(id);
  const form = invent(tongue, meaning, bio ? isBaby(bio) : false, world.rng);
  const name = world.store(Identity).get(id)?.name ?? '?';
  chronicle(
    world,
    'primeira-inventada',
    `${name} inventou a primeira palavra da espécie: “${form}”`,
    true,
  );
  if (meaning === MEANING.player) {
    chronicle(world, 'nome-voce', `${name} inventou um nome para você: “${form}”`, true);
  }
  return form;
}

export interface UtterOptions {
  /** Para quem, ou -1. */
  to?: number;
  tone?: 'speech' | 'shout' | 'plea';
}

/**
 * DIZER, na língua dela. Uma ou duas palavras: "quero água".
 *
 * Quem está perto escuta, aprende e — se entendeu — reage. Devolve quantas
 * entenderam.
 */
export function utter(
  world: World,
  speaker: number,
  meanings: readonly number[],
  { to = -1, tone = 'speech' }: UtterOptions = {},
): number {
  const here = world.store(Transform).get(speaker);
  if (!here || meanings.length === 0) return 0;
  const forms = meanings.map((meaning) => sayingFor(world, speaker, meaning));

  let understood = 0;
  let puzzled = -1;
  for (const listener of audience(
    world,
    speaker,
    here,
    tone === 'shout' ? SHOUT_RANGE : TALK_RANGE,
  )) {
    const mind = world.store(Mind).get(listener);
    if (!mind || (mind.intent === 'sleep' && tone !== 'shout')) continue;
    const tongue = tongueOf(world, listener);
    if (tone === 'shout') tongue.hush = HUSH_AFTER_HEARING;
    const bio = world.store(Bio).get(listener);
    const slip = bio && isBaby(bio) ? SLIP_BABY : SLIP;
    let all = true;
    meanings.forEach((meaning, i) => {
      if (!listen(tongue, meaning, forms[i]!, slip, world.rng)) all = false;
    });
    if (!all) {
      puzzled = listener;
      continue;
    }
    understood += 1;
    react(world, speaker, listener, meanings[meanings.length - 1]!, here);
  }

  // Foi entendida: aposta mais no que disse.
  if (understood > 0) {
    const mine = tongueOf(world, speaker);
    meanings.forEach((meaning, i) => settle(mine, meaning, forms[i]!, 0.6));
    const emotions = world.store(Emotions).get(speaker);
    if (emotions) emotions.loneliness = clamp01(emotions.loneliness - 0.04);
  }

  if (world.hasResource(SpeechResource)) {
    const said = world.getResource(SpeechResource);
    if (said.length < 24) {
      said.push({ speaker, word: meanings[0]!, to, forms, meanings: [...meanings], tone, puzzled });
    }
  }
  return understood;
}

const heard: number[] = [];

function audience(world: World, speaker: number, here: Transform, range: number): number[] {
  heard.length = 0;
  const transforms = world.store(Transform);
  const within = (id: number): boolean => {
    const there = transforms.get(id);
    return !!there && Math.hypot(there.x - here.x, there.y - here.y) <= range;
  };
  const found: number[] = [];
  if (world.hasResource(CreatureIndexResource)) {
    world.getResource(CreatureIndexResource).query(here.x, here.y, range, found);
  } else world.store(Creature).forEach((_tag, id) => found.push(id));
  const limit = range > TALK_RANGE ? AUDIENCE * 4 : AUDIENCE;
  for (const id of found) {
    if (id === speaker || !world.store(Creature).has(id) || !within(id)) continue;
    heard.push(id);
    if (heard.length >= limit) break;
  }
  return heard;
}

/** O que uma palavra ENTENDIDA faz em quem a ouve. */
function react(
  world: World,
  speaker: number,
  listener: number,
  meaning: number,
  from: { x: number; y: number },
): void {
  const emotions = world.store(Emotions).get(listener);
  const needs = world.store(Needs).get(listener);
  const mind = world.store(Mind).get(listener);
  const memory = world.store(Memory).get(listener);
  if (!emotions || !needs || !mind || !memory) return;

  // Ser entendida e entender é a forma mais barata de companhia que existe.
  emotions.loneliness = clamp01(emotions.loneliness - 0.03);
  memory.record(subjects.creature(speaker), 0.35, 0.04);

  switch (meaning) {
    case MEANING.danger:
      // O AVISO. Quem entendeu já sabe de onde correr, sem ter visto nada.
      emotions.fear = Math.max(emotions.fear, Math.min(WARNED, emotions.fear + 0.2));
      memory.record(subjects.place(from.x, from.y), -0.5, 0.2);
      mind.surprise = Math.max(mind.surprise, 1.2);
      // Quem já está correndo não para para pensar porque alguém gritou.
      if (mind.intent !== 'flee') mind.commitment = 0;
      break;
    case MEANING.food:
    case MEANING.player:
      passOn(world, speaker, listener, meaning);
      break;
    case MEANING.play:
      needs.play = clamp01(needs.play + 0.1);
      break;
    case MEANING.sleep:
      emotions.sleepiness = clamp01(emotions.sleepiness + 0.04);
      break;
    case MEANING.good:
    case MEANING.thanks:
    case MEANING.friend:
      emotions.happiness = clamp01(emotions.happiness + 0.03);
      break;
  }
}

/** Do que está acontecendo com ela, o que vale a pena dizer. */
function topicOf(world: World, id: number, here: Transform, chatting: boolean): number[] {
  const mind = world.store(Mind).get(id)!;
  const needs = world.store(Needs).get(id)!;
  const emotions = world.store(Emotions).get(id)!;

  // Primeiro o corpo: o que ela QUER.
  if (needs.thirst > 0.55) return [MEANING.want, MEANING.water];
  if (needs.hunger > 0.55) return [MEANING.want, MEANING.food];
  if (emotions.sleepiness > 0.75) return [MEANING.want, MEANING.sleep];

  const topics: number[] = [];
  const add = (meaning: number, times = 1): void => {
    for (let i = 0; i < times; i++) topics.push(meaning);
  };

  // Depois o que está fazendo, e depois o que está vendo.
  if (mind.intent === 'seekFood') add(MEANING.food, 4);
  else if (mind.intent === 'seekWater') add(MEANING.water, 4);
  else if (mind.intent === 'play') add(MEANING.play, 4);
  else if (mind.intent === 'share') add(MEANING.gift, 3);
  else if (mind.intent === 'search') add(MEANING.look, 2);
  else if (mind.intent === 'approachPlayer') add(MEANING.player, 4);

  const rain = world.hasResource(WeatherResource)
    ? world.getResource(WeatherResource).intensity
    : 0;
  if (rain > 0.3) add(MEANING.rain, 3);

  if (world.hasResource(PlayerResource)) {
    const you = world.getResource(PlayerResource);
    if (you.present && Math.hypot(you.x - here.x, you.y - here.y) < 110) add(MEANING.player, 3);
  }
  if (world.hasResource(TerrainResource)) {
    if (findNearestWater(world.getResource(TerrainResource), here.x, here.y, 46))
      add(MEANING.water, 2);
  }
  if (world.hasResource(SceneryResource)) {
    for (const piece of world.getResource(SceneryResource)) {
      if (Math.abs(piece.x - here.x) > 46 || Math.abs(piece.y - here.y) > 46) continue;
      if (piece.kind === 'tree') add(MEANING.tree);
      else if (piece.kind === 'rock') add(MEANING.rock);
    }
  }
  const transforms = world.store(Transform);
  world.store(Item).forEach((item, entity) => {
    const spot = transforms.get(entity);
    if (!spot || Math.abs(spot.x - here.x) > 50 || Math.abs(spot.y - here.y) > 50) return;
    if (item.kind === 'fruit') add(MEANING.food);
    else if (item.kind === 'gift') add(MEANING.gift, 2);
    else if (item.kind === 'ball') add(MEANING.play, 2);
  });
  const nest = world.store(Nest).get(id);
  if (nest && Math.hypot(nest.x - here.x, nest.y - here.y) < 40) add(MEANING.home, 2);
  if (chatting) add(MEANING.friend, 2);
  if (emotions.happiness > 0.72) add(MEANING.good, 2);

  if (topics.length === 0) return [];
  const first = world.rng.pick(topics);
  // "Água boa", "olha, chuva": duas palavras são uma frase, e uma frase é
  // bicho de verdade falando.
  if (world.rng.chance(0.22) && first !== MEANING.good && first !== MEANING.look) {
    return emotions.happiness > 0.55 ? [first, MEANING.good] : [MEANING.look, first];
  }
  return [first];
}

export const tongueSystem: System = {
  name: 'tongue',
  update(world, dt) {
    if (!world.hasComponent(Tongue)) return;
    const { rng } = world;
    const minds = world.store(Mind);
    const transforms = world.store(Transform);
    const emotionsStore = world.store(Emotions);

    world.store(Creature).forEach((_tag, self) => {
      const mind = minds.get(self);
      const here = transforms.get(self);
      const emotions = emotionsStore.get(self);
      if (!mind || !here || !emotions) return;
      const tongue = tongueOf(world, self);

      // O GRITO não espera a vez: sai no instante em que ela começa a fugir.
      tongue.hush = Math.max(0, tongue.hush - dt);
      if (mind.intent === 'flee' && tongue.hush <= 0 && emotions.fear > 0.35) {
        utter(world, self, [MEANING.danger], { tone: 'shout' });
        tongue.hush = HUSH_AFTER_SHOUT;
        tongue.next = rng.range(QUIET_MIN, QUIET_MAX);
        return;
      }

      tongue.next -= dt;
      if (tongue.next > 0) return;
      if (SILENT.has(mind.intent) || emotions.fear > 0.6) {
        tongue.next = 4;
        tongue.reply = -1;
        return;
      }

      const chatting = mind.intent === 'socialize' || mind.intent === 'share';
      const answering = tongue.reply >= 0;
      const words = !answering
        ? topicOf(world, self, here, chatting)
        : tongue.also === undefined
          ? [tongue.reply]
          : [tongue.reply, tongue.also];
      tongue.reply = -1;
      delete tongue.also;
      tongue.next = chatting ? rng.range(CHAT_MIN, CHAT_MAX) : rng.range(QUIET_MIN, QUIET_MAX);
      if (words.length === 0) return;

      const near = audience(world, self, here, TALK_RANGE);
      // Falando sozinha: a primeira do mundo não tem com quem, e fala mesmo
      // assim. Com vizinhas por perto, quase nunca.
      if (near.length === 0 && !rng.chance(0.4)) return;
      const partner = near[0] ?? -1;
      utter(world, self, words, { to: partner });

      // A VEZ DA OUTRA. É a resposta que faz disto uma conversa: ela repete a
      // coisa com a palavra DELA, e se as duas forem diferentes, o jogador vê a
      // negociação acontecer.
      if (partner >= 0 && rng.chance(answering ? GOES_ON : 0.8)) {
        const theirs = tongueOf(world, partner);
        theirs.reply = words[words.length - 1]!;
        theirs.next = rng.range(REPLY_MIN, REPLY_MAX);
      }
    });

    if (!world.hasResource(SpeechwaysResource)) return;
    const ways = world.getResource(SpeechwaysResource);
    ways.next -= dt;
    if (ways.next <= 0) {
      ways.next = CENSUS_EVERY;
      census(world, ways);
    }
  },
};

/** O que o jardim diz, no geral — e se ainda é um jardim só, ou dois. */
function census(world: World, ways: Speechways): void {
  const tongues = world.store(Tongue);
  const creatures = world.store(Creature);
  const tally: Array<Map<string, number>> = Array.from({ length: MEANING_COUNT }, () => new Map());
  const clans = new Map<number, { size: number; tally: Array<Map<string, number>> }>();
  const registry = world.hasResource(RegistryResource) ? world.getResource(RegistryResource) : null;

  let speakers = 0;
  tongues.forEach((tongue, entity) => {
    if (!creatures.has(entity)) return;
    speakers += 1;
    const clanId = registry ? (personOf(world, entity)?.lineage ?? -1) : -1;
    let clan = clans.get(clanId);
    if (!clan) {
      clan = { size: 0, tally: Array.from({ length: MEANING_COUNT }, () => new Map()) };
      clans.set(clanId, clan);
    }
    clan.size += 1;
    for (let meaning = 0; meaning < MEANING_COUNT; meaning++) {
      const form = favourite(tongue, meaning)?.form;
      if (!form) continue;
      tally[meaning]!.set(form, (tally[meaning]!.get(form) ?? 0) + 1);
      clan.tally[meaning]!.set(form, (clan.tally[meaning]!.get(form) ?? 0) + 1);
    }
  });

  ways.common = tally.map((forms) => {
    const [form, count] = topOf(forms);
    return { form, share: speakers > 0 ? count / speakers : 0 };
  });

  if (speakers >= CAUGHT_ON_CROWD) {
    ways.common.forEach(({ form, share }, meaning) => {
      if (share < CAUGHT_ON) return;
      chronicle(
        world,
        `pegou-${meaning}`,
        `A palavra “${form}” pegou: quase todo mundo já diz assim`,
        true,
      );
    });
  }

  // DUAS LÍNGUAS. Só vale entre linhagens com gente bastante para ter um jeito
  // próprio de falar.
  if (!world.hasResource(LineagesResource)) return;
  const names = new Map(world.getResource(LineagesResource).list.map((one) => [one.id, one.name]));
  const large = [...clans.entries()]
    .filter(([id, clan]) => clan.size >= CLAN && names.has(id))
    .sort(([a], [b]) => a - b);
  for (let i = 0; i < large.length; i++) {
    for (let j = i + 1; j < large.length; j++) {
      const [idA, a] = large[i]!;
      const [idB, b] = large[j]!;
      let apart = 0;
      for (let meaning = 0; meaning < MEANING_COUNT; meaning++) {
        const [formA, sayA] = topOf(a.tally[meaning]!);
        const [formB, sayB] = topOf(b.tally[meaning]!);
        if (sayA < a.size * CLAN_AGREES || sayB < b.size * CLAN_AGREES) continue;
        if (formA !== formB) apart += 1;
      }
      if (apart < TWO_TONGUES) continue;
      chronicle(
        world,
        `linguas-${idA}-${idB}`,
        `${names.get(idA)} e ${names.get(idB)} já não falam a mesma língua`,
        true,
      );
    }
  }
}

function topOf(forms: Map<string, number>): [string, number] {
  let best = '';
  let most = 0;
  for (const [form, count] of forms) {
    if (count > most) {
      most = count;
      best = form;
    }
  }
  return [best, most];
}
