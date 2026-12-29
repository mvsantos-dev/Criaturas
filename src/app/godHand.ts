import { MEANING_TEXT, POWER, isPower, powerInfo, type PowerId } from '@core';
import { Transform, type World } from '@engine';
import {
  ForcesResource,
  PropsResource,
  SceneryResource,
  blow,
  conjure,
  letGo,
  type Forces,
} from '@world';
import {
  RELUCTANCE_TEXT,
  VOICE_WORDS,
  bless,
  bringLife,
  castBolt,
  castSky,
  formsFor,
  isEgg,
  shapeLand,
  speakFromAbove,
  type Hearing,
} from '@simulation';
import type { FeedbackKind, PowerPhase, Renderer, UnderHand } from '@rendering';
import type { Miracle } from '@audio';

/**
 * A MÃO, QUANDO ELA É A DE UM DEUS.
 *
 * Traduz o gesto — apertou, arrastou, soltou — no que cada poder pede dele. Uns
 * são de SEGURAR (a chuva fica enquanto o dedo fica), uns de ARRASTAR (o lago é
 * cavado, o vento vai para onde a mão vai) e uns de TOCAR (o raio cai uma vez).
 */
export interface GodHandOptions {
  world: World;
  renderer: () => Renderer | null;
  power: () => number;
  voiceWord: () => number;
  signal: (kind: FeedbackKind, id: number) => void;
  /** Um recado curto em cima de uma criatura. */
  note: (id: number, text: string) => void;
  sound: (kind: Miracle, x: number, y: number) => void;
  /** O chão mudou de forma: o mapa da interface precisa saber. */
  onReshaped: () => void;
}

export interface GodHand {
  handle(phase: PowerPhase, x: number, y: number, target: UnderHand): void;
  /** Uma vez por quadro: repinta o que ficou devendo. */
  tick(dt: number): void;
}

/** De quanto em quanto tempo se repinta enquanto a mão ainda cava, em segundos. */
const REPAINT_EVERY = 0.12;
/** Distância entre uma pazada e a seguinte, em fração do raio. */
const STRIDE = 0.55;
/** Pixels de mundo que a mão anda até soltar outra rajada. */
const GUST_EVERY = 26;
const BOLT_REST = 0.28;

export function createGodHand(options: GodHandOptions): GodHand {
  const { world } = options;
  const forces: Forces = world.getResource(ForcesResource);
  const props = world.getResource(PropsResource);
  const scenery = world.getResource(SceneryResource);
  let lastX = 0;
  let lastY = 0;
  let boltReady = 0;
  let clock = 0;
  let paintIn = 0;
  let rootsBefore = scenery.length;
  let sproutSound = 0;
  /** O que falta repintar, ou nada. */
  let patch: { x1: number; y1: number; x2: number; y2: number } | null = null;
  let greener = false;
  let dug = false;

  const repaint = (): void => {
    const renderer = options.renderer();
    if (!renderer) return;
    if (patch) {
      renderer.repaintGround(patch);
      patch = null;
      greener = true;
    }
    if (greener) {
      renderer.syncProps(props);
      greener = false;
    }
    if (scenery.length !== rootsBefore) {
      rootsBefore = scenery.length;
      renderer.setScenery(scenery);
    }
    paintIn = REPAINT_EVERY;
  };

  const dig = (power: PowerId, x: number, y: number): void => {
    const into = power === POWER.water ? 'water' : 'land';
    const area = shapeLand(world, x, y, powerInfo(power).radius, into);
    const renderer = options.renderer();
    if (area.changed === 0) {
      if (area.refused !== 'nobody') renderer?.emit('question', x, y - 10);
      return;
    }
    dug = true;
    patch = patch
      ? {
          x1: Math.min(patch.x1, area.x1),
          y1: Math.min(patch.y1, area.y1),
          x2: Math.max(patch.x2, area.x2),
          y2: Math.max(patch.y2, area.y2),
        }
      : { x1: area.x1, y1: area.y1, x2: area.x2, y2: area.y2 };
    renderer?.burst(into === 'water' ? 'dig' : 'fill', x, y);
    options.sound(into, x, y);
  };

  const sprout = (x: number, y: number): void => {
    if (bringLife(world, x, y, powerInfo(POWER.life).radius) === 0) return;
    greener = true;
    options.renderer()?.burst('sprout', x, y);
    if (clock - sproutSound > 0.16) {
      sproutSound = clock;
      options.sound('life', x, y);
    }
  };

  /** Uma pazada a cada passo da mão, para o traço não sair pontilhado. */
  const stroke = (
    x: number,
    y: number,
    step: number,
    act: (x: number, y: number) => void,
  ): void => {
    const distance = Math.hypot(x - lastX, y - lastY);
    if (distance < step) return;
    const count = Math.min(14, Math.floor(distance / step));
    for (let i = 1; i <= count; i++) {
      act(lastX + ((x - lastX) * i) / count, lastY + ((y - lastY) * i) / count);
    }
    lastX = x;
    lastY = y;
  };

  const press = (power: PowerId, x: number, y: number, target: UnderHand): void => {
    lastX = x;
    lastY = y;
    const renderer = options.renderer();
    switch (power) {
      case POWER.rain:
        conjure(world, 'cloud', x, y);
        break;
      case POWER.sun:
        conjure(world, 'beam', x, y);
        options.sound('sun', x, y);
        break;
      case POWER.bolt:
        if (clock < boltReady) return;
        boltReady = clock + BOLT_REST;
        castBolt(world, x, y);
        options.sound('bolt', x, y);
        break;
      case POWER.life:
        sprout(x, y);
        break;
      case POWER.water:
      case POWER.land:
        dig(power, x, y);
        break;
      case POWER.bless: {
        if (target.kind !== 'creature') {
          renderer?.emit('question', x, y - 10);
          return;
        }
        const reply = bless(world, target.id);
        if (reply === 'resting') options.note(target.id, 'a sua luz ainda está nela');
        else if (reply !== 'nothing') {
          options.sound('bless', x, y);
          renderer?.burst('gold', x, y);
          if (!isEgg(world, target.id)) options.signal('heart', target.id);
        }
        break;
      }
      case POWER.sky:
        options.sound(castSky(world, x, y) === 'day' ? 'dawn' : 'dusk', x, y);
        break;
      case POWER.voice:
        speak(x, y);
        break;
      default:
        break;
    }
  };

  const speak = (x: number, y: number): void => {
    const word = options.voiceWord();
    const reach = powerInfo(POWER.voice).radius;
    const renderer = options.renderer();
    const mine = formsFor(world, word)[0];
    const text = MEANING_TEXT[word] ?? '';
    renderer?.wave(x, y, reach, powerInfo(POWER.voice).color);
    renderer?.say(mine ? { text: mine, under: text, tone: 'god' } : { text, tone: 'god' }, x, y);
    options.sound('voice', x, y);
    speakFromAbove(world, word, x, y, reach).forEach(show);
  };

  /** Como cada uma respondeu, em cima dela. */
  const show = ({ id, reply, why, lesson }: Hearing): void => {
    const spot = world.store(Transform).get(id);
    switch (reply) {
      case 'puzzled':
        options.signal('question', id);
        break;
      case 'accepted':
        options.signal('star', id);
        if (spot) options.renderer()?.mark(spot.x, spot.y, 0x9be0b4);
        break;
      case 'refused':
        options.note(id, why ? RELUCTANCE_TEXT[why] : 'não quer');
        break;
      case 'impossible':
        options.note(id, 'não tem como agora');
        break;
      case 'praised':
        options.signal('heart', id);
        if (lesson) options.note(id, `${lesson} é bom!`);
        break;
      case 'scolded':
        options.note(id, lesson ? `parar de ${lesson}` : 'abaixou as orelhas');
        break;
      case 'warned':
        options.signal('anger', id);
        break;
    }
  };

  return {
    handle(phase, x, y, target) {
      const power = options.power();
      if (phase === 'up' || !isPower(power)) {
        letGo(world);
        repaint();
        if (dug) {
          // Margem nova: quem está na beira ganha reflexo, quem não está perde.
          options.renderer()?.setScenery(scenery);
          options.onReshaped();
          dug = false;
        }
        return;
      }
      if (phase === 'down') {
        press(power, x, y, target);
        return;
      }
      const reach = powerInfo(power).radius;
      if (power === POWER.rain) conjure(world, 'cloud', x, y);
      else if (power === POWER.sun) conjure(world, 'beam', x, y);
      else if (power === POWER.life) stroke(x, y, reach * STRIDE, sprout);
      else if (power === POWER.water || power === POWER.land) {
        stroke(x, y, reach * STRIDE, (px, py) => dig(power, px, py));
      } else if (power === POWER.wind) {
        const dx = x - lastX;
        const dy = y - lastY;
        if (Math.hypot(dx, dy) < GUST_EVERY) return;
        blow(world, x, y, dx, dy);
        options.sound('wind', x, y);
        lastX = x;
        lastY = y;
      }
    },

    tick(dt) {
      clock += dt;
      paintIn -= dt;
      if (paintIn <= 0 && (patch || greener || scenery.length !== rootsBefore)) repaint();
      // Trocou de poder com o dedo apertado: a nuvem não fica presa à mão.
      const power = options.power();
      if (power !== POWER.rain && forces.clouds.some((cloud) => cloud.held)) letGo(world);
      else if (power !== POWER.sun && forces.beams.some((beam) => beam.held)) letGo(world);
    },
  };
}

/** A palheta da voz: cada palavra, e se alguém no jardim a entenderia. */
export const voicePalette = (
  world: World,
): Array<{ meaning: number; text: string; native: string | null }> =>
  VOICE_WORDS.map((meaning) => ({
    meaning,
    text: MEANING_TEXT[meaning] ?? '',
    native: formsFor(world, meaning)[0] ?? null,
  }));
