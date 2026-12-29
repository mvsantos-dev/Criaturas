import {
  ANCESTRAL_LOOK,
  COAT_LABEL,
  CREST_LABEL,
  EARS_LABEL,
  MACHINE,
  PATTERN_LABEL,
  POSE,
  RARE_COUNT,
  RARE_FIRST,
  RARE_NAME,
  REMEDIES,
  remedyInfo,
  subjects,
  type RemedyId,
  TAIL_LABEL,
  type Look,
} from '@core';
import { Transform, defineResource, type System, type World } from '@engine';
import { Appearance, Behavior, Bio, Creature, Identity, Memory, Words } from '@creatures';
import { SPECIES } from '@genetics';
import { AmbientResource } from '@world';
import { inTheCage } from './captivity';
import { companyOf } from './company';
import { moment } from './moments';
import { RegistryResource, personOf } from './registry';
import { ROUTINE } from './routines';
import { Plan } from './systems/planSystem';
import { Ties, kinship } from './ties';
import { Trasgo, trasgoAt, trasgosOf } from './trasgos';

/**
 * A ENCICLOPÉDIA — o que já se viu neste jardim.
 *
 * Ela não ensina nada antes da hora: o que ninguém viu é um ponto de interrogação
 * com uma pista. O que se viu tem o nome de quem fez primeiro, e quando. É a mesma
 * informação que estaria num manual, só que cada página foi você quem abriu.
 */
export type FindGroup = 'form' | 'rare' | 'species' | 'wild' | 'act';

export interface FindEntry {
  key: string;
  group: FindGroup;
  name: string;
  /** O que aparece depois de descoberto. */
  text: string;
  /** E antes. */
  hint: string;
  /** Para desenhar uma forma: o que muda no corpo do ancestral. */
  shape?: Partial<Look>;
}

export interface Find {
  tick: number;
  by: string;
  serial: number;
}

export interface Discoveries {
  found: Map<string, Find>;
  /** Quantas o jogador já leu. O que passa disto é novidade, e o livro avisa. */
  read: number;
  /** Quando este jardim começou a anotar; -1 = ainda não. */
  since: number;
}
export const DiscoveriesResource = defineResource<Discoveries>('Discoveries');
export const createDiscoveries = (): Discoveries => ({
  found: new Map(),
  read: 0,
  since: -1,
});

const forms = (
  part: 'ears' | 'tail' | 'crest' | 'pattern' | 'coat',
  labels: readonly string[],
  texts: readonly string[],
): FindEntry[] =>
  labels.slice(1).map((name, i) => ({
    key: `${part}:${i + 1}`,
    group: 'form' as const,
    name,
    text: texts[i] ?? '',
    hint: FORM_HINT[part],
    shape: { [part]: i + 1 },
  }));

const FORM_HINT = {
  ears: 'uma cabeça que ainda não nasceu',
  tail: 'uma cauda que ainda não nasceu',
  crest: 'algo no alto da cabeça',
  pattern: 'um desenho no pelo',
  coat: 'um pelo diferente',
} as const;

const act = (key: string, name: string, text: string, hint: string): FindEntry => ({
  key: `act:${key}`,
  group: 'act',
  name,
  text,
  hint,
});
const wild = (kind: number, name: string, text: string, hint: string): FindEntry => ({
  key: `wild:${kind}`,
  group: 'wild',
  name,
  text,
  hint,
});

const machine = (kind: number, name: string, text: string, hint: string): FindEntry => ({
  ...act('', name, text, hint),
  key: `machine:${kind}`,
});

/** Longe dos números dos bichinhos do mato. */
const TRASGO = 100;
const TAME = 101;

const heal = (id: RemedyId): FindEntry => {
  const { name, heals, grows } = remedyInfo(id);
  return {
    ...act(
      '',
      `se curar com ${name}`,
      `Mastigou, fez careta e melhorou. Serve para ${heals}.`,
      `uma erva que cresce ${grows}`,
    ),
    key: `heal:${id}`,
  };
};

export const CATALOG: readonly FindEntry[] = [
  ...forms('ears', EARS_LABEL, [
    'O primeiro degrau depois da antena.',
    'Ouvem longe, e murcham quando ela se encolhe.',
    'As maiores que existem. Soltam o calor.',
    'Caem por cima da bochecha.',
    'Só crescem depois de adulta: filhote tem dois botõezinhos.',
    'O degrau mais longe da antena que uma cabeça já deu.',
  ]),
  ...forms('tail', TAIL_LABEL, [
    'Balança quando ela está contente.',
    'Fica em pé quando ela repara em alguma coisa.',
    'Quase do tamanho dela.',
    'Parece que veio do mato, e veio.',
    'De quem mora perto da água.',
  ]),
  ...forms('crest', CREST_LABEL, [
    'Três fios que não abaixam.',
    'Uma moldura em volta do rosto.',
    'Duas folhinhas. Não se sabe quem plantou.',
    'Abre de manhã, dizem.',
  ]),
  ...forms('pattern', PATTERN_LABEL, [
    'Na beira do rosto e na barriga.',
    'Some no meio do capim.',
    'Em volta dos olhos.',
    'Seis, sempre seis.',
  ]),
  ...forms('coat', COAT_LABEL, [
    'Aguenta um pouco de frio.',
    'Vive bem na serra, e derrete no deserto.',
    'Brilha. Vive bem na areia, e treme na neve.',
  ]),
  ...Array.from({ length: RARE_COUNT - 1 }, (_, i): FindEntry => ({
    key: `rare:${i + 1}`,
    group: 'rare',
    name: RARE_NAME[i + 1]!,
    text: RARE_FIRST[i + 1]!,
    hint: 'uma em muitas; duas comuns com o mesmo segredo podem ter uma',
    shape: { rare: i + 1 },
  })),
  ...SPECIES.map((one): FindEntry => ({
    key: `species:${one.name}`,
    group: 'species',
    name: one.name,
    text: temper(one.bias),
    hint: 'um jeito de ser que ninguém aqui tem ainda',
  })),
  wild(0, 'borboleta', 'Pousa em flor, e às vezes em cabeça.', 'voa no campo'),
  wild(1, 'abelha', 'De flor em flor. Não ferroa ninguém.', 'faz barulho no campo'),
  wild(2, 'passarinho', 'Foge quando alguém corre.', 'canta de manhã'),
  wild(3, 'bichinho do mato', 'Ninguém sabe direito o que é.', 'marrom, e some no capim'),
  wild(4, 'peixe', 'Só aparece para quem fica quieto na margem.', 'embaixo d’água'),
  wild(5, 'libélula', 'Fica parada no ar.', 'em cima da água'),
  wild(6, 'sapo', 'Depois da chuva são muitos.', 'onde é úmido'),
  wild(7, 'vaga-lume', 'De noite, no mato.', 'só no escuro'),
  wild(8, 'lebre', 'Branca na neve.', 'na serra'),
  wild(9, 'pinguim', 'Anda em fila.', 'na serra, perto do gelo'),
  wild(10, 'lagarto', 'Toma sol na pedra.', 'na areia'),
  wild(11, 'tartaruga', 'Tem mais idade que o jardim.', 'no brejo'),
  wild(12, 'esquilo', 'Guarda noz e esquece onde.', 'na mata'),
  wild(
    TRASGO,
    'trasgo',
    'Orelha comprida, um dente só. Mora no brejo, leva o que não é dele, e aprende.',
    'alguém tem deixado pegadas no brejo',
  ),
  wild(TAME, 'trasgo manso', 'Não bate mais. Às vezes traz fruta.', 'paciência, e comida na mão'),
  act('word', 'dizer uma palavra', 'Saiu torto, e depois certo.', 'aquela máquina serve para isso'),
  act('tag', 'pega-pega', 'Uma corre, a outra pega, e a vez troca.', 'duas entediadas'),
  act(
    'hug',
    'consolar',
    'Largou o que fazia para abraçar quem estava mal.',
    'alguém triste, e uma amiga por perto',
  ),
  act(
    'spat',
    'dar um tapa de tédio',
    'Às vezes quem deu volta para pedir desculpa.',
    'tédio demais',
  ),
  act('kick', 'chutar a bola', 'Corre, arma, chuta.', 'dê uma bola'),
  act('header', 'cabecear', 'De olho fechado, quase sempre.', 'uma bola no alto'),
  act('cheer', 'comemorar', 'Os dois braços para cima.', 'uma boa jogada'),
  act(
    'examine',
    'examinar uma coisa nova',
    'Vira, cheira, cutuca.',
    'deixe algo que ela nunca viu',
  ),
  act(
    'knock',
    'derrubar fruta com graveto',
    'Ninguém ensinou a primeira.',
    'um graveto, uma árvore, e fome',
  ),
  act('plant', 'plantar', 'Enterra a semente e volta para olhar.', 'uma semente e curiosidade'),
  act('stash', 'guardar comida', 'Leva para casa antes de escurecer.', 'fim de tarde'),
  act('cuddle', 'abraçar uma coisa macia', 'Até passar.', 'uma coisa macia, num dia ruim'),
  act('present', 'dar um presente', 'Escolheu a coisa mais bonita que achou.', 'amizade'),
  act(
    'bringFood',
    'levar comida para alguém',
    'Com a boca cheia d’água, e não comeu.',
    'gentileza',
  ),
  act('steal', 'roubar', 'Da mão da outra.', 'fome e pouca gentileza'),
  act('makeUp', 'fazer as pazes', 'Demorou, mas foi.', 'depois de uma briga'),
  act('keep', 'guardar um tesouro', 'Num canto só dela.', 'uma coisa bonita no chão'),
  act('ask', 'te chamar', 'Veio até a sua mão, e pediu.', 'precise de você'),
  act('offer', 'te dar um presente', 'Para você.', 'faça por merecer'),
  act('pray', 'rezar', 'Para você, talvez.', 'mostre o que o céu faz'),
  act('thank', 'agradecer', 'Olhou para cima e sorriu.', 'atenda um pedido'),
  act('push', 'empurrar uma pedra', 'Para tirar alguém de lá de dentro.', 'uma amiga presa'),
  act('brave', 'enfrentar a fera', 'Não correu.', 'coragem, e muito medo'),
  act('huddle', 'se juntar de medo', 'Várias, e bem apertadas.', 'um susto grande'),
  act('weep', 'chorar', 'Alguém precisa ir até lá.', 'um dia muito ruim'),
  act('laugh', 'rir de cócegas', 'Até perder o ar.', 'a sua mão, com jeito'),
  machine(MACHINE.music, 'dançar', 'A música tocou, e o corpo foi.', 'uma vitrola'),
  machine(MACHINE.swing, 'balançar', 'Não queria descer.', 'um balanço, e tédio'),
  machine(MACHINE.fountain, 'beber no bebedouro', 'Aperta, e sai água.', 'sede longe do lago'),
  machine(MACHINE.fire, 'se esquentar', 'Sentou e ficou olhando.', 'frio, e uma fogueira'),
  machine(MACHINE.fruiter, 'pedir uma fruta', 'Aperta, e cai.', 'fome, e uma máquina'),
  machine(MACHINE.door, 'atravessar o portal', 'Entrou aqui, saiu lá.', 'dois portais'),
  ...REMEDIES.map(heal),
  act(
    'befriend',
    'ficar amiga',
    'As duas quiseram. É assim que se começa.',
    'brincadeira, conversa e tempo',
  ),
  act(
    'bestFriend',
    'ser inseparável',
    'Cada uma é a preferida da outra.',
    'uma amizade que não acaba',
  ),
  act(
    'rival',
    'ter uma rival',
    'Foi por fruta, por ciúme, ou por um canto.',
    'pouca coisa para muita gente',
  ),
  act('duel', 'encarar', 'A primeira que piscar perdeu.', 'duas rivais, cara a cara'),
  act('mimic', 'imitar', 'Tudo o que a outra faz, meio segundo depois.', 'alguém para admirar'),
  act('sample', 'dar um fio de pelo', 'Um puxãozinho, e já passou.', 'o laboratório (L)'),
  act('mix', 'nascer do laboratório', 'De dois fios de pelo, um ovo.', 'dois fios na geladeira'),
  act(
    'copy',
    'nascer de um fio só',
    'O mesmo corpo, outra pessoa. Vive menos.',
    'um fio, e mais nada',
  ),
  act('visit', 'vir de longe', 'Fala diferente, e olha tudo.', 'alguém de outro jardim (K)'),
  act('leave', 'ir conhecer o mundo', 'O lugar dela fica guardado.', 'uma viagem (K)'),
  act('return', 'voltar para casa', 'E todo mundo lembra.', 'alguém que tinha ido'),
  act('caged', 'ficar presa', 'E esperar que alguém abra.', 'um cerco de pedras'),
];

function temper(bias: Readonly<Record<string, number | undefined>>): string {
  const WORDS: Record<string, readonly [string, string]> = {
    kindness: ['gentis', 'egoístas'],
    sociability: ['sociáveis', 'de poucos amigos'],
    aggression: ['bravas', 'mansas'],
    activity: ['agitadas', 'sossegadas'],
    playfulness: ['brincalhonas', 'sérias'],
    curiosity: ['curiosas', 'desconfiadas'],
    bravery: ['corajosas', 'medrosas'],
    territoriality: ['ciumentas do seu canto', 'de qualquer lugar'],
  };
  const said = Object.entries(bias)
    .filter(([, value]) => value !== undefined)
    .map(([trait, value]) => WORDS[trait]?.[value! > 0 ? 0 : 1])
    .filter((one): one is string => !!one);
  return `Costumam ser ${said.length > 1 ? `${said.slice(0, -1).join(', ')} e ${said.at(-1)}` : (said[0] ?? 'como são')}.`;
}

const BY_KEY = new Map(CATALOG.map((entry) => [entry.key, entry]));

/** Alguém fez, ou nasceu sendo, uma coisa que este jardim nunca tinha visto. */
export function discover(world: World, key: string, id: number): boolean {
  if (!world.hasResource(DiscoveriesResource)) return false;
  const book = world.getResource(DiscoveriesResource);
  const { found } = book;
  if (found.has(key)) return false;
  const entry = BY_KEY.get(key);
  if (!entry) return false;
  // Um jardim que já tinha gente quando a enciclopédia chegou: o que se vê na
  // primeira olhada não é novidade, é o que já estava lá. Ninguém foi a primeira.
  if (world.tick > OLD_GARDEN && world.tick - book.since < FIRST_GLANCE) {
    found.set(key, { tick: world.tick, by: '', serial: -1 });
    return true;
  }
  const by = world.store(Identity).get(id)?.name ?? '';
  found.set(key, { tick: world.tick, by, serial: personOf(world, id)?.serial ?? -1 });
  // A rara já ganhou o cartaz dela quando saiu da casca, e a primeira palavra o seu.
  // Bicho e jeito de ser ficam para quem abrir o livro: cartaz demais vira papel de parede.
  if (entry.group !== 'form' && entry.group !== 'act') return true;
  if (key === 'act:word') return true;
  moment(world, {
    kind: 'discovery',
    title: entry.name,
    text: `${by} ${entry.group === 'act' ? 'foi' : 'é'} a primeira. ${entry.text}`,
    who: id,
  });
  return true;
}

const POSE_ACT: Readonly<Record<number, string>> = {
  [POSE.kick]: 'kick',
  [POSE.header]: 'header',
  [POSE.cheer]: 'cheer',
  [POSE.pray]: 'pray',
  [POSE.thank]: 'thank',
  [POSE.offer]: 'offer',
  [POSE.ask]: 'ask',
  [POSE.askFood]: 'ask',
  [POSE.askWater]: 'ask',
  [POSE.askHelp]: 'ask',
  [POSE.push]: 'push',
  [POSE.brave]: 'brave',
  [POSE.huddle]: 'huddle',
  [POSE.weep]: 'weep',
  [POSE.laugh]: 'laugh',
};
const ROUTINE_ACT: Readonly<Record<number, string>> = {
  [ROUTINE.bringFood]: 'bringFood',
  [ROUTINE.steal]: 'steal',
  [ROUTINE.makeUp]: 'makeUp',
  [ROUTINE.keepGift]: 'keep',
  [ROUTINE.examine]: 'examine',
  [ROUTINE.knock]: 'knock',
  [ROUTINE.plant]: 'plant',
  [ROUTINE.stash]: 'stash',
  [ROUTINE.cuddle]: 'cuddle',
  [ROUTINE.present]: 'present',
};

/** Daqui para a frente é um jardim que já existia; e quanto dura a primeira olhada. */
const OLD_GARDEN = 400;
const FIRST_GLANCE = 12;

/** A que distância se "encontra" um bicho. */
const MEETS = 20;

export const discoverySystem: System = {
  name: 'discovery',
  update(world) {
    if (!world.hasResource(DiscoveriesResource)) return;
    const book = world.getResource(DiscoveriesResource);
    if (book.since < 0) book.since = world.tick;
    world.store(Creature).forEach((_tag, id) => {
      if ((world.tick + id * 5) % 10 !== 0) return;
      const look = world.store(Appearance).get(id)?.look;
      if (look) {
        for (const part of ['ears', 'tail', 'crest', 'pattern', 'coat'] as const) {
          if (look[part] > 0) discover(world, `${part}:${look[part]}`, id);
        }
        if (look.rare) discover(world, `rare:${look.rare}`, id);
      }
      const bio = world.store(Bio).get(id);
      if (bio) discover(world, `species:${bio.species}`, id);
      if ((world.store(Words).get(id)?.known().length ?? 0) > 0) discover(world, 'act:word', id);
      const pose = POSE_ACT[world.store(Behavior).get(id)?.pose ?? 0];
      if (pose) discover(world, `act:${pose}`, id);
      const plan = world.hasComponent(Plan) ? world.store(Plan).get(id) : undefined;
      const routine = plan && ROUTINE_ACT[plan.routine];
      if (routine) discover(world, `act:${routine}`, id);
      const company = companyOf(world, id);
      if (company) discover(world, `act:${company.scene}`, id);
      if (inTheCage(world, id)) discover(world, 'act:caged', id);
      for (const { stage, who } of world.hasComponent(Ties)
        ? (world.store(Ties).get(id)?.list ?? [])
        : []) {
        if (stage > 0 && kinship(world, id, who)) continue;
        if (stage === 2) discover(world, 'act:bestFriend', id);
        if (stage > 0) discover(world, 'act:befriend', id);
        if (stage < 0) discover(world, 'act:rival', id);
      }
      const memory = world.store(Memory).get(id);
      if (memory) {
        for (const herb of REMEDIES) {
          if (memory.valenceOf(subjects.thing(200 + herb)) > 0.3)
            discover(world, `heal:${herb}`, id);
        }
      }
      if (trasgosOf(world) > 0) {
        const at = world.store(Transform).get(id);
        const near = at ? trasgoAt(world, at.x, at.y, 60) : -1;
        if (near >= 0) {
          discover(world, `wild:${world.store(Trasgo).get(near)!.friend ? TAME : TRASGO}`, id);
        }
      }
    });
    meet(world);
  },
};

/** Um bicho do mato por vez: são cem, e não têm pressa de ser descobertos. */
function meet(world: World): void {
  if (!world.hasResource(AmbientResource)) return;
  const beings = world.getResource(AmbientResource);
  const being = beings[world.tick % Math.max(1, beings.length)];
  if (!being) return;
  const key = `wild:${being.kind}`;
  if (world.getResource(DiscoveriesResource).found.has(key)) return;
  let who = -1;
  let nearest = MEETS;
  world.store(Creature).forEach((_tag, id) => {
    const spot = world.store(Transform).get(id);
    const away = spot ? Math.hypot(spot.x - being.x, spot.y - being.y) : Infinity;
    if (away >= nearest) return;
    nearest = away;
    who = id;
  });
  if (who >= 0) discover(world, key, who);
}

export interface FindCard extends FindEntry {
  /** Nulo: ninguém viu ainda, e só a pista aparece. */
  found: Find | null;
  /** O corpo novo; ou o rosto de quem fez primeiro. */
  look: Look | null;
}

export function readDiscoveries(world: World): FindCard[] {
  if (!world.hasResource(DiscoveriesResource)) return [];
  const { found } = world.getResource(DiscoveriesResource);
  const people = world.hasResource(RegistryResource)
    ? world.getResource(RegistryResource).people
    : null;
  return CATALOG.map((entry) => {
    const find = found.get(entry.key) ?? null;
    const look = entry.shape
      ? { ...ANCESTRAL_LOOK, ...entry.shape }
      : ((find && people?.get(find.serial)?.look) ?? null);
    return { ...entry, found: find, look };
  });
}

/** Quantas descobertas ainda não foram lidas. */
export function freshFinds(world: World): number {
  if (!world.hasResource(DiscoveriesResource)) return 0;
  const book = world.getResource(DiscoveriesResource);
  return book.found.size - book.read;
}

export function markFindsRead(world: World): void {
  if (!world.hasResource(DiscoveriesResource)) return;
  const book = world.getResource(DiscoveriesResource);
  book.read = book.found.size;
}
