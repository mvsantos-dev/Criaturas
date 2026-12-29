import { RARE, clamp, clamp01 } from '@core';
import { Transform, type System, type World } from '@engine';
import { Attributes, Bio, Creature, Emotions, Needs } from '@creatures';
import { BiomeResource, warmthAt, DayNightResource, TerrainResource, isWaterAt } from '@world';
import { fireAt } from './machines';
import { rarityOf } from './rarity';

/**
 * O CLIMA ESCOLHE — sem escolher ninguém.
 *
 * O corpo já vinha do genoma e o mapa já tinha frio e calor; faltava os dois se
 * encontrarem. Aqui eles se encontram do jeito mais simples que existe: quem
 * tem lã passa calor na areia, quem tem pele nua passa frio na serra, e quem
 * passa frio ou calor gasta mais, fica menos feliz e brota menos.
 *
 * Só isso. Não há "bônus de bioma" nem espécie da neve. O que há é uma conta
 * que não fecha para uns e fecha para outros, geração depois de geração — e ao
 * fim de uma tarde a serra está cheia de bicho lanudo que ninguém pôs lá.
 *
 * E NÃO MATA. O desconforto cansa e entristece; quem está mal vai embora para
 * onde está melhor. Uma nevasca que mata não é seleção, é castigo — e o jogador
 * passaria a cercar os bichos em vez de olhar para eles.
 */

/** Quanto o corpo aceita de diferença antes de reclamar. */
const TOLERANCE = 0.32;
/** O quanto a pelagem desloca a temperatura ideal. */
const COAT_REACH = 0.8;
/** À noite esfria em todo lugar. */
const NIGHT_CHILL = 0.16;

/** Por segundo, no pior desconforto possível. */
const COLD_HUNGER = 0.01;
const HOT_THIRST = 0.013;
const WEARY = 0.006;
const GLOOM = 0.011;

/** Acima disto ninguém brota: o corpo está ocupado aguentando. */
export const TOO_HARSH = 0.22;
/** Segundos de sossego que o corpo pede, depois do aperto, antes de um par. */
const NOT_NOW = 12;

/**
 * O desconforto dela ali: 0 = bem, negativo = frio, positivo = calor.
 *
 * Um jardim sem lugares não tem clima, e todo mundo está bem.
 */
export function chillAt(world: World, entity: number, x: number, y: number): number {
  if (!world.hasResource(BiomeResource)) return 0;
  const body = world.store(Attributes).get(entity);
  if (!body) return 0;
  const night = world.hasResource(DayNightResource)
    ? world.getResource(DayNightResource).darkness
    : 0;
  const air = warmthAt(world.getResource(BiomeResource), x, y) - night * NIGHT_CHILL;
  const rare = rarityOf(world, entity);
  const off = air + body.insulation * COAT_REACH;
  // A de brasa nunca sente frio; a de cristal, nunca calor.
  if ((rare === RARE.ember && off < 0) || (rare === RARE.crystal && off > 0)) return 0;
  const excess = Math.abs(off) - TOLERANCE;
  if (excess <= 0) return 0;
  // Uma fogueira tira o frio de quem chega perto, e não esquenta quem já está com calor:
  // quem está com calor é que não chega.
  return off < 0 ? Math.min(0, fireAt(world, x, y) - excess) : excess;
}

/** O mesmo, onde ela está agora. */
export function chillOf(world: World, entity: number): number {
  const spot = world.store(Transform).get(entity);
  return spot ? chillAt(world, entity, spot.x, spot.y) : 0;
}

export const climateSystem: System = {
  name: 'climate',
  update(world, dt) {
    if (!world.hasResource(BiomeResource)) return;
    const needs = world.store(Needs);
    const emotions = world.store(Emotions);
    const bios = world.store(Bio);
    world.store(Creature).forEach((_tag, entity) => {
      const chill = chillOf(world, entity);
      if (chill === 0) return;
      const body = needs.get(entity);
      const feel = emotions.get(entity);
      if (!body || !feel) return;
      const harsh = clamp01(Math.abs(chill));
      if (harsh > TOO_HARSH) {
        // Quem está aguentando o tempo não pensa em par. Junto com o broto, é
        // por aqui que o lugar escolhe quem deixa filhos nele.
        const bio = bios.get(entity);
        if (bio) bio.matingCooldown = Math.max(bio.matingCooldown, NOT_NOW);
      }
      if (chill < 0) body.hunger = clamp01(body.hunger + COLD_HUNGER * harsh * dt);
      else body.thirst = clamp01(body.thirst + HOT_THIRST * harsh * dt);
      body.energy = clamp01(body.energy - WEARY * harsh * dt);
      feel.happiness = clamp01(feel.happiness - GLOOM * harsh * dt);
    });
  },
};

const STEPS = [120, 260, 420];
const WAYS = 8;
/** Abaixo disto ela nem repara. */
const BOTHERED = 0.1;

/**
 * Para onde ir quando aqui está ruim.
 *
 * Ela não consulta um mapa: olha em volta, em oito direções, e vai para onde o
 * ar parece melhor. É assim que uma linhagem lanuda ACHA a serra sem que ninguém
 * lhe diga que a serra existe — cada geração derivando um pouco mais para cima.
 * Não sorteia nada, de propósito: a fila de acasos do mundo não pode depender de
 * quem está com frio.
 */
export function refugeFrom(world: World, entity: number): { x: number; y: number } | null {
  if (!world.hasResource(BiomeResource)) return null;
  const spot = world.store(Transform).get(entity);
  if (!spot) return null;
  const here = Math.abs(chillAt(world, entity, spot.x, spot.y));
  if (here < BOTHERED) return null;
  const terrain = world.getResource(TerrainResource);
  const { width, height } = world.config;
  let best: { x: number; y: number } | null = null;
  let bestScore = here - 0.04;
  for (let way = 0; way < WAYS; way++) {
    // Cada uma começa a olhar por um lado: senão um rebanho com frio marcharia
    // inteiro para o mesmo ponto.
    const angle = ((way + (entity % 5) / 5) / WAYS) * Math.PI * 2;
    for (const step of STEPS) {
      const x = clamp(spot.x + Math.cos(angle) * step, 12, width - 12);
      const y = clamp(spot.y + Math.sin(angle) * step, 12, height - 12);
      if (isWaterAt(terrain, x, y)) continue;
      const score = Math.abs(chillAt(world, entity, x, y)) + step * 0.00022;
      if (score < bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best;
}
