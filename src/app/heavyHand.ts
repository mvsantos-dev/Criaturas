import { DEED, isDeed } from '@core';
import { Transform, type World } from '@engine';
import { Identity } from '@creatures';
import {
  WALL_STEP,
  cage,
  crumble,
  dismissBeast,
  dropStone,
  isEgg,
  looseBeast,
  onlookers,
  openedBy,
  roar,
  slap,
  slapBeast,
  Trasgo,
  beastOf,
  stoneAt,
  slapTrasgo,
  startleTrasgos,
  type StoneReply,
} from '@simulation';
import type { FeedbackKind, PowerPhase, Renderer, UnderHand } from '@rendering';
import type { VoiceFeeling } from '@audio';

/**
 * A MÃO, QUANDO ELA PESA.
 *
 * Irmã da mão de deus (`godHand`): traduz apertar, arrastar e soltar no que cada gesto
 * de medo pede. A pedra é de TOCAR e de ARRASTAR — um toque é uma pedra, um traço é um
 * muro, e tocar alguém é fechar a roda. As outras três são de tocar uma vez.
 */
export interface HeavyHandOptions {
  world: World;
  renderer: () => Renderer | null;
  tool: () => number;
  signal: (kind: FeedbackKind, id: number) => void;
  note: (id: number, text: string) => void;
  speakUp: (id: number, feeling: VoiceFeeling, gap?: number) => void;
}

export interface HeavyHand {
  handle(phase: PowerPhase, x: number, y: number, target: UnderHand): void;
  tick(dt: number): void;
}

/** O alcance do dedo em volta de uma pedra ou da fera. */
const STONE_REACH = 17;
const BEAST_REACH = 30;
/** Dois tapas no mesmo segundo são um tapa só. */
const SLAP_REST = 0.32;
const ROAR_REST = 1.1;
/** Até onde um trasgo ouve. */
const ROAR_CARRIES = 210;

const WHY_NOT: Partial<Record<StoneReply, string>> = {
  water: 'na água ela afunda',
  full: 'não cabe mais pedra neste jardim',
};

export function createHeavyHand(options: HeavyHandOptions): HeavyHand {
  const { world } = options;
  let lastX = 0;
  let lastY = 0;
  let walling = false;
  let clock = 0;
  let slapReady = 0;
  let roarReady = 0;

  const say = (text: string, x: number, y: number): void =>
    options.renderer()?.say({ text, tone: 'note', life: 2.4 }, x, y);

  const lay = (x: number, y: number, aloud: boolean): boolean => {
    const reply = dropStone(world, x, y);
    const why = WHY_NOT[reply];
    if (why && aloud) say(why, x, y);
    return reply === 'placed';
  };

  const stone = (x: number, y: number, target: UnderHand): void => {
    walling = false;
    if (target.kind === 'creature') {
      const raised = cage(world, target.id);
      const spot = world.store(Transform).get(target.id);
      if (raised === 0) {
        if (spot) say('já não há onde pôr pedra aqui', spot.x, spot.y);
        return;
      }
      if (spot) onlookers(world, spot.x, spot.y, target.id, 0.8, 190);
      if (!isEgg(world, target.id)) options.speakUp(target.id, 'afraid', 0);
      return;
    }
    const old = stoneAt(world, x, y, STONE_REACH);
    if (old >= 0) {
      const spot = world.store(Transform).get(old);
      if (spot) openedBy(world, spot.x, spot.y);
      crumble(world, old);
      return;
    }
    walling = true;
    lay(x, y, true);
  };

  const hit = (x: number, y: number, target: UnderHand): void => {
    if (clock < slapReady) return;
    const beast = beastOf(world);
    if (beast && Math.hypot(beast.x - x, beast.y - y) < BEAST_REACH) {
      slapReady = clock + SLAP_REST;
      slapBeast(world, x, y);
      return;
    }
    if (target.kind === 'item') {
      const reply = world.hasComponent(Trasgo) ? slapTrasgo(world, target.id, x, y) : null;
      if (!reply) return;
      slapReady = clock + SLAP_REST;
      say(reply.lesson ? `não: ${reply.lesson}` : 'não entendeu por quê', x, y - 26);
      return;
    }
    if (target.kind !== 'creature' || isEgg(world, target.id)) return;
    slapReady = clock + SLAP_REST;
    const spot = world.store(Transform).get(target.id);
    // O lado de onde a mão veio é o lado contrário ao que ela vai.
    const reply = slap(world, target.id, (spot?.x ?? x) - x, (spot?.y ?? y) - y);
    if (!reply) return;
    options.speakUp(target.id, reply.how === 'furious' ? 'angry' : 'afraid', 0);
    if (reply.how === 'faints') options.note(target.id, 'desabou');
    else if (reply.lesson) options.note(target.id, `não: ${reply.lesson.text}`);
    else if (reply.how === 'furious') options.signal('anger', target.id);
    else options.note(target.id, 'não entendeu por quê');
  };

  const bellow = (x: number, y: number): void => {
    if (clock < roarReady) return;
    roarReady = clock + ROAR_REST;
    startleTrasgos(world, x, y, ROAR_CARRIES);
    const { stood } = roar(world, x, y);
    if (stood >= 0)
      options.note(stood, `${world.store(Identity).get(stood)?.name ?? ''} não correu`);
  };

  const beast = (x: number, y: number): void => {
    const loose = beastOf(world);
    if (loose) {
      if (Math.hypot(loose.x - x, loose.y - y) < BEAST_REACH * 1.3) dismissBeast(world);
      else say('já há uma solta: toque nela para mandar embora', x, y);
      return;
    }
    if (looseBeast(world, x, y) === 'water') say('na água ela não entra', x, y);
  };

  return {
    handle(phase, x, y, target) {
      const tool = options.tool();
      if (!isDeed(tool) || phase === 'up') {
        walling = false;
        return;
      }
      if (phase === 'down') {
        lastX = x;
        lastY = y;
        if (tool === DEED.stone) stone(x, y, target);
        else if (tool === DEED.slap) hit(x, y, target);
        else if (tool === DEED.roar) bellow(x, y);
        else if (tool === DEED.beast) beast(x, y);
        return;
      }
      if (tool !== DEED.stone || !walling) return;
      // O MURO: uma pedra a cada passo, encostada na anterior.
      const distance = Math.hypot(x - lastX, y - lastY);
      const steps = Math.min(12, Math.floor(distance / WALL_STEP));
      if (steps === 0) return;
      const dx = (x - lastX) / distance;
      const dy = (y - lastY) / distance;
      for (let i = 0; i < steps; i++) {
        lastX += dx * WALL_STEP;
        lastY += dy * WALL_STEP;
        lay(lastX, lastY, false);
      }
    },
    tick(dt) {
      clock += dt;
    },
  };
}
