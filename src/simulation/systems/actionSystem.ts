import { POSE, POSE_DURATION, clamp01, subjects } from '@core';
import { Transform, type System, type World } from '@engine';
import {
  Attributes,
  Behavior,
  Bio,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import {
  Ball,
  Item,
  Plant,
  RESOURCE_NAMES,
  isToxicVariant,
  makeNoise,
  itemRadius,
  radiusForBiomass,
  modThing,
} from '@world';
import { isBaby } from '../age';
import { swallow } from '../blood';
import { carryOn, reachBall } from '../ballPlay';
import { CreatureIndexResource } from '../creatureIndex';
import { feedsOf, savour, tasteOf } from '../mods';

const EAT_RATE = 3.2;
const NUTRITION = 0.21;
/**
 * UMA FRUTA INTEIRA, em mordidas.
 *
 * A fruta some de uma vez, e a conta era a de quem pasta: um vigésimo de segundo de
 * mastigação. Comer uma maçã matava três por cento da fome — dar de comer, o gesto
 * mais antigo do jogo, quase não alimentava ninguém. Agora ela vale uma refeição.
 */
const WHOLE_FRUIT = 1.65;
/** O quanto uma refeição ensina (ou envenena), por maior que tenha sido. */
const FULL_LESSON = 0.7;
const PLANT_MIN_BIOMASS = 0.4;
const TOXIN_DAMAGE = 0.1;
const TOXIN = 0.5;
/** Murcha assim, a fruta já é outra coisa. */
const ROTTEN = 0.18;
const INTERACT_COOLDOWN = 2.5;
/** Com esta saúde a outra já está no chão, e ninguém bate em quem está no chão. */
const MERCY = 0.3;
/** Em tiques: mordidas mais perto que isto são da mesma refeição. */
const SAME_MEAL = 20 * 40;
/** Quanto dura mastigar uma fruta inteira, em segundos. */
const CHEWING = 2.4;
/**
 * Quanto de vontade de brincar sai a cada brincadeira.
 *
 * Um décimo: são umas dez trocas de bola até a satisfação, o que dura menos de
 * um minuto de jardim e é mais ou menos o tempo em que uma brincadeira ainda é
 * bonita de ver. Depois disso ela larga a bola por conta própria.
 */
const PLAY_SATED = 0.1;
/**
 * Quanta curiosidade sai por segundo de olhar uma coisa.
 *
 * Um quinto por segundo: cinco segundos de borboleta e a curiosidade de uma
 * criatura curiosa já caiu à metade — tempo de sobra para a cena ser vista, e
 * pouco para ela virar um poste. A curiosidade volta a subir a 0,05 por segundo
 * no `emotionSystem`, então a próxima olhada demora um minuto ou dois.
 */
const WATCH_SATED = 0.2;
/**
 * A que distância do alvo ela já está OLHANDO.
 *
 * O mesmo número que o `decisionSystem` usa para parar de andar quando a
 * intenção é observar: ninguém persegue uma borboleta até encostar nela.
 */
const WATCH_REACH = 36;

const eaten: number[] = [];

/** De quão longe um adulto já basta para o filhote se sentir seguro. */
const GROWNUP_RANGE = 120;
/** O medo que o abandono acrescenta por segundo. */
const BABY_ALONE_FEAR = 0.01;
const grownUps: number[] = [];

/** Há um adulto por perto deste filhote? */
function grownUpNear(world: World, baby: number): boolean {
  if (!world.hasResource(CreatureIndexResource)) return true;
  const here = world.store(Transform).get(baby);
  if (!here) return true;
  grownUps.length = 0;
  world.getResource(CreatureIndexResource).query(here.x, here.y, GROWNUP_RANGE, grownUps);
  const bios = world.store(Bio);
  for (const other of grownUps) {
    if (other === baby) continue;
    const bio = bios.get(other);
    if (bio && !isBaby(bio)) return true;
  }
  return false;
}

/**
 * Executa a intenção quando a criatura chega ao alvo, e — o mais importante —
 * registra a **consequência** na memória. É o elo que transforma experiência
 * em comportamento futuro.
 */
export const actionSystem: System = {
  name: 'action',
  update(world, dt) {
    const creatures = world.store(Creature);
    const transforms = world.store(Transform);
    const needsStore = world.store(Needs);
    const emotionsStore = world.store(Emotions);
    const attributesStore = world.store(Attributes);
    const traitsStore = world.store(Personality);
    const minds = world.store(Mind);
    const memories = world.store(Memory);
    const identities = world.store(Identity);
    const bios = world.store(Bio);
    const behaviors = world.store(Behavior);
    const plants = world.store(Plant);
    const items = world.store(Item);

    eaten.length = 0;

    creatures.forEach((_tag, entity) => {
      const mind = minds.get(entity);
      const transform = transforms.get(entity);
      const memory = memories.get(entity);
      const needs = needsStore.get(entity);
      const emotions = emotionsStore.get(entity);
      const attributes = attributesStore.get(entity);
      if (!mind || !transform || !memory || !needs || !emotions || !attributes) return;

      // No meio de um chute o corpo é do chute: a bola sai quando a perna chega nela.
      if (carryOn(world, entity, dt)) return;

      switch (mind.intent) {
        case 'seekFood': {
          const foodId = mind.targetEntity;
          const foodTransform = transforms.get(foodId);
          if (!foodTransform) break;
          const plant = plants.get(foodId);
          const item = items.get(foodId);
          if (!plant && !item) break;
          // Os números das coisas são reaproveitados: a fruta que ela comeu há um tique
          // pode ser, agora, a bola que você acabou de largar. Ela já comeu uma bola assim.
          if (item && (item.held || item.kind !== 'fruit')) {
            mind.commitment = 0;
            break;
          }

          const foodRadius = plant ? radiusForBiomass(plant.biomass) : itemRadius(item!);
          const distance = Math.hypot(foodTransform.x - transform.x, foodTransform.y - transform.y);
          if (distance > attributes.size + foodRadius + 2) break;

          const variant = plant ? plant.variant : item!.variant;
          const toxic = plant ? isToxicVariant(variant) : item!.toxic;
          const bite = plant
            ? Math.min(EAT_RATE * dt, plant.biomass)
            : WHOLE_FRUIT * (0.4 + item!.freshness * 0.6);
          const lesson = Math.min(bite, FULL_LESSON);
          // COMENDO: a boca abre e fecha enquanto a mordida acontece. A pose é
          // reposta a cada tique e dura meio segundo além da última mordida —
          // assim a animação existe enquanto a refeição existe, sem que ninguém
          // precise cronometrar nada.
          const behavior = behaviors.get(entity);
          if (behavior) {
            behavior.pose = POSE.eat;
            behavior.elapsed = 0;
            behavior.duration = POSE_DURATION[POSE.eat] ?? 0.8;
          }
          if (plant) plant.biomass -= bite;
          needs.hunger = clamp01(needs.hunger - bite * NUTRITION * feedsOf(world, variant));

          if (toxic) {
            // Consequência ruim → memória negativa forte daquele alimento.
            // O susto é na hora; o resto é o veneno que cobra, enquanto estiver no sangue.
            needs.health = clamp01(needs.health - TOXIN_DAMAGE * lesson);
            swallow(world, entity, 'toadstool', TOXIN * lesson);
            emotions.stress = clamp01(emotions.stress + 0.35 * lesson);
            emotions.happiness = clamp01(emotions.happiness - 0.2 * lesson);
            memory.record(subjects.food(variant), -1, 0.5 * lesson);
            // Uma refeição ruim é UMA lembrança. Cada mordida virava outra, e um pé de
            // cogumelo sozinho empurrava para fora da memória tudo o que ela tinha vivido.
            const text = `Comi ${modThing(world, variant)?.one ?? nameOf(variant)} e passei mal`;
            const told = memory.episodes.some(
              (one) => one.text === text && world.tick - one.tick < SAME_MEAL,
            );
            if (bite > 0.05 && !told) {
              memory.addEpisode({
                text,
                valence: -0.8,
                intensity: 0.75,
                emotion: 'mal-estar',
                tick: world.tick,
                x: transform.x,
                y: transform.y,
              });
            }
          } else {
            if (item && item.freshness < ROTTEN) swallow(world, entity, 'rot', 0.55);
            memory.record(subjects.food(variant), tasteOf(world, variant), 0.25 * lesson);
            emotions.happiness = clamp01(emotions.happiness + 0.05 * lesson);
          }
          savour(world, entity, variant, lesson);

          // Uma fruta é consumida de uma vez; uma planta, aos poucos.
          if (item || (plant && plant.biomass <= PLANT_MIN_BIOMASS)) {
            eaten.push(foodId);
            mind.commitment = 0;
            // E DEPOIS ELA MASTIGA. A fruta some numa mordida, e sumia junto a
            // refeição: num quadro ela comia, no outro já estava indo estudar.
            // A boca ainda está cheia — ela fica ali o tempo de engolir.
            mind.pause = CHEWING;
            if (behavior) behavior.duration = CHEWING;
          }
          break;
        }

        case 'attack': {
          const targetId = mind.targetEntity;
          if (targetId < 0 || mind.actionCooldown > 0) break;
          const targetTransform = transforms.get(targetId);
          const targetNeeds = needsStore.get(targetId);
          const targetEmotions = emotionsStore.get(targetId);
          const targetMemory = memories.get(targetId);
          const targetBio = bios.get(targetId);
          if (!targetTransform || !targetNeeds || !targetEmotions || !targetMemory || !targetBio)
            break;
          const distance = Math.hypot(
            targetTransform.x - transform.x,
            targetTransform.y - transform.y,
          );
          if (distance > attributes.size + 6) break;

          // JÁ GANHOU. Quem está no chão não é mais ameaça, e a raiva acaba ali: briga
          // entre elas machuca, assusta e fica na memória — mas não vira execução.
          if (targetNeeds.health <= MERCY) {
            emotions.anger = clamp01(emotions.anger - 0.6);
            mind.actionCooldown = INTERACT_COOLDOWN * 4;
            mind.commitment = 0;
            break;
          }

          targetNeeds.health = clamp01(targetNeeds.health - attributes.strength * 0.12);
          targetEmotions.fear = clamp01(targetEmotions.fear + 0.45);
          targetEmotions.stress = clamp01(targetEmotions.stress + 0.3);
          targetEmotions.anger = clamp01(targetEmotions.anger + 0.25);
          emotions.anger = clamp01(emotions.anger - 0.2);

          // A vítima aprende: aquele indivíduo e aquele lugar são perigosos.
          targetMemory.record(subjects.creature(entity), -0.9, 0.6);
          targetMemory.record(subjects.place(targetTransform.x, targetTransform.y), -0.7, 0.4);
          targetEmotions.trauma = clamp01(targetEmotions.trauma + 0.08);
          targetMemory.addEpisode({
            text: `${nameFor(identities, entity)} me atacou`,
            valence: -0.9,
            intensity: 0.85,
            emotion: 'pânico',
            tick: world.tick,
            x: targetTransform.x,
            y: targetTransform.y,
            actor: nameFor(identities, entity),
          });
          memory.record(subjects.creature(targetId), -0.3, 0.2);
          // E a pancada tem corpo: quem leva balança, e se ouve de longe.
          const struck = behaviors.get(targetId);
          if (struck) {
            struck.pose = POSE.slapped;
            struck.elapsed = 0;
            struck.duration = 1;
          }
          makeNoise(world, 'slap', targetTransform.x, targetTransform.y, 0.7);
          mind.actionCooldown = INTERACT_COOLDOWN;
          mind.commitment = 0;
          break;
        }

        case 'play': {
          const targetId = mind.targetEntity;
          if (targetId < 0 || mind.actionCooldown > 0) break;

          // BRINCAR COM A BOLA.
          //
          // O mesmo "brincar" serve para os dois casos, e o alvo decide qual:
          // uma criatura brinca com outra criatura ou com a bola. Um segundo
          // caso separado no `switch` seria a mesma intenção com dois nomes.
          if (world.hasComponent(Ball) && world.store(Ball).has(targetId)) {
            reachBall(world, entity, targetId);
            break;
          }

          const targetTransform = transforms.get(targetId);
          const targetEmotions = emotionsStore.get(targetId);
          const targetMemory = memories.get(targetId);
          if (!targetTransform || !targetEmotions || !targetMemory) break;
          const distance = Math.hypot(
            targetTransform.x - transform.x,
            targetTransform.y - transform.y,
          );
          if (distance > attributes.size + 10) break;

          const traits = traitsStore.get(entity);
          const joy = 0.18 * (0.6 + (traits?.playfulness ?? 0.5));
          emotions.happiness = clamp01(emotions.happiness + joy);
          emotions.loneliness = clamp01(emotions.loneliness - 0.4);
          targetEmotions.happiness = clamp01(targetEmotions.happiness + joy * 0.8);
          targetEmotions.loneliness = clamp01(targetEmotions.loneliness - 0.35);

          // Brincar com outra criatura sacia as duas: quem brinca junto se
          // satisfaz junto.
          needs.play = clamp01(needs.play - PLAY_SATED);
          const targetNeeds = needsStore.get(targetId);
          if (targetNeeds) targetNeeds.play = clamp01(targetNeeds.play - PLAY_SATED * 0.8);

          // Brincar cria amizade nos dois lados.
          memory.record(subjects.creature(targetId), 0.7, 0.3);
          targetMemory.record(subjects.creature(entity), 0.7, 0.3);
          memory.addEpisode({
            text: `Brinquei com ${nameFor(identities, targetId)}`,
            valence: 0.7,
            intensity: 0.5,
            emotion: 'alegria',
            tick: world.tick,
            x: transform.x,
            y: transform.y,
            actor: nameFor(identities, targetId),
          });
          mind.actionCooldown = INTERACT_COOLDOWN;
          break;
        }

        case 'sunbathe': {
          // TOMAR SOL DESCANSA — e é isso que a faz levantar depois.
          //
          // Sem consequência nenhuma, deitar no sol era um poço: a vontade vinha
          // do cansaço e o cansaço não passava, então ela ficava. Um décimo de
          // energia por segundo é pouco para substituir o sono e bastante para,
          // em meia dúzia de segundos de sol, a vontade de deitar perder de
          // qualquer outra coisa que o jardim ofereça.
          needs.energy = clamp01(needs.energy + 0.1 * dt);
          emotions.happiness = clamp01(emotions.happiness + 0.03 * dt);
          emotions.stress = clamp01(emotions.stress - 0.08 * dt);
          break;
        }

        case 'watch': {
          // OLHAR TAMBÉM SACIA.
          //
          // Observar uma borboleta era a única coisa do jardim que não acabava:
          // a nota de `watch` sai da curiosidade, e a curiosidade voltava sozinha
          // sem que olhar gastasse nada. Uma criatura curiosa perto de uma
          // borboleta ficava PARADA olhando, e medido no jardim isso dava vinte
          // e oito por cento da vida dela — meio minuto seguido sem se mexer,
          // sempre o mesmo desenho. Era a cara de um jogo travado.
          //
          // É a mesma cura da bola: a curiosidade é GASTA no que se olha. Ela
          // olha, se satisfaz, vai fazer outra coisa — e a curiosidade volta em
          // um ou dois minutos, que é quando a próxima borboleta ganha uma
          // olhada de novo. Um jardim onde tudo se sacia é um jardim que se move.
          //
          // Olhar sem pressa também acalma: quem para para ver uma borboleta
          // passar fica um pouco melhor do que estava.
          //
          // E só conta depois de CHEGAR: o caminho até a borboleta é caminhada,
          // não contemplação. Sem isto ela se saciava andando e desistia antes de
          // ter visto qualquer coisa.
          if (Math.hypot(mind.targetX - transform.x, mind.targetY - transform.y) > WATCH_REACH) {
            break;
          }
          emotions.curiosity = clamp01(emotions.curiosity - WATCH_SATED * dt);
          emotions.happiness = clamp01(emotions.happiness + 0.02 * dt);
          emotions.stress = clamp01(emotions.stress - 0.05 * dt);
          break;
        }

        case 'socialize': {
          const targetId = mind.targetEntity;
          if (targetId < 0) break;
          const targetTransform = transforms.get(targetId);
          if (!targetTransform) break;
          const distance = Math.hypot(
            targetTransform.x - transform.x,
            targetTransform.y - transform.y,
          );
          if (distance > attributes.size + 14) break;
          emotions.loneliness = clamp01(emotions.loneliness - 0.25 * dt);
          memory.record(subjects.creature(targetId), 0.2, 0.05 * dt);
          break;
        }

        case 'share': {
          const targetId = mind.targetEntity;
          if (targetId < 0 || mind.actionCooldown > 0) break;
          const targetNeeds = needsStore.get(targetId);
          const targetTransform = transforms.get(targetId);
          const targetMemory = memories.get(targetId);
          if (!targetNeeds || !targetTransform || !targetMemory) break;
          const distance = Math.hypot(
            targetTransform.x - transform.x,
            targetTransform.y - transform.y,
          );
          if (distance > attributes.size + 10) break;
          if (targetNeeds.hunger < 0.3 || needs.hunger > 0.5) break;

          const given = 0.18;
          needs.hunger = clamp01(needs.hunger + given * 0.6);
          targetNeeds.hunger = clamp01(targetNeeds.hunger - given);
          targetMemory.record(subjects.creature(entity), 0.9, 0.5);
          targetMemory.addEpisode({
            text: `${nameFor(identities, entity)} dividiu comida comigo`,
            valence: 0.9,
            intensity: 0.7,
            emotion: 'gratidão',
            tick: world.tick,
            x: targetTransform.x,
            y: targetTransform.y,
            actor: nameFor(identities, entity),
          });
          memory.record(subjects.creature(targetId), 0.4, 0.2);
          emotions.happiness = clamp01(emotions.happiness + 0.08);
          mind.actionCooldown = INTERACT_COOLDOWN * 2;
          break;
        }

        case 'flee': {
          // Fugir marca o lugar de onde se fugiu como desagradável.
          memory.record(subjects.place(transform.x, transform.y), -0.25, 0.05 * dt);
          break;
        }

        default:
          break;
      }

      // FILHOTE SOZINHO FICA COM MEDO — e só o sozinho.
      //
      // O comentário aqui já dizia "longe dos adultos", e o código não conferia
      // nada: TODO filhote ganhava medo o tempo todo, estivesse ele encostado na
      // mãe ou perdido no mato. Medido, o efeito era um piso permanente de 0,26
      // de medo em todo filhote do jardim — logo acima do ponto em que um bicho
      // deixa de parecer tranquilo aos olhos dos outros. Num jardim que se
      // duplica, e que por isso vive cheio de filhotes, isso é uma fonte de
      // medo que nunca desliga e que apagava a calma do bando inteiro.
      const bio = bios.get(entity);
      if (bio && isBaby(bio) && !grownUpNear(world, entity)) {
        emotions.fear = clamp01(emotions.fear + BABY_ALONE_FEAR * dt);
      }
    });

    for (let i = 0; i < eaten.length; i++) world.destroyEntity(eaten[i]!);
  },
};

const nameOf = (variant: number): string => RESOURCE_NAMES[variant] ?? 'algo';

function nameFor(
  identities: { get(id: number): { name: string } | undefined },
  id: number,
): string {
  return identities.get(id)?.name ?? 'alguém';
}
