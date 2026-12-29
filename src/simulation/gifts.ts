import { RARE, RARE_FIRST, RARE_NAME, clamp01 } from '@core';
import { Transform, type System, type World } from '@engine';
import { Creature, Emotions, Identity, Needs } from '@creatures';
import { DayNightResource, WeatherResource } from '@world';
import { moment } from './moments';
import { chronicle } from './chronicle';
import { rarityOf } from './rarity';
import { personOf } from './registry';

/**
 * O DOM DE QUEM NASCE RARA.
 *
 * Uma cor que só enfeita é esquecida em dez minutos. Cada raridade faz uma coisa
 * pelo jardim — pequena, e que se percebe convivendo: perto da dourada as outras
 * ficam contentes; de noite, junto da estrelada, ninguém tem medo. Aí a rara deixa
 * de ser um troféu e vira alguém que faz falta.
 *
 * A de brasa e a de cristal estão em `climate.ts`, a de sombra em `beast.ts`.
 */
/** Até onde o dom alcança. */
const REACH = 95;

export const giftSystem: System = {
  name: 'gift',
  update(world, dt) {
    const dark = world.hasResource(DayNightResource)
      ? world.getResource(DayNightResource).darkness
      : 0;
    const wet = world.hasResource(WeatherResource)
      ? world.getResource(WeatherResource).intensity
      : 0;
    const transforms = world.store(Transform);
    world.store(Creature).forEach((_tag, id) => {
      const rare = rarityOf(world, id);
      if (rare !== RARE.golden && rare !== RARE.starry && rare !== RARE.rainbow) return;
      if (rare === RARE.starry && dark < 0.35) return;
      if (rare === RARE.rainbow && wet < 0.1) return;
      const here = transforms.get(id);
      if (!here) return;
      world.store(Creature).forEach((_other, near) => {
        const spot = transforms.get(near);
        if (!spot || Math.hypot(spot.x - here.x, spot.y - here.y) > REACH) return;
        const feel = world.store(Emotions).get(near);
        const needs = world.store(Needs).get(near);
        if (!feel || !needs) return;
        if (rare === RARE.golden) feel.happiness = clamp01(feel.happiness + 0.02 * dt);
        else if (rare === RARE.starry) feel.fear = clamp01(feel.fear - 0.05 * dt);
        else needs.play = clamp01(needs.play - 0.02 * dt);
      });
    });
  },
};

/** Saiu da casca, e é rara: isto se anuncia. */
export function announceRare(world: World, id: number): void {
  const rare = rarityOf(world, id);
  const name = world.store(Identity).get(id)?.name;
  if (rare === 0 || !name) return;
  const person = personOf(world, id);
  const plain = person && person.parentA >= 0;
  moment(world, {
    kind: 'mutation',
    title: `Mutação rara: ${RARE_NAME[rare]}!`,
    text: plain ? `${name} nasceu assim. ${RARE_FIRST[rare]}` : `${name}. ${RARE_FIRST[rare]}`,
    who: id,
  });
  chronicle(world, `rara-${id}`, `${name} nasceu ${RARE_NAME[rare]}`, true);
}
