import {
  BIOME,
  CHEM,
  CHEMS,
  CHEM_COUNT,
  GERM,
  GERMS,
  GERM_COUNT,
  REMEDY,
  clamp01,
  chemOf,
  createRng,
  remedyInfo,
  type RemedyId,
} from '@core';
import { Transform, type System, type World } from '@engine';
import { Bio, Creature, CreatureGenome, Emotions, Identity, Memory, Mind, Needs } from '@creatures';
import { GENE } from '@genetics';
import { BiomeResource, DayNightResource, WeatherResource, biomeAt, makeNoise } from '@world';
import { isBaby, isElder } from './age';
import { chronicle } from './chronicle';
import { TOO_HARSH, chillOf } from './climate';
import { companyOf } from './company';
import { moment } from './moments';
import { Blood, ILL, TOXINS, bloodOf, createBlood, dose, illnessOf, peek } from './bloodCard';

/**
 * O SANGUE.
 *
 * Até aqui, sentir era um número que subia porque alguém mandou. Agora há um meio do
 * caminho: o susto solta adrenalina, e é a ADRENALINA que faz correr; o cogumelo deixa um
 * veneno, e é o VENENO que vai cobrando, até o corpo dar conta dele. Parece a mesma coisa,
 * e a diferença é tudo o que se pode fazer no meio: um remédio, um estômago forte
 * herdado da avó, uma defesa que lembra da gripe do ano passado.
 *
 * Três regras:
 * - o que está no sangue some sozinho, pela metade a cada tanto tempo;
 * - doença é bicho que cresce, e a defesa é outro bicho que cresce atrás dele;
 * - quem já teve lembra. É por isso que uma gripe passa pelo jardim e acaba.
 */

// --- O CORPO TRABALHANDO -----------------------------------------------------------

/** O sangue anda a cada quatro passos, e nunca o jardim inteiro no mesmo. */
const EVERY = 4;
/** Quão depressa cada doença cresce, sozinha, por segundo. */
const GROWS = [0.065, 0.069, 0.061];
/**
 * A defesa aprende no ritmo do que enfrenta. Medido: a comum pega, fica mal um minuto e
 * meio e sara; a fraca e aflita leva quatro, e pode não sair dela. Com a folha certa, uns
 * quarenta segundos, seja quem for.
 */
const SHIELD_RISES = 0.016;
const SHIELD_KILLS = 0.12;
const REMEDY_KILLS = 0.13;
/** Uma gripe lembrada: metade depois de uma vida e meia. */
const SHIELD_FADES = 1 / 2600;
/** Do tamanho de um espirro. */
const SEED = 0.09;
/** Segundos de espera por um par, renovados enquanto ela não está bem. */
const UNWELL_WAITS = 1;
/** Com menos gente que isto, ninguém pega nada: seria só azar. */
const ENOUGH_PEOPLE = 4;
const SNEEZE_REACH = 46;

export const bloodSystem: System = {
  name: 'blood',
  update(world, step) {
    if (!world.hasComponent(Blood)) return;
    const dt = step * EVERY;
    world.store(Creature).forEach((_tag, id) => {
      if ((world.tick + id) % EVERY !== 0) return;
      const needs = world.store(Needs).get(id);
      const emotions = world.store(Emotions).get(id);
      const mind = world.store(Mind).get(id);
      const bio = world.store(Bio).get(id);
      const genes = world.store(CreatureGenome).get(id);
      if (!needs || !emotions || !mind || !bio || !genes) return;
      const blood = bloodOf(world, id);
      const body: Body = {
        ...{ world, id, blood, needs, emotions, mind, bio, dt },
        immunity: genes[GENE.immunity] ?? 0.5,
        stomach: genes[GENE.stomach] ?? 0.5,
      };
      fade(body);
      hormones(body);
      toxins(body);
      germs(body);
      catchSomething(body);
      remedies(body);
      tellAbout(body);
    });
  },
};

interface Body {
  world: World;
  id: number;
  blood: Blood;
  needs: Needs;
  emotions: Emotions;
  mind: Mind;
  bio: Bio;
  dt: number;
  immunity: number;
  stomach: number;
}

function fade({ blood, dt, stomach }: Body): void {
  const { level } = blood;
  for (let i = 0; i < CHEM_COUNT; i++) {
    if (level[i]! <= 0) continue;
    const { half, group } = CHEMS[i]!;
    // Estômago de avestruz se livra do veneno na metade do tempo.
    const long = group === 'toxin' ? half * (1.5 - stomach) : half;
    level[i] = level[i]! < 0.004 ? 0 : level[i]! * 2 ** (-dt / long);
  }
}

/** Sobe até onde o corpo pede, e não além: hormônio não se acumula por teimosia. */
function rise(blood: Blood, chem: number, to: number, rate: number, dt: number): void {
  const now = blood.level[chem]!;
  if (now < to) blood.level[chem] = Math.min(to, now + rate * dt);
}

function hormones({ world, id, blood, needs, emotions, mind, bio, dt }: Body): void {
  const { level } = blood;
  rise(blood, CHEM.adrenaline, emotions.fear > 0.4 ? emotions.fear : 0, 0.9, dt);
  rise(blood, CHEM.cortisol, emotions.stress, 0.02, dt);
  const held = mind.affection > 0 || companyOf(world, id)?.scene === 'hug';
  rise(blood, CHEM.oxytocin, held ? 0.9 : 0, 0.12, dt);
  const fun = mind.intent === 'play' || held || emotions.happiness > 0.82;
  rise(blood, CHEM.dopamine, fun ? emotions.happiness : 0, 0.05, dt);
  const night = world.hasResource(DayNightResource)
    ? world.getResource(DayNightResource).darkness
    : 0;
  rise(blood, CHEM.melatonin, night * 0.85, 0.02, dt);
  const ready = !isBaby(bio) && !isElder(bio) && bio.matingCooldown <= UNWELL_WAITS;
  const well = needs.health > 0.45 && level[CHEM.cortisol]! < 0.65 && Math.max(...blood.germ) < ILL;
  if (ready && well) rise(blood, CHEM.spring, 0.9, 0.012, dt);
  else {
    level[CHEM.spring] = Math.max(0, level[CHEM.spring]! - 0.05 * dt);
    // Doente ou aflita, o corpo não pensa em par.
    if (ready) bio.matingCooldown = UNWELL_WAITS;
  }

  // E o que eles fazem. Pouco de cada: o sangue inclina, quem decide é ela.
  const rush = level[CHEM.adrenaline]!;
  if (rush > 0.05) {
    emotions.pain = Math.max(0, emotions.pain - rush * 0.02 * dt);
    needs.energy = clamp01(needs.energy - rush * 0.004 * dt);
  }
  const love = level[CHEM.oxytocin]!;
  if (love > 0.05) {
    emotions.fear = Math.max(0, emotions.fear - love * 0.015 * dt);
    emotions.loneliness = Math.max(0, emotions.loneliness - love * 0.012 * dt);
    level[CHEM.cortisol] = Math.max(0, level[CHEM.cortisol]! - love * 0.01 * dt);
  }
  if (mind.intent !== 'sleep') {
    emotions.sleepiness = clamp01(emotions.sleepiness + level[CHEM.melatonin]! * 0.0018 * dt);
  }
}

function toxins({ blood, needs, emotions, dt }: Body): void {
  const { level } = blood;
  const poison = level[CHEM.toadstool]!;
  const rot = level[CHEM.rot]!;
  const sting = level[CHEM.sting]!;
  const all = poison + rot * 0.55 + sting * 0.8;
  if (all < 0.02) return;
  needs.health = clamp01(needs.health - (poison * 0.008 + sting * 0.009 + rot * 0.003) * dt);
  needs.energy = clamp01(needs.energy - all * 0.006 * dt);
  emotions.happiness = clamp01(emotions.happiness - all * 0.012 * dt);
  emotions.pain = Math.max(emotions.pain, Math.min(0.45, poison * 0.4 + sting * 0.55));
}

function germs({ blood, needs, emotions, dt, immunity }: Body): void {
  for (let g = 0; g < GERM_COUNT; g++) {
    const germ = blood.germ[g]!;
    const shield = blood.shield[g]!;
    if (germ <= 0) {
      if (shield > 0) blood.shield[g] = Math.max(0, shield - SHIELD_FADES * dt);
      continue;
    }
    const help = blood.level[GERMS[g]!.remedy]!;
    // O corpo aprende enquanto apanha. Aperto e barriga vazia atrasam a aula.
    const strain = blood.level[CHEM.cortisol]! * 0.45 + (needs.hunger > 0.75 ? 0.25 : 0);
    blood.shield[g] = clamp01(
      shield +
        SHIELD_RISES *
          (0.12 + germ) *
          (0.35 + immunity * 1.1) *
          (1 - strain) *
          (help > 0.2 ? 1.5 : 1) *
          dt,
    );
    const next =
      germ +
      (GROWS[g]! * germ * (1 - germ) - (shield * SHIELD_KILLS + help * REMEDY_KILLS) * germ) * dt;
    blood.germ[g] = next < 0.03 ? 0 : clamp01(next);

    if (germ < ILL * 0.6) continue;
    needs.energy = clamp01(needs.energy - germ * 0.007 * dt);
    emotions.happiness = clamp01(emotions.happiness - germ * 0.009 * dt);
    if (g === GERM.belly) needs.thirst = clamp01(needs.thirst + germ * 0.006 * dt);
    if (g === GERM.fever) emotions.sleepiness = clamp01(emotions.sleepiness + germ * 0.02 * dt);
    // Quem está bem alimentada aguenta. Quem já vinha mal, não.
    if (germ > 0.55) needs.health = clamp01(needs.health - (germ - 0.55) * 0.075 * dt);
  }
}

function remedies({ blood, emotions, dt }: Body): void {
  const { level } = blood;
  const mint = level[CHEM.mint]!;
  const boldo = level[CHEM.boldo]!;
  const arnica = level[CHEM.arnica]!;
  const calm = level[CHEM.chamomile]!;
  const drain = (chem: number, by: number): void => {
    if (by > 0.02) level[chem] = Math.max(0, level[chem]! - by * dt);
  };
  drain(CHEM.rot, mint * 0.09);
  drain(CHEM.toadstool, boldo * 0.1);
  drain(CHEM.sting, boldo * 0.1);
  drain(CHEM.rot, boldo * 0.03);
  drain(CHEM.cortisol, calm * 0.05);
  if (arnica > 0.02) emotions.pain = Math.max(0, emotions.pain - arnica * 0.09 * dt);
  if (calm > 0.02) {
    emotions.stress = Math.max(0, emotions.stress - calm * 0.03 * dt);
    emotions.fear = Math.max(0, emotions.fear - calm * 0.03 * dt);
  }
}

// --- PEGAR -------------------------------------------------------------------------

/**
 * O acaso da doença sai da criatura e da hora, e não da fila de acasos do mundo: uma
 * gripe não pode mudar onde nasce a próxima árvore.
 */
const luck = (world: World, id: number, salt: number): number =>
  createRng(((world.tick * 73856093) ^ (id * 19349663) ^ (salt * 83492791)) >>> 0).next();

/** Entra um pouco. Se o corpo lembra dela, não entra nada. */
export function infect(world: World, id: number, germ: number, amount = SEED): boolean {
  if (!world.hasComponent(Blood)) return false;
  const blood = bloodOf(world, id);
  if (blood.germ[germ]! > 0 || blood.shield[germ]! > 0.32) return false;
  const immunity = world.store(CreatureGenome).get(id)?.[GENE.immunity] ?? 0.5;
  // Defesa de nascença barra na porta metade das vezes.
  if (luck(world, id, 40 + germ) < immunity * 0.7 - 0.1) return false;
  blood.germ[germ] = amount;
  return true;
}

function catchSomething({ world, id, needs, dt }: Body): void {
  if (world.store(Creature).size < ENOUGH_PEOPLE) return;
  const by = (salt: number, perSecond: number): boolean =>
    perSecond > 0 && luck(world, id, salt) < perSecond * dt;
  const chill = chillOf(world, id);
  const rain = world.hasResource(WeatherResource)
    ? world.getResource(WeatherResource).intensity
    : 0;
  if (by(1, (chill < -TOO_HARSH ? 0.0035 : 0) + rain * 0.0007)) infect(world, id, GERM.cold);
  if (by(2, needs.dirt > 0.82 ? 0.002 : 0)) infect(world, id, GERM.belly);
  const at = world.store(Transform).get(id);
  if (!at || !world.hasResource(BiomeResource) || !world.hasResource(DayNightResource)) return;
  const dark = world.getResource(DayNightResource).darkness;
  if (dark < 0.4 || biomeAt(world.getResource(BiomeResource), at.x, at.y) !== BIOME.wetland) return;
  if (by(3, dark * 0.003)) infect(world, id, GERM.fever);
}

/** Comeu o que não devia: cogumelo, ou fruta que já foi. */
export function swallow(world: World, id: number, what: 'toadstool' | 'rot', amount: number): void {
  if (!world.hasComponent(Blood) || amount <= 0) return;
  const stomach = world.store(CreatureGenome).get(id)?.[GENE.stomach] ?? 0.5;
  dose(world, id, CHEM[what], amount * (1.35 - stomach * 0.9));
  if (what === 'rot' && luck(world, id, 9) < amount * (0.75 - stomach * 0.6)) {
    infect(world, id, GERM.belly);
  }
}

// --- CONTAR ------------------------------------------------------------------------

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? 'Ela';

function tellAbout(body: Body): void {
  const { world, id, blood, dt, mind, emotions } = body;
  const ill = illnessOf(world, id);
  const at = world.store(Transform).get(id);
  if (!at) return;
  if (!ill) {
    // Só acabou quando acabou: na beira, ela ainda não sabe que sarou.
    if (blood.down >= 0 && blood.germ[blood.down]! <= 0) recovered(body, at);
    return;
  }
  if (ill.kind === 'germ' && blood.down < 0) {
    blood.down = ill.which;
    blood.given = -1;
    const { a, name, from } = GERMS[ill.which]!;
    const first = chronicle(
      world,
      `doenca-${ill.which}`,
      `${nameOf(world, id)} pegou ${a}: a primeira do jardim`,
      true,
    );
    if (first) {
      const { name: herb, grows } = remedyInfo(ill.remedy);
      moment(world, {
        kind: 'danger',
        title: `${nameOf(world, id)} pegou ${a}`,
        text: `${from} O que cura é ${herb}, que cresce ${grows}.`,
        who: id,
      });
    }
    world
      .store(Memory)
      .get(id)
      ?.addEpisode({
        text: `Fiquei com ${name}`,
        valence: -0.5,
        intensity: 0.58,
        emotion: 'mal-estar',
        tick: world.tick,
        x: at.x,
        y: at.y,
        actor: null,
      });
  }
  // Os acessos: é o que se ouve de longe, e no resfriado é como ele passa adiante.
  blood.fit -= dt;
  if (blood.fit > 0 || mind.intent === 'sleep') return;
  blood.fit = 5 + (1 - ill.strength) * 9 + luck(world, id, 7) * 5;
  if (ill.kind === 'germ' && ill.which === GERM.cold) {
    makeNoise(world, 'sneeze', at.x, at.y, 0.4 + ill.strength * 0.6);
    world.store(Creature).forEach((_tag, other) => {
      if (other === id) return;
      const spot = world.store(Transform).get(other);
      if (!spot || Math.hypot(spot.x - at.x, spot.y - at.y) > SNEEZE_REACH) return;
      if (luck(world, other, id) < 0.34) infect(world, other, GERM.cold);
    });
  } else if (ill.kind === 'germ' && ill.which === GERM.fever) {
    makeNoise(world, 'fever', at.x, at.y, ill.strength);
  } else {
    makeNoise(world, 'queasy', at.x, at.y, ill.strength);
    emotions.happiness = clamp01(emotions.happiness - 0.02);
  }
}

function recovered({ world, id, blood, emotions }: Body, at: { x: number; y: number }): void {
  const { of, the } = GERMS[blood.down]!;
  const you = blood.given >= 0;
  emotions.happiness = clamp01(emotions.happiness + 0.15);
  world
    .store(Memory)
    .get(id)
    ?.addEpisode({
      text: you ? `Você cuidou de mim e ${the} passou` : `Sarei ${of}`,
      valence: you ? 0.95 : 0.4,
      intensity: you ? 0.85 : 0.5,
      emotion: 'alívio',
      tick: world.tick,
      x: at.x,
      y: at.y,
      actor: null,
    });
  if (you) chronicle(world, 'sarou', `${nameOf(world, id)} sarou com o seu remédio`);
  blood.down = -1;
  blood.given = -1;
}

/** Esta erva serve para o que ela tem agora? */
export function helps(world: World, id: number, remedy: RemedyId): boolean {
  if (remedy === REMEDY.arnica && (world.store(Emotions).get(id)?.pain ?? 0) > 0.25) return true;
  if (remedy === REMEDY.chamomile && (world.store(Emotions).get(id)?.stress ?? 0) > 0.6)
    return true;
  const blood = peek(world, id);
  if (!blood) return false;
  const chem = chemOf(remedy);
  if (GERMS.some((one, g) => one.remedy === chem && blood.germ[g]! > 0.05)) return true;
  if (remedy === REMEDY.mint) return blood.level[CHEM.rot]! > 0.1;
  return remedy === REMEDY.boldo && TOXINS.some((one) => blood.level[one]! > 0.1);
}

// --- PARA A FICHA ------------------------------------------------------------------

export interface BloodView {
  level: number[];
  germ: number[];
  shield: number[];
  ill: { state: string; strength: number; remedy: RemedyId } | null;
  immunity: number;
  stomach: number;
}
export function readBlood(world: World, id: number): BloodView {
  const blood = peek(world, id) ?? createBlood();
  const genes = world.store(CreatureGenome).get(id);
  const ill = illnessOf(world, id);
  return {
    level: [...blood.level],
    germ: [...blood.germ],
    shield: [...blood.shield],
    ill: ill && { state: ill.state, strength: ill.strength, remedy: ill.remedy },
    immunity: genes?.[GENE.immunity] ?? 0.5,
    stomach: genes?.[GENE.stomach] ?? 0.5,
  };
}
