import { POSE, subjects } from '@core';
import { Transform, defineComponent, type System, type World } from '@engine';
import { Behavior, Bond, Creature, Emotions, Memory, Mind, Needs, Nest } from '@creatures';
import {
  DayNightResource,
  Item,
  SceneryResource,
  VARIANT,
  loose,
  maxItems,
  modThing,
} from '@world';
import { CRAFT, Crafts, isNovel, knows } from '../crafts';
import { plantingSpot } from '../sceneryActions';
import {
  ROUTINE,
  ROUTINE_STEPS,
  appetiteFor,
  carriedBy,
  dropCarried,
  type Beat,
} from '../routines';
import { ORDER, orderOf } from '../orders';
import { PLEA, pleaOf } from '../pleas';
import { inTheCage } from '../captivity';

/**
 * Executa as rotinas — a camada que transforma ações soltas em história.
 *
 * Roda ANTES da decisão. Se há um plano em curso, ele impõe intenção e alvo e
 * segura o compromisso alto, então o cérebro de utilidade não interfere. Se não
 * há, procura uma oportunidade: alguém carregando comida, uma fruta no chão com
 * uma amiga por perto, uma raiva pendente de resolver.
 *
 * Qualquer urgência de verdade cancela: fome, sede, medo, dor. Uma criatura
 * faminta não atravessa o jardim para presentear ninguém.
 */

export interface Plan {
  routine: number;
  /** Passo atual dentro da rotina. */
  step: number;
  /** Segundos dentro deste passo. */
  elapsed: number;
  /** A outra criatura envolvida, ou -1. */
  other: number;
  /** O objeto envolvido, ou -1. */
  item: number;
  /** Quantas vezes ela já deu com a cara num obstáculo nesta cena. */
  snags?: number;
  /** Segundos de sossego até a próxima historinha. Opcional: jardim antigo não tem. */
  rest?: number;
  /** O lugar da cena, quando ela tem um: a árvore, a cova. */
  x?: number;
  y?: number;
}
export const Plan = defineComponent<Plan>('Plan');

const IDLE: Plan = { routine: ROUTINE.none, step: 0, elapsed: 0, other: -1, item: -1 };

/**
 * O QUE PODE VIRAR TESOURO.
 *
 * Era só `gift` — e presente só existe se o jogador largar um. Numa partida em
 * que ninguém mexeu no jardim, a rotina do tesouro nunca disparava, e com ela
 * ficava de fora a única coisa do jogo que produz GOSTO: a opinião sobre um
 * objeto pelo objeto, que não tem verdade nenhuma por trás. Medido num jardim
 * de cinquenta bichos rodando setenta minutos: ZERO criaturas tinham opinião
 * sobre qualquer coisa do mundo.
 *
 * O mundo já espalha bugigangas sozinho desde sempre — graveto, semente, pena,
 * pedrinha, concha — e elas estavam ali no chão, invisíveis para todo mundo. O
 * comentário logo abaixo já prometia "duas criaturas do mesmo jardim
 * colecionando coisas diferentes"; faltava deixá-las ver o que colecionar.
 */
/**
 * O quanto uma bugiganga do chão atrai, comparada a um presente do jogador.
 *
 * Metade, e a janela é estreita — medida dos dois lados. Em 0,7 e em 1,
 * NINGUÉM brota em vinte minutos de jardim: brotar exige quarenta e cinco
 * segundos seguidos de vida boa, e a criatura não para de catar. Em 0,18 o
 * gosto não chega a existir — zero opiniões sobre coisas em três jardins de
 * setenta minutos. Em 0,5 a espécie vive e o gosto aparece em dois dos três.
 */
const TRINKET_WORTH = 0.5;

const TREASURE: ReadonlySet<string> = new Set([
  'gift',
  'stick',
  'seed',
  'feather',
  'stone',
  'shell',
]);

/** Acima disto a criatura tem problema próprio e larga qualquer história. */
const PANIC_HUNGER = 0.75;
const PANIC_THIRST = 0.75;
const PANIC_FEAR = 0.5;
const PANIC_PAIN = 0.25;

/**
 * UMA HISTORINHA NÃO ATROPELA A VIDA DELA.
 *
 * A cada dois segundos e meio este sistema procurava uma cena para começar e, se
 * achasse, começava — estivesse a criatura dormindo, estudando ou no meio de uma
 * brincadeira. Depois a cena morria (a fruta sumiu, a amiga saiu andando) e ela
 * voltava ao que fazia. Visto de fora: um bicho que muda de ideia sem parar.
 *
 * Agora a cena só começa na FOLGA: de quem está à toa, ou ao lado de alguém, há
 * pelo menos uns segundos. E uma cena, dando certo ou não, pede um intervalo —
 * história boa é a que tem silêncio dos dois lados.
 */
const AT_LEISURE: ReadonlySet<string> = new Set([
  'wander',
  'watch',
  'sunbathe',
  'socialize',
  'follow',
  'approachPlayer',
  'share',
]);
/**
 * O QUE SE LARGA POR UM BOM MOTIVO — e só por um: um presente SEU no chão, ou uma
 * fruta na boca de outra quando a barriga reclama. Presente é raro e tem dono;
 * deixá-lo no mato porque ela estava estudando seria a pior das impressões.
 */
const DROPPABLE: ReadonlySet<string> = new Set(['study', 'play', 'search', 'shelter']);
const TEMPTED_HUNGER = 0.45;
/** O quanto ela está disponível: nada, só para o que chama alto, ou à toa. */
const BUSY = 0;
const TEMPTED = 1;
const FREE = 2;
/** Quanto tempo na mesma coisa antes de ela topar largar por uma história. */
const SETTLED = 3;
/** Sossego depois de uma cena que terminou, e de uma que não vingou. */
const REST_AFTER = 24;
const REST_AFTER_FAIL = 12;
/** Obstáculos na mesma cena até ela concluir que por ali não dá. */
const TOO_MANY_SNAGS = 6;
/** Colecionar é capricho, não profissão: um tesouro por vez, e bem de vez em quando. */
const REST_AFTER_TREASURE = 140;
/** Plantar e presentear também são de vez em quando: feito todo dia, vira tarefa. */
const REST: Readonly<Record<number, number>> = {
  [ROUTINE.keepGift]: REST_AFTER_TREASURE,
  [ROUTINE.plant]: 160,
  [ROUTINE.present]: 120,
  [ROUTINE.stash]: 50,
  [ROUTINE.cuddle]: 60,
  [ROUTINE.examine]: 35,
};
/**
 * O que está a esta distância do ninho JÁ ESTÁ GUARDADO.
 *
 * Sem isto a coleção se comia: ela levava a pena para o ninho, largava, olhava
 * em volta, via uma pena no chão — a dela — e guardava de novo. Medido num
 * jardim pequeno: oitenta e oito vezes em doze minutos.
 */
const ALREADY_HOME = 44;

/** Intervalo entre tentativas de começar uma rotina. */
const LOOK_FOR_STORY = 2.5;
/** Nota mínima para valer a pena começar. */
const WORTH_IT = 0.55;
/** E com fome se olha em volta mais vezes: uma fruta na boca alheia não espera. */
const LOOK_HUNGRY = 1.2;
/** Alcance para reparar em oportunidades. */
const NOTICE = 150;
/**
 * O presente que saiu da SUA mão se vê de mais longe que uma pena no mato.
 *
 * Você o largou para alguém. Um bicho que passa por ele sem notar, a cento e
 * sessenta passos, é a diferença entre dar e jogar fora.
 */
const NOTICE_GIFT = 260;

const beat: Beat = {
  world: null as unknown as World,
  self: -1,
  other: -1,
  item: -1,
  elapsed: 0,
  x: 0,
  y: 0,
};

export const planSystem: System = {
  name: 'plan',
  update(world, dt) {
    const plans = world.store(Plan);
    const minds = world.store(Mind);
    const needsStore = world.store(Needs);
    const emotionsStore = world.store(Emotions);
    const transforms = world.store(Transform);

    world.store(Creature).forEach((_tag, self) => {
      let plan = plans.get(self);
      if (!plan) {
        plan = { ...IDLE };
        plans.set(self, plan);
      }
      const mind = minds.get(self);
      const needs = needsStore.get(self);
      const emotions = emotionsStore.get(self);
      if (!mind || !needs || !emotions) return;

      // Com uma ordem sua para cumprir, a história dela espera — e a que estava
      // no meio termina ali. Sem isto as duas puxavam o mesmo corpo.
      // Presa, ou puxando a pedra de alguém: também não é hora.
      if (
        orderOf(world, self) !== ORDER.none ||
        pleaOf(world, self) !== PLEA.none ||
        inTheCage(world, self)
      ) {
        if (plan.routine !== ROUTINE.none) abandon(world, self, plan);
        return;
      }

      const panicking =
        needs.hunger > PANIC_HUNGER ||
        needs.thirst > PANIC_THIRST ||
        emotions.fear > PANIC_FEAR ||
        emotions.pain > PANIC_PAIN;

      if (plan.routine !== ROUTINE.none) {
        if (panicking) {
          abandon(world, self, plan);
          return;
        }
        advance(world, self, plan, mind, dt);
        return;
      }

      // Sem plano: de tempos em tempos, procura uma história para começar.
      plan.elapsed += dt;
      plan.rest = Math.max(0, (plan.rest ?? 0) - dt);
      const patience = needs.hunger > TEMPTED_HUNGER ? LOOK_HUNGRY : LOOK_FOR_STORY;
      if (plan.elapsed < patience || panicking) return;
      plan.elapsed = 0;
      if (!transforms.get(self)) return;
      const openness = availability(mind, plan);
      if (openness > BUSY) begin(world, self, plan, openness);
    });
  },
};

/** Dá para começar uma história agora? */
function availability(mind: Mind, plan: Plan): number {
  // Com fome e atrás de comida, ver uma fruta na boca da outra não interrompe
  // nada: é a mesma tarefa com outro endereço.
  if (mind.intent === 'seekFood' || DROPPABLE.has(mind.intent)) return TEMPTED;
  if (!AT_LEISURE.has(mind.intent)) return BUSY;
  const settled = mind.intent === 'wander' || (mind.since ?? 0) >= SETTLED;
  return settled && (plan.rest ?? 0) <= 0 ? FREE : TEMPTED;
}

/** Larga tudo: a rotina não sobrevive a uma urgência. */
function abandon(world: World, self: number, plan: Plan): void {
  dropCarried(world, self);
  plan.rest = plan.routine === ROUTINE.keepGift ? REST_AFTER_TREASURE : REST_AFTER_FAIL;
  const pose = ROUTINE_STEPS[plan.routine]?.[plan.step]?.pose;
  if (pose !== undefined && world.store(Behavior).get(self)?.pose === pose) {
    hold(world, self, POSE.none);
  }
  plan.snags = 0;
  plan.routine = ROUTINE.none;
  plan.step = 0;
  plan.elapsed = 0;
  plan.other = -1;
  plan.item = -1;
}

/** O corpo na pose do passo, enquanto ele durar. */
function hold(world: World, self: number, pose: number): void {
  const behavior = world.store(Behavior).get(self);
  if (!behavior) return;
  if (behavior.pose !== pose) behavior.elapsed = 0;
  behavior.pose = pose;
  behavior.duration = behavior.elapsed + 0.5;
}

/** Toca o passo atual e avança quando ele termina. */
function advance(world: World, self: number, plan: Plan, mind: Mind, dt: number): void {
  const steps = ROUTINE_STEPS[plan.routine];
  const step = steps?.[plan.step];
  if (!steps || !step) {
    abandon(world, self, plan);
    return;
  }

  // A outra criatura pode ter morrido, e o objeto, sumido.
  if (plan.other >= 0 && !world.store(Creature).has(plan.other)) {
    abandon(world, self, plan);
    return;
  }
  if (plan.item >= 0 && !world.store(Item).has(plan.item)) {
    abandon(world, self, plan);
    return;
  }

  plan.elapsed += dt;

  // DANDO A VOLTA, ELA DÁ A VOLTA.
  //
  // A desistência durava um quadro: o corpo batia na pedra, a decisão mandava
  // contornar, e no tique seguinte a cena o puxava de volta para a mesma pedra.
  // Medido: dezoito segundos vibrando no lugar, até o passo vencer. Agora a cena
  // espera o desvio — e depois de meia dúzia de pedras, entende que por ali não dá.
  if ((mind.detour ?? 0) > 0) {
    if (plan.snags === undefined || plan.snags < 0) plan.snags = 0;
    if (mind.intent === 'wander' && (mind.since ?? 0) === 0) plan.snags += 1;
    if (plan.snags >= TOO_MANY_SNAGS || plan.elapsed > step.limit) abandon(world, self, plan);
    return;
  }

  beat.world = world;
  beat.self = self;
  beat.other = plan.other;
  beat.item = plan.item;
  beat.elapsed = plan.elapsed;
  beat.x = plan.x ?? 0;
  beat.y = plan.y ?? 0;

  // Conduz a mente. O compromisso alto é o que impede o cérebro de reescrever
  // o plano no meio da cena.
  mind.intent = step.intent;
  mind.commitment = 2;
  const aim = step.aim(beat);
  if (aim) {
    mind.targetX = aim.x;
    mind.targetY = aim.y;
    mind.targetEntity = aim.entity;
  } else {
    mind.targetEntity = -1;
  }

  if (step.pose !== undefined) hold(world, self, step.pose);

  if (step.done(beat)) {
    if (step.pose !== undefined) hold(world, self, POSE.none);
    step.finish?.(beat);
    plan.step += 1;
    plan.elapsed = 0;
    if (plan.step >= steps.length) {
      const finished = plan.routine;
      const other = plan.other;
      const item = plan.item;
      plan.rest = REST[finished] ?? REST_AFTER;
      plan.snags = 0;
      plan.routine = ROUTINE.none;
      plan.step = 0;
      plan.other = -1;
      plan.item = -1;
      react(world, self, other, finished, item);
    }
    return;
  }

  // Passo estourou o tempo: a cena não vingou.
  if (plan.elapsed > step.limit) abandon(world, self, plan);
}

/**
 * A consequência da cena na OUTRA criatura.
 *
 * É aqui que a história continua sozinha: quem foi roubada não fica com a
 * indignação parada na ficha — ela vai reclamar. É o encadeamento entre duas
 * criaturas, não dentro de uma só.
 */
function react(world: World, self: number, other: number, finished: number, item: number): void {
  if (other < 0 || !world.store(Creature).has(other)) return;
  const theirPlan = world.store(Plan).get(other);
  if (!theirPlan || theirPlan.routine !== ROUTINE.none) return;

  if (finished === ROUTINE.present && world.store(Item).get(item)?.carriedBy === -1) {
    // Ganhou, guarda. Sem isto a primeira coisa que ela fazia com a concha era
    // devolvê-la: tinha uma coisa bonita no chão e uma amiga do lado.
    theirPlan.routine = ROUTINE.keepGift;
    theirPlan.step = 0;
    theirPlan.elapsed = 0;
    // De quem foi: é isso que ela vai lembrar ao guardar.
    theirPlan.other = self;
    theirPlan.item = item;
    return;
  }

  if (finished === ROUTINE.steal) {
    // Levou um roubo: vai tirar satisfação, se tiver estômago para isso.
    if (appetiteFor(ROUTINE.protest, world, other, self) > WORTH_IT) {
      theirPlan.routine = ROUTINE.protest;
      theirPlan.step = 0;
      theirPlan.elapsed = 0;
      theirPlan.other = self;
      theirPlan.item = -1;
    }
  }
}

/**
 * Procura uma oportunidade de história por perto.
 *
 * Sem folga (`TEMPTED`), só servem as duas coisas que chamam alto.
 */
function begin(world: World, self: number, plan: Plan, openness: number): void {
  const free = openness === FREE;
  const hungry = (world.store(Needs).get(self)?.hunger ?? 0) > TEMPTED_HUNGER;
  const transforms = world.store(Transform);
  const here = transforms.get(self)!;
  const memory = world.store(Memory).get(self);
  const items = world.store(Item);

  let best = { routine: ROUTINE.none as number, score: WORTH_IT, other: -1, item: -1 };

  world.store(Creature).forEach((_tag, other) => {
    if (other === self) return;
    const there = transforms.get(other);
    if (!there) return;
    const distance = Math.hypot(there.x - here.x, there.y - here.y);
    if (distance > NOTICE) return;
    // Fatores MODULAM, não anulam. Multiplicar proximidade crua por fome crua
    // derruba a nota para quase zero e nenhuma história começa — foi o mesmo
    // erro que já tinha impedido o acasalamento de acontecer.
    const closeness = 0.45 + (1 - distance / NOTICE) * 0.55;

    // ---- Roubar: aquela ali está carregando alguma coisa ------------------
    const loot = carriedBy(world, other);
    if (loot >= 0 && (free || hungry)) {
      const score = appetiteFor(ROUTINE.steal, world, self, other) * closeness;
      if (score > best.score) best = { routine: ROUTINE.steal, score, other, item: loot };
    }
    if (!free) return;

    // ---- Levar comida: tem fruta no chão e alguém de quem eu gosto --------
    const theirNeeds = world.store(Needs).get(other);
    if (theirNeeds && theirNeeds.hunger > 0.35) {
      let fruit = -1;
      let bestDistance = NOTICE;
      items.forEach((item, entity) => {
        if (item.kind !== 'fruit' || item.held || item.hidden || item.carriedBy >= 0) return;
        const spot = transforms.get(entity);
        if (!spot) return;
        const away = Math.hypot(spot.x - here.x, spot.y - here.y);
        if (away < bestDistance) {
          bestDistance = away;
          fruit = entity;
        }
      });
      if (fruit >= 0) {
        const score =
          appetiteFor(ROUTINE.bringFood, world, self, other) *
          closeness *
          (0.5 + theirNeeds.hunger * 0.5);
        if (score > best.score) best = { routine: ROUTINE.bringFood, score, other, item: fruit };
      }
    }

    // ---- Fazer as pazes: briguei com essa e não estou mais com raiva ------
    const grudge = memory?.valenceOf(subjects.creature(other)) ?? 0;
    if (grudge < -0.25) {
      const score =
        appetiteFor(ROUTINE.makeUp, world, self, other) * closeness * (0.5 - grudge * 0.5);
      if (score > best.score) best = { routine: ROUTINE.makeUp, score, other, item: -1 };
    }
  });

  // ---- Guardar um tesouro: tem uma coisa bonita largada no chão ----------
  //
  // Não depende de outra criatura, então fica fora do laço de vizinhos. E a
  // nota carrega o GOSTO: uma criatura que já guardou uma flor atravessa o
  // jardim pela próxima; uma que nunca viu decide por curiosidade. É o que faz
  // duas criaturas do mesmo jardim colecionarem coisas diferentes.
  {
    const nest = world.store(Nest).get(self);
    const wish = appetiteFor(ROUTINE.keepGift, world, self, -1);
    if (wish > 0) {
      let treasure = -1;
      let bestScore = 0;
      items.forEach((item, entity) => {
        if (!TREASURE.has(item.kind) || item.held || item.carriedBy >= 0) return;
        if (!free && item.kind !== 'gift') return;
        const spot = transforms.get(entity);
        if (!spot) return;
        const distance = Math.hypot(spot.x - here.x, spot.y - here.y);
        const notice = item.kind === 'gift' ? NOTICE_GIFT : NOTICE;
        if (distance > notice) return;
        if (nest && Math.hypot(spot.x - nest.x, spot.y - nest.y) < ALREADY_HOME) return;
        const taste = memory?.valenceOf(subjects.thing(item.variant)) ?? 0;
        // UMA PENA NO CHÃO NÃO É UM PRESENTE, e a diferença tinha de estar
        // aqui. Abrindo a rotina para as bugigangas do mundo sem pesar nada, o
        // tesouro passou a dominar a vida das criaturas — o jardim está cheio
        // de gravetos, e elas passaram a catar em vez de viver. Medido: com o
        // peso igual, NINGUÉM brotou em vinte minutos de jardim, porque brotar
        // exige quarenta e cinco segundos seguidos de vida boa e elas nunca
        // paravam de colecionar.
        //
        // O presente que veio da sua mão continua valendo o que valia: é raro,
        // foi escolhido, e é o gesto de alguém. A bugiganga do chão é um
        // capricho de vez em quando — o bastante para deixar um gosto, e não
        // para virar profissão.
        const worth = item.kind === 'gift' ? 1 : TRINKET_WORTH;
        const score = wish * worth * (0.45 + (1 - distance / notice) * 0.55) * (1 + taste);
        if (score > bestScore) {
          bestScore = score;
          treasure = entity;
        }
      });
      if (treasure >= 0 && bestScore > best.score) {
        best = { routine: ROUTINE.keepGift, score: bestScore, other: -1, item: treasure };
      }
    }
  }

  const craft = craftScene(world, self, here, free, best.score);
  if (craft) best = craft;

  if (best.routine === ROUTINE.none) return;
  plan.x = craft?.x ?? 0;
  plan.y = craft?.y ?? 0;
  plan.routine = best.routine;
  plan.step = 0;
  plan.elapsed = 0;
  plan.other = best.other;
  plan.item = best.item;
}

interface Scene {
  routine: number;
  score: number;
  other: number;
  item: number;
  x: number;
  y: number;
}

/** O dia começa a acabar aqui, e a noite fecha ali: a janela de quem se previne. */
const DUSK_FROM = 0.56;
const DUSK_TO = 0.8;
/** Comida que basta para uma noite, em casa. */
const PANTRY = 2;
const SOFT: ReadonlySet<number> = new Set([VARIANT.bear, VARIANT.pillow]);
/** O que se dá para uma amiga. */
const LOVELY: ReadonlySet<string> = new Set(['gift', 'feather', 'shell', 'stone']);

/**
 * AS CENAS COM COISAS: examinar, e tudo o que examinar ensinou.
 *
 * Uma passada só pelos objetos, guardando o mais perto de cada tipo — são cinquenta
 * bichos olhando sessenta coisas, e cinco varreduras seriam quatro a mais.
 */
function craftScene(
  world: World,
  self: number,
  here: { x: number; y: number },
  free: boolean,
  beat: number,
): Scene | null {
  if (!world.hasComponent(Crafts)) return null;
  const needs = world.store(Needs).get(self)!;
  const emotions = world.store(Emotions).get(self)!;
  const memory = world.store(Memory).get(self);
  const nest = world.store(Nest).get(self);
  const transforms = world.store(Transform);
  const hungry = needs.hunger > 0.38;
  if (!free && !hungry) return null;

  const spots = { stick: NONE, seed: NONE, soft: NONE, lovely: NONE, fruit: NONE, novel: NONE };
  let pantry = 0;
  world.store(Item).forEach((item, id) => {
    if (item.held || item.hidden || item.carriedBy >= 0) return;
    const spot = transforms.get(id);
    if (!spot) return;
    const away = Math.hypot(spot.x - here.x, spot.y - here.y);
    const home = nest ? Math.hypot(spot.x - nest.x, spot.y - nest.y) < ALREADY_HOME : false;
    const closer = (kind: keyof typeof spots, reach: number): void => {
      if (away < reach && away < spots[kind].away) spots[kind] = { id, away, x: spot.x, y: spot.y };
    };
    if (item.kind === 'fruit') {
      if (home) pantry += 1;
      else if (!item.toxic) closer('fruit', NOTICE * 1.2);
      return;
    }
    if (item.kind === 'stick') closer('stick', NOTICE * 1.4);
    if (item.kind === 'seed') closer('seed', NOTICE);
    if (SOFT.has(item.variant) || modThing(world, item.variant)?.soft) closer('soft', NOTICE_GIFT);
    if (LOVELY.has(item.kind) && !home) closer('lovely', NOTICE);
    if (TREASURE.has(item.kind) && item.kind !== 'gift' && isNovel(world, self, item.variant)) {
      closer('novel', NOTICE);
    }
  });

  let best: Scene | null = null;
  const offer = (routine: number, score: number, found: Found, at = found, other = -1): void => {
    if (score > (best?.score ?? beat)) {
      best = { routine, score, other, item: found.id, x: at.x, y: at.y };
    }
  };
  const want = (routine: number, other = -1): number => appetiteFor(routine, world, self, other);
  const closeness = (found: Found, reach: number): number => 0.5 + (1 - found.away / reach) * 0.5;

  // Com fome, sem fruta no chão, com um graveto e uma árvore: é agora.
  if (hungry && spots.stick.id >= 0 && spots.fruit.id < 0 && knows(world, self, CRAFT.knock)) {
    const tree = bearing(world, spots.stick.x, spots.stick.y);
    if (tree && loose(world) < maxItems(world.config)) {
      offer(ROUTINE.knock, want(ROUTINE.knock), spots.stick, { ...tree, id: -1, away: 0 });
    }
  }
  if (!free) return best;

  if (spots.soft.id >= 0 && knows(world, self, CRAFT.cuddle)) {
    const weight = Math.max(emotions.loneliness, emotions.stress, emotions.fear);
    if (weight > 0.4) offer(ROUTINE.cuddle, want(ROUTINE.cuddle), spots.soft);
  }
  if (nest && spots.fruit.id >= 0 && pantry < PANTRY && knows(world, self, CRAFT.stash)) {
    const time = world.hasResource(DayNightResource) ? world.getResource(DayNightResource).time : 0;
    const far = Math.hypot(nest.x - here.x, nest.y - here.y);
    if (time > DUSK_FROM && time < DUSK_TO && far < 420) {
      const home = { id: -1, away: 0, x: nest.x, y: nest.y };
      offer(ROUTINE.stash, want(ROUTINE.stash), spots.fruit, home);
    }
  }
  if (spots.novel.id >= 0) {
    offer(ROUTINE.examine, want(ROUTINE.examine) * closeness(spots.novel, NOTICE), spots.novel);
  }
  if (spots.lovely.id >= 0) {
    const friend = world.store(Bond).get(self);
    const there = friend && friend.friend >= 0 ? transforms.get(friend.friend) : undefined;
    if (friend && there && friend.friendship > 0.35) {
      const away = Math.hypot(there.x - here.x, there.y - here.y);
      const asleep = world.store(Mind).get(friend.friend)?.intent === 'sleep';
      if (away < NOTICE * 1.8 && !asleep) {
        const liking = memory?.valenceOf(subjects.creature(friend.friend)) ?? 0;
        const score = want(ROUTINE.present, friend.friend) * (0.6 + liking * 0.3);
        offer(ROUTINE.present, score, spots.lovely, spots.lovely, friend.friend);
      }
    }
  }
  if (spots.seed.id >= 0 && knows(world, self, CRAFT.plant)) {
    const score = want(ROUTINE.plant) * closeness(spots.seed, NOTICE);
    // Procurar um lugar custa; só procura quem ia mesmo plantar.
    if (score > ((best as Scene | null)?.score ?? beat)) {
      const hole = plantingSpot(world, spots.seed.x, spots.seed.y);
      if (hole) offer(ROUTINE.plant, score, spots.seed, { ...hole, id: -1, away: 0 });
    }
  }
  return best;
}

interface Found {
  id: number;
  away: number;
  x: number;
  y: number;
}
const NONE: Found = { id: -1, away: Infinity, x: 0, y: 0 };

/** Uma árvore crescida perto dali, que ainda possa dar fruta. */
function bearing(world: World, x: number, y: number): { x: number; y: number } | null {
  if (!world.hasResource(SceneryResource)) return null;
  let best: { x: number; y: number } | null = null;
  let nearest = 240;
  for (const piece of world.getResource(SceneryResource)) {
    if (piece.kind !== 'tree' || piece.growth < 1) continue;
    const away = Math.hypot(piece.x - x, piece.y - y);
    if (away < nearest) {
      nearest = away;
      best = { x: piece.x, y: piece.y };
    }
  }
  return best;
}
