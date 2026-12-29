import { StrictMode, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CreatureRenderBuffer,
  RenderBuffer,
  SimulationLoop,
  Transform,
  writeRenderBuffer,
} from '@engine';
import {
  AmbientResource,
  BiomeResource,
  biomeAt,
  Item,
  Plant,
  SceneryResource,
  TerrainResource,
  isWaterAt,
  WATER,
  PropsResource,
  swayPropsNear,
  WeatherResource,
  DayNightResource,
  Item as ItemComponent,
  ForcesResource,
  NoisesResource,
  makeNoise,
} from '@world';
import { Appearance, Bio, Creature, Egg, Identity } from '@creatures';
import {
  ICON_COUNT,
  MACHINES,
  MEANING_TEXT,
  POWER,
  TOOL,
  TOOL_COUNT,
  WORD,
  deedInfo,
  isDeed,
  isMachine,
  isRemedy,
  REMEDIES,
  remedyInfo,
  type RemedyId,
  type MachineId,
  isPower,
  powerInfo,
  TILE,
  tileColOf,
  tileRowOf,
  type Feel,
} from '@core';
import {
  MomentsResource,
  STEPS,
  beginningOf,
  broods,
  callAttention,
  did,
  endBeginning,
  feltBy,
  personOf,
  theMachine,
  wordText,
  grabItem,
  moveHeldItem,
  moveCarried,
  liftCreature,
  dropCreature,
  observeCreature,
  offerItem,
  petCreature,
  readCreatureSnapshot,
  releaseItem,
  rememberPetting,
  roughGesture,
  attractBirds,
  dropScenery,
  plantSeed,
  issueOrder,
  RELUCTANCE_TEXT,
  reluctance,
  judge,
  readPleas,
  CRAFT,
  showHow,
  lifeStage,
  PlayerResource,
  ChronicleResource,
  chronicle,
  WatchedResource,
  recentEntries,
  DiscoveryResource,
  pokeProps,
  rememberPleasantPlace,
  setHandPresence,
  shakeTree,
  touchWater,
  turnRock,
  writeCreatureBuffer,
  writeItemBuffer,
  showAndTell,
  SpeechResource,
  warmEgg,
  hatchNow,
  LineagesResource,
  RegistryResource,
  renameCreature,
  freshFinds,
  markFindsRead,
  readDiscoveries,
  readGenePool,
  findCode,
  issuePassport,
  keepHair,
  nameGarden,
  readMail,
  addMod,
  modPictures,
  placeModThing,
  readMods,
  removeMod,
  setMod,
  readPassport,
  sendAway,
  welcome as letIn,
  readLab,
  readMixture,
  mixSamples,
  dropSample,
  takeSample,
  readLife,
  readPeople,
  isEgg,
  forEachEgg,
  shakeFruitFrom,
  feedCreature,
  placeBall,
  placeGift,
  placeEgg,
  scrub,
  nameThing,
  wordForSpot,
  guessWord,
  beastOf,
  Herb,
  PouchResource,
  giveRemedy,
  pickHerb,
  readHerbs,
  Trasgo,
  burrowOf,
  dropTrasgo,
  feedTrasgo,
  grabTrasgo,
  moveTrasgo,
  petTrasgo,
  readTrasgo,
  readTrasgos,
  readMarks,
  readWeb,
  fondestOf,
  livedAlone,
  Machine,
  RegionsResource,
  dropMachine,
  grabMachine,
  isOpen,
  misty,
  moveMachine,
  placeMachine,
  pressMachine,
  putAway,
  readMachines,
  readRegions,
  type MachineReply,
  stockOf,
  rallyNear,
  passedToYou,
  openedBy,
  tickle,
} from '@simulation';
import { createRenderer, type FeedbackKind, type Miniature, type Renderer } from '@rendering';
import { AmbientVoice } from './ambientSignals';
import {
  createMusic,
  createSoundscape,
  type Effect,
  type Miracle,
  type VoiceFeeling,
} from '@audio';
import { feelingOf, throatOf } from './voices';
import { createClassroomDesk } from './classroom';
import { createConversation } from './conversation';
import { readLanguage } from './languageView';
import { PANEL_ORDERS, errandAt, panelErrand, type Errand, type PanelOrder } from './errands';
import { createHeavyHand } from './heavyHand';
import { markNoise } from './worldNoises';
import { createGodHand, voicePalette } from './godHand';
import { whatIf, whatIfDropped } from './whatIf';
import { FIXED_DT, WORLD_CONFIG, type Garden } from './garden';
import { liveAlone } from './absence';
import { timeAway } from './timeAway';
import type { GardenCover } from '@save';
import { App } from '@ui';
import { cardAnchor } from '@ui/cardAnchor';
import { SPEEDS, useUiStore, type MapDot } from '@ui/store/simulationStore';

export interface AppInstance {
  dispose(): void;
}

/** A estante dos jardins, do jeito que o jogo a usa. */
export interface Archive {
  /** Qual deles está aberto. */
  readonly current: string;
  /** Outra aba já está cuidando deste jardim: aqui nada é guardado. */
  readonly visiting: boolean;
  keep(): Promise<void>;
  list(): Promise<GardenCover[]>;
  open(id: string): Promise<void>;
  plant(): Promise<void>;
  forget(id: string): Promise<void>;
}

export interface AppOptions {
  garden: Garden;
  /** `null` quando não há onde guardar. */
  archive: Archive | null;
  /** Segundos desde a última visita; `null` se é a primeira. */
  away: number | null;
}

/**
 * De quanto em quanto tempo o jardim é guardado, em milissegundos.
 *
 * Também se guarda na saída, mas não dá para CONTAR com isso: uma gravação deste
 * tamanho às vezes morre junto com a página. Este intervalo é o máximo que se
 * perde quando isso acontece.
 */
const KEEP_EVERY = 10_000;
/** Menos que isto não é uma ausência, é uma página recarregada. */
const MISSED_YOU = 120;
/** O quanto alguém precisa gostar de você para ser quem te recebe. */
const FOND = 0.12;

const PLANT_CAPACITY = 768;
const ITEM_CAPACITY = 384;
const CREATURE_CAPACITY = 192;
const STATS_INTERVAL_FRAMES = 10;
/** A etiqueta da mão responde mais depressa que o resto: ela segue o seu olho. */
const HINT_INTERVAL_FRAMES = 4;
/** Segundos que a tela fica acesa quando o jogador cutuca a máquina. */
/** Largura do minimapa em pixels de desenho; na tela, metade disso. */
const MAP_WIDTH = 360;

export function createApp(
  rootElement: HTMLElement,
  { garden: { world, scheduler }, archive, away }: AppOptions,
): AppInstance {
  const terrain = world.getResource(TerrainResource);
  const biomes = world.getResource(BiomeResource);
  const scenery = world.getResource(SceneryResource);
  const ambient = world.getResource(AmbientResource);
  const weather = world.getResource(WeatherResource);
  const props = world.getResource(PropsResource);
  const cycle = world.getResource(DayNightResource);
  const forces = world.getResource(ForcesResource);

  const plantBuffer = new RenderBuffer(PLANT_CAPACITY);
  const itemBuffer = new RenderBuffer(ITEM_CAPACITY);
  const itemIds = new Int32Array(ITEM_CAPACITY);
  const creatureBuffer = new CreatureRenderBuffer(CREATURE_CAPACITY);

  let activeRenderer: Renderer | null = null;
  const sounds = createSoundscape();
  let frameCounter = 0;
  let groupTimer = 0;
  const store = useUiStore;
  /** Segundos que um grupo escolhido espera por uma ordem antes de se desfazer. */
  const GROUP_SECONDS = 7;

  /**
   * O QUE ESTÁ NA MÃO.
   *
   * Uma leitura, não um modo: o cinto guarda a ferramenta no estado da
   * interface e o mundo pergunta na hora de agir. É o que faz o mesmo gesto —
   * apertar em cima de um bicho — ser carinho com o coração na mão, banho com a
   * esponja e nada com o ovo.
   */
  const tool = (): number => store.getState().tool;

  /**
   * O nome do que está na sua mão.
   *
   * É o vocabulário do ensino direto: mostrar a coisa e dizer a palavra. Um
   * graveto não tem nome no vocabulário — e é bom que não tenha, porque nem
   * tudo no jardim precisa ter: a linguagem cobre o que importa para a vida
   * delas, não o inventário inteiro.
   */
  const wordForItem = (itemId: number): number | null => {
    const item = world.store(ItemComponent).get(itemId);
    if (!item) return null;
    if (item.kind === 'fruit') return WORD.food;
    if (item.kind === 'seed') return WORD.tree;
    if (item.kind === 'stone' || item.kind === 'boulder') return WORD.rock;
    return null;
  };

  /**
   * Você mostrando uma coisa e dizendo o nome dela.
   *
   * Só funciona com a criatura olhando — e é isso que faz ensinar ser uma
   * relação e não um botão. Quem não estava prestando atenção não recebe nada,
   * e o jogador descobre sozinho que precisa chamar antes.
   */
  const nameIt = (itemId: number, creatureId: number): void => {
    const word = wordForItem(itemId);
    if (word === null) return;
    const reply = showAndTell(world, creatureId, word);
    if (reply === 'learned') signal('star', creatureId);
    else if (reply === 'listening') signal('question', creatureId);
  };

  /** Onde uma criatura está, para as ferramentas que miram nela. */
  const creaturePoint = (id: number): [number, number] => {
    const spot = world.store(Transform).get(id);
    return [spot?.x ?? 0, spot?.y ?? 0];
  };

  /**
   * Larga no chão o que a ferramenta atual segura — bola, presente ou ovo.
   *
   * Vive fora dos handlers porque o mesmo gesto chega por dois caminhos: um
   * clique no chão limpo e um clique em cima de uma criatura. Para quem joga é
   * o mesmo movimento, e por isso é o mesmo código.
   */
  const dropAt = (x: number, y: number): boolean => {
    const held = tool();
    if (isMachine(held)) {
      setUp(held, x, y);
      return true;
    }
    if (PLACED.has(held) && misty(world, x, y)) {
      activeRenderer?.say({ text: 'só névoa', tone: 'god', life: 1.2 }, x, y - 12);
      sounds.effect('nope');
      return true;
    }
    if (tool() === TOOL.ball) {
      activeRenderer?.emit(placeBall(world, x, y) === 'placed' ? 'star' : 'question', x, y - 10);
      return true;
    }
    if (tool() === TOOL.gift) {
      activeRenderer?.emit(placeGift(world, x, y) >= 0 ? 'star' : 'question', x, y - 10);
      return true;
    }
    if (tool() === TOOL.egg) {
      activeRenderer?.emit(placeEgg(world, x, y) === 'placed' ? 'star' : 'question', x, y - 10);
      return true;
    }
    return false;
  };

  /** O que se larga no chão, e na névoa não se larga. */
  const PLACED: ReadonlySet<number> = new Set([TOOL.ball, TOOL.gift, TOOL.egg]);
  const WHY_NOT: Readonly<Record<Exclude<MachineReply, 'placed'>, string>> = {
    water: 'na água não dá',
    taken: 'aqui não cabe',
    full: 'não cabe mais nenhuma',
    locked: 'ainda não chegou',
    mist: 'só névoa',
  };
  function setUp(kind: MachineId, x: number, y: number): void {
    const reply = placeMachine(world, kind, x, y);
    if (reply === 'placed') {
      activeRenderer?.emit('star', x, y - 14);
      // A última que cabia: a mão volta a ser mão, para mexer no que acabou de pôr.
      const { have, most } = stockOf(world)[kind]!;
      if (have >= most) store.getState().setTool(TOOL.hand);
      return;
    }
    activeRenderer?.say({ text: WHY_NOT[reply], tone: 'god', life: 1.4 }, x, y - 12);
    sounds.effect('nope');
  }

  /**
   * O TRASGO, com a mão. Comida e agrado pela ferramenta; com a mão vazia, a ficha dele.
   * Um agrado logo depois de uma travessura também ensina — a travessura.
   */
  const tapTrasgo = (id: number): boolean => {
    const spot = world.store(Transform).get(id);
    if (!spot || !world.store(Trasgo).has(id)) return false;
    const { name } = world.store(Trasgo).get(id)!;
    const tell = (text: string): void =>
      activeRenderer?.say({ text, tone: 'god', life: 1.6 }, spot.x, spot.y - 30);
    if (tool() === TOOL.food || tool() === TOOL.heart) {
      const reply = tool() === TOOL.food ? feedTrasgo(world, id) : petTrasgo(world, id);
      if (reply === 'refused') {
        activeRenderer?.emit('anger', spot.x, spot.y - 16);
        tell(`${name} não quer saber de você`);
      } else if (reply === 'full') tell(`${name} está cheio`);
      else {
        activeRenderer?.emit(reply === 'wary' ? 'question' : 'heart', spot.x, spot.y - 16);
        if (reply === 'wary') tell(`${name} deixou, desconfiado`);
      }
    }
    clearSelection();
    store.getState().setRival(readTrasgo(world, id));
    return true;
  };
  /** A ficha dele anda junto com ele. */
  const pushRival = (): void => {
    const { rival, setRival } = store.getState();
    if (rival) setRival(readTrasgo(world, rival.id));
  };

  /** Colher. A mão, a folha, e o bolso; com o livro, ainda não há palavra para isso. */
  const tapHerb = (id: number): boolean => {
    const spot = world.store(Transform).get(id);
    if (!spot || !world.store(Herb).has(id)) return false;
    if (tool() !== TOOL.hand && !isRemedy(tool())) return false;
    const kind = world.store(Herb).get(id)!.kind as RemedyId;
    const reply = pickHerb(world, id);
    const { name } = remedyInfo(kind);
    if (reply === 'picked') {
      makeNoise(world, 'pluck', spot.x, spot.y);
      activeRenderer?.say({ text: `+1 ${name}`, tone: 'god', life: 1.3 }, spot.x, spot.y - 24);
      pushLeaves();
      pushRival();
      return true;
    }
    const text =
      reply === 'full'
        ? 'o bolso está cheio'
        : reply === 'mist'
          ? 'só névoa'
          : 'a folha ainda não voltou';
    activeRenderer?.say({ text, tone: 'god', life: 1.3 }, spot.x, spot.y - 24);
    sounds.effect('nope');
    return true;
  };
  /** A folha na boca dela. */
  const medicate = (id: number, kind: RemedyId): void => {
    const slot = REMEDIES.indexOf(kind);
    const reply = giveRemedy(world, id, kind, slot);
    pushLeaves();
    if (reply === 'took') {
      signal('heart', id);
      note(id, 'tomou o remédio');
    } else if (reply === 'needless') {
      signal('question', id);
      note(id, 'tomou, mas não era disso que precisava');
    } else if (reply === 'refused') {
      signal('anger', id);
      note(id, 'não quis abrir a boca');
      speakUp(id, 'afraid');
    }
    if ((store.getState().leaves[slot] ?? 0) === 0) store.getState().setTool(TOOL.hand);
  };
  let leafSignature = '';
  const pushLeaves = (): void => {
    const { leaves } = world.getResource(PouchResource);
    const signature = leaves.join();
    if (signature === leafSignature) return;
    leafSignature = signature;
    store.getState().setLeaves([...leaves]);
  };

  /** Um toque numa máquina: aperta, guarda na caixa, ou diz o nome dela. */
  const tapMachine = (id: number): boolean => {
    const one = world.store(Machine).get(id);
    const spot = world.store(Transform).get(id);
    if (!one || !spot) return false;
    if (tool() === one.kind) {
      putAway(world, id);
      sounds.effect('put');
      return true;
    }
    if (tool() === TOOL.book) {
      const heard = nameThing(world, spot.x, spot.y, WORD.machine);
      pronounce(WORD.machine, spot.x, spot.y - 34);
      if (heard === 0) activeRenderer?.emit('question', spot.x, spot.y - 34);
      return true;
    }
    if (tool() !== TOOL.hand && tool() !== TOOL.heart) return false;
    const press = pressMachine(world, id);
    if (press === 'empty') {
      activeRenderer?.say({ text: 'ainda não', tone: 'god', life: 1.1 }, spot.x, spot.y - 34);
    } else if (press === 'still') sounds.effect('click');
    return true;
  };
  /** De onde a máquina que está na sua mão saiu, para voltar se não couber. */
  let machineHome = { x: 0, y: 0 };

  /**
   * SINAL VISUAL SOBRE UMA CRIATURA (coração, gota, estrela).
   *
   * Com espaçamento no tempo e no espaço, e os dois por um motivo só: sem
   * eles, um gesto contínuo — a esponja, a mão parada — cuspia seis ícones por
   * segundo no MESMO ponto, e eles subiam empilhados numa coluna reta. O
   * jogador não via "está funcionando": via um carimbo repetido, que é
   * exatamente a cara de um jogo travado.
   *
   * Meio segundo entre dois sinais iguais, e um empurrãozinho lateral
   * sorteado. Um sinal a cada meio segundo lê como resposta; seis por segundo
   * lê como defeito.
   */
  const lastSignal = new Map<string, number>();
  const SIGNAL_GAP = 0.5;
  const signal = (kind: FeedbackKind, id: number): void => {
    const transform = world.store(Transform).get(id);
    if (!transform) return;
    const key = `${kind}:${id}`;
    const now = world.tick * FIXED_DT;
    if (now - (lastSignal.get(key) ?? -Infinity) < SIGNAL_GAP) return;
    lastSignal.set(key, now);
    const drift = (Math.random() - 0.5) * 16;
    activeRenderer?.emit(kind, transform.x + drift, transform.y - 18);
  };

  const clearSelection = (): void => {
    store.getState().setSelectedId(null);
    store.getState().setSelected(null);
    store.getState().setFollowId(null);
  };

  /**
   * A VOZ DE UMA CRIATURA, de onde ela está.
   *
   * Quem está fora da tela não se ouve; quem está na beirada, baixinho e só de
   * um lado. Em marcha alta elas se calam — trinta e duas horas de conversa por
   * hora não é um jardim, é um viveiro.
   */
  const lastVoice = new Map<number, number>();
  const speakUp = (id: number, feeling: VoiceFeeling, gap = 0.5, beats?: number): void => {
    const throat = throatOf(world, id);
    const spot = world.store(Transform).get(id);
    if (!throat || !spot || !activeRenderer || store.getState().speed > 4) return;
    const now = performance.now() / 1000;
    if (now - (lastVoice.get(id) ?? -Infinity) < gap) return;
    const at = activeRenderer.onScreen(spot.x, spot.y);
    const away = Math.max(Math.abs(at.x), Math.abs(at.y));
    if (away > 1.15) return;
    lastVoice.set(id, now);
    if (lastVoice.size > CREATURE_CAPACITY) lastVoice.clear();
    const volume = (0.35 + activeRenderer.closeness() * 0.65) * (1 - away * 0.45);
    sounds.speak(throat, feeling, volume, Math.max(-1, Math.min(1, at.x)) * 0.8, beats);
  };

  const pushSelected = (): void => {
    const state = store.getState();
    const id = state.selectedId;
    // QUEM O PAINEL OLHA É QUEM O CÉREBRO EXPLICA. A simulação não conhece a
    // interface: ela só sabe que existe uma criatura observada, e é a interface
    // que diz qual. Com o painel fechado não há ninguém, e o cérebro volta a não
    // gastar nada com isso.
    const watched = world.getResource(WatchedResource);
    if (watched) watched.id = state.debug && id !== null ? id : -1;
    if (id === null) return;
    const snapshot = readCreatureSnapshot(world, id);
    if (!snapshot) {
      clearSelection();
      return;
    }
    store.getState().setSelected(snapshot);
    if (state.debug && watched && watched.id === id) {
      store.getState().setThinking({ options: watched.options, tick: watched.tick });
    }
  };

  /** Uma linha miúda em cima de alguém: por que não foi, o que aprendeu. */
  const note = (id: number, text: string): void => {
    const spot = world.store(Transform).get(id);
    if (spot) activeRenderer?.say({ text, tone: 'note', life: 3.2 }, spot.x, spot.y, id);
  };

  /** Um som do mundo, do lugar onde aconteceu. */
  const soundAt = (kind: Miracle, x: number, y: number): void => {
    const at = activeRenderer?.onScreen(x, y);
    if (!at) return;
    const away = Math.max(Math.abs(at.x), Math.abs(at.y));
    sounds.miracle(kind, Math.max(0, 1 - away * 0.35), Math.max(-1, Math.min(1, at.x)) * 0.7);
  };

  const god = createGodHand({
    world,
    renderer: () => activeRenderer,
    power: tool,
    voiceWord: () => store.getState().voiceWord,
    signal: (kind, id) => signal(kind, id),
    note,
    sound: soundAt,
    onReshaped: () => {
      miniature = activeRenderer?.miniature(MAP_WIDTH) ?? null;
      store.getState().setMap(miniature);
    },
  });

  const heavy = createHeavyHand({
    world,
    renderer: () => activeRenderer,
    tool,
    signal: (kind, id) => signal(kind, id),
    note,
    speakUp: (id, feeling, gap) => speakUp(id, feeling, gap),
  });

  /** De que lado e com que força se ouve daqui o que aconteceu ali. */
  const heardFrom = (x: number, y: number): { volume: number; pan: number } | null => {
    const at = activeRenderer?.onScreen(x, y);
    if (!at) return null;
    const away = Math.max(Math.abs(at.x), Math.abs(at.y));
    const near = 0.45 + (activeRenderer?.closeness() ?? 0.5) * 0.55;
    return {
      volume: Math.max(0, 1.05 - away * 0.42) * near,
      pan: Math.max(-1, Math.min(1, at.x)) * 0.75,
    };
  };

  /**
   * OS BARULHOS DO JARDIM: a física deixou o bilhete, aqui ele vira som e poeira.
   *
   * Depressa demais (o jardim em 8×), a poeira continua e o som se cala: sessenta
   * passos por segundo não são passos, são chuva de pedra.
   */
  let lastPass = world.tick;
  const hearNoises = (): void => {
    const noises = world.getResource(NoisesResource);
    if (noises.length === 0) return;
    const calm = store.getState().speed <= 4;
    let flattened = false;
    for (const { kind, x, y, strength } of noises) {
      if (kind === 'thud') flattened = true;
      if (kind === 'hug') activeRenderer?.emit('heart', x, y - 18);
      // A troca de bola é contada em voz alta, a partir do terceiro toque.
      if (kind === 'kick' || kind === 'header') {
        const rally = rallyNear(world, x, y);
        if (rally > 2)
          activeRenderer?.say({ text: `${rally}`, tone: 'god', life: 0.9 }, x - 24, y - 24);
      }
      if (activeRenderer) markNoise(activeRenderer, kind, x, y, strength);
      const heard = calm ? heardFrom(x, y) : null;
      if (heard) sounds.effect(kind, heard.volume * (0.35 + strength * 0.65), heard.pan);
    }
    noises.length = 0;
    const thrown = passedToYou(world);
    if (thrown && thrown.tick > lastPass) {
      lastPass = thrown.tick;
      note(thrown.id, 'jogou a bola para você');
    }
    // A pedra deitou o capim onde caiu.
    if (flattened) activeRenderer?.syncProps(props);
  };

  /** O que o corpo delas faz, no quadro em que faz. */
  const BODY_SOUND: Readonly<Record<string, readonly [Effect, number]>> = {
    footstep: ['step', 0.5],
    bite: ['munch', 0.7],
    swallow: ['sip', 0.4],
    sip: ['sip', 0.8],
    tear: ['sob', 0.7],
    bubble: ['scrub', 0.7],
    droplets: ['splash', 0.18],
  };
  const hearBody = (emit: string, x: number, y: number): void => {
    const sound = BODY_SOUND[emit];
    // Passo é coisa que se ouve de perto. Do alto, um jardim não faz tec-tec-tec.
    const close = activeRenderer?.closeness() ?? 0;
    if (!sound || store.getState().speed > 4 || (emit === 'footstep' && close < 0.35)) return;
    const heard = heardFrom(x, y);
    if (heard) sounds.effect(sound[0], heard.volume * sound[1] * close, heard.pan);
  };

  // Trocar o que está na mão faz um clique de madeira: a mão fechou em outra coisa.
  let lastTool = tool();
  store.subscribe((state) => {
    if (state.tool === lastTool) return;
    lastTool = state.tool;
    sounds.effect(state.tool === TOOL.hand ? 'put' : 'pick');
  });

  /**
   * MANDAR, e ver no que dá.
   *
   * O alvo pisca no chão quando alguém aceita; quem não aceita diz por quê, em
   * cima da própria cabeça. Uma ordem que some sem nada acontecer parece defeito;
   * "com sede demais para isso" é uma criatura — e é algo que você pode resolver.
   */
  const command = (who: readonly number[], errand: (id: number) => Errand | null): void => {
    let went = 0;
    let at: Errand | null = null;
    for (const id of who) {
      if (isEgg(world, id)) continue;
      const what = errand(id);
      if (!what) continue;
      at = what;
      // Espalha o destino: um grupo inteiro mirando o mesmo pixel vira um
      // empilhamento, e eles se empurram sem chegar nunca.
      const spread = who.length > 1 && what.item < 0 ? 16 + who.length * 2 : 0;
      const angle = (went / Math.max(1, who.length)) * Math.PI * 2;
      const why = reluctance(world, id, what.kind);
      const reply = issueOrder(
        world,
        id,
        what.kind,
        what.x + Math.cos(angle) * spread,
        what.y + Math.sin(angle) * spread,
        what.item,
      );
      if (reply === 'accepted') {
        went += 1;
        speakUp(id, 'greet', 0.4);
      } else {
        note(id, reply === 'refused' && why ? RELUCTANCE_TEXT[why] : 'não tem como agora');
        speakUp(id, 'sad', 0.4);
      }
    }
    if (went > 0 && at) activeRenderer?.mark(at.x, at.y, 0xf5d010);
  };

  /** Quem recebe ordens: o grupo recém-escolhido, ou a companheira do painel. */
  const underCommand = (): readonly number[] => {
    const { selectedIds, selectedId } = store.getState();
    if (selectedIds.length > 0) return selectedIds;
    return selectedId === null ? [] : [selectedId];
  };

  /** A etiqueta da mão: só passa pelo React quando muda de texto. */
  let hintSignature = '';
  const pushHint = (): void => {
    if (!activeRenderer) return;
    const state = store.getState();
    const first = underCommand()[0];
    const held = activeRenderer.holding();
    const under = held === null ? activeRenderer.underHand() : activeRenderer.underDrop();
    const hint =
      held === null
        ? whatIf(world, under, {
            tool: state.tool,
            voiceWord: state.voiceWord,
            selected: first !== undefined && !isEgg(world, first) ? first : null,
            commanding: state.selectedIds.length > 0,
          })
        : whatIfDropped(world, held, under);
    // O realce só acende onde o clique faz alguma coisa. Chão e água não acendem: neles
    // qualquer ponto serve, e um quadradinho correndo atrás da mão seria ruído.
    const lit = hint && hint.tone !== 'idle' && (hint.text !== '' || hint.order) && under.id >= 0;
    if (held !== null && world.store(ItemComponent).get(held)?.kind === 'seed' && under.id < 0) {
      // A semente não cai onde a mão está: cai no meio da casa. Mostra a casa.
      const x = (tileColOf(under.x) + 0.5) * TILE;
      const y = (tileRowOf(under.y) + 0.5) * TILE;
      activeRenderer.highlight({ ...under, x, y }, hint?.tone === 'idle' ? 0xff8a5c : 0xc6f58a);
    } else {
      activeRenderer.highlight(lit ? under : null, hint?.tone === 'harm' ? 0xff8a5c : undefined);
    }
    const signature = hint
      ? `${hint.text}|${hint.order ?? ''}|${hint.tone ?? ''}|${hint.note ?? ''}|${hint.drag ?? ''}`
      : '';
    if (signature === hintSignature) return;
    hintSignature = signature;
    state.setHint(hint);
  };

  /** As palavras que a sua voz sabe, com as que você já decifrou na língua delas. */
  let paletteSignature = '';
  const pushVoice = (): void => {
    const words = voicePalette(world);
    const signature = words.map((word) => word.native ?? '').join();
    if (signature === paletteSignature && store.getState().voiceWords.length > 0) return;
    paletteSignature = signature;
    store.getState().setVoiceWords(words);
  };
  store.getState().setOrders(PANEL_ORDERS);

  /** Você dizendo o nome de uma coisa, com o balão em cima dela. */
  const pronounce = (word: number, x: number, y: number): void => {
    const text = wordText(world, word);
    if (text) activeRenderer?.say({ text, tone: 'god' }, x, y);
  };

  const converse = createConversation({
    world,
    renderer: () => activeRenderer,
    speed: () => store.getState().speed,
    selected: () => store.getState().selectedId,
    speakUp,
    onPuzzled: (id) => signal('question', id),
    onUnderstood: (id) => signal('star', id),
  });

  const desk = createClassroomDesk({
    world,
    renderer: () => activeRenderer,
    selected: () => store.getState().selectedId,
    hand: () => {
      const { selectedId } = store.getState();
      const under = activeRenderer?.underHand();
      if (under && under.kind !== 'nothing') return under;
      // Sem mouse não há mão parada em lugar nenhum: vale quem você acompanha.
      const spot = selectedId === null ? undefined : world.store(Transform).get(selectedId);
      const [x, y] = activeRenderer?.center() ?? [0, 0];
      return spot ? { x: spot.x + 26, y: spot.y + 26 } : { x, y };
    },
    show: (computer) => store.getState().setComputer(computer),
    speech: () => store.getState().speech,
    setSpeech: (speech) => store.getState().setSpeech(speech),
    signal: (kind, id) => signal(kind, id),
    note,
    speakUp,
    onObeyed: () => did(world, 'talk'),
    onRenamed: () => {
      paletteSignature = '';
      void archive?.keep();
    },
  });

  const step = (dt: number): void => {
    world.getResource(PlayerResource).hurried = store.getState().speed > 4;
    scheduler.update(world, dt);
    world.tick += 1;

    // O que foi dito neste tique vira bolha na tela. A simulação registrou
    // "fulana disse lidi vava"; quem transforma isso em imagem é esta camada.
    const said = world.getResource(SpeechResource);
    for (const utterance of said) {
      desk.hear(utterance);
      converse(utterance);
    }
    said.length = 0;
  };

  const screenText = (): string => {
    const machine = theMachine(world);
    return machine ? wordText(world, machine.word) : '';
  };

  const render = (alpha: number): void => {
    writeRenderBuffer(world, plantBuffer);
    writeItemBuffer(world, itemBuffer);
    writeCreatureBuffer(world, creatureBuffer);

    // Ids dos itens na mesma ordem do buffer, para o hit-test da mão.
    let index = 0;
    world.store(Item).forEach((_item, entity) => {
      if (index < ITEM_CAPACITY) itemIds[index++] = entity;
    });

    const state = store.getState();
    activeRenderer?.frame({
      plants: plantBuffer,
      items: itemBuffer,
      itemIds,
      creatures: creatureBuffer,
      alpha,
      selectedId: state.selectedId,
      selectedIds: state.selectedIds,
      followId: state.followId,
      ambient,
      rain: weather.intensity,
      puddles: weather.puddles,
      rainbow: weather.rainbow,
      darkness: cycle.darkness,
      forces,
      beast: beastOf(world),
      machines: readMachines(world),
      herbs: readHerbs(world),
      trasgos: readTrasgos(world),
      burrow: burrowOf(world),
      marks: marksOf(store.getState().selectedId),
      lifted: world.getResource(RegionsResource).lifted,
      screenText: screenText(),
      clear: desk.seated ? (theMachine(world) ?? undefined) : undefined,
    });
    god.tick(1 / 60);
    heavy.tick(1 / 60);
    hearNoises();

    // Alguém achou o que estava escondido: uma estrela marca o lugar.
    if (world.hasResource(DiscoveryResource)) {
      const found = world.getResource(DiscoveryResource);
      for (const spot of found) activeRenderer?.emit('star', spot.x, spot.y - 10);
      found.length = 0;
    }

    // O grupo escolhido se desfaz sozinho; a companheira do painel fica até
    // você se despedir dela. Sem isto, todo toque no chão continuaria sendo uma
    // ordem para quem está no painel.
    if (state.selectedIds.length > 0) {
      groupTimer -= 1 / 60;
      if (groupTimer <= 0) state.dismissGroup();
    }

    frameCounter += 1;
    if (frameCounter % HINT_INTERVAL_FRAMES === 0) pushHint();
    if (frameCounter >= STATS_INTERVAL_FRAMES) {
      frameCounter = 0;
      store.getState().setStats({
        tick: world.tick,
        population: world.store(Creature).size,
        eggs: world.store(Egg).size,
        plants: world.store(Plant).size,
        items: world.store(Item).size,
        darkness: cycle.darkness,
        rain: weather.intensity,
      });
      pushStock();
      pushRegions();
      pushLeaves();
      pushSelected();
      pushPleas();
      desk.refresh(STATS_INTERVAL_FRAMES / 60);
      pushBeginning();
      answerTheDoor();
      pushMoments();
      pushBroods();
      emitAmbientSignals();
      showChosen();
      pushChronicle();
      pushMap();
      pushAncestry();
      hearThePlace();
      if (state.tool === POWER.voice) pushVoice();
    }
  };

  /** O próximo passo de quem acabou de chegar. */
  let beginningSignature = '';
  const pushBeginning = (): void => {
    const view = beginningOf(world);
    const signature = view ? `${view.step}|${view.who}|${view.name}|${view.egg}` : '';
    if (signature === beginningSignature) return;
    beginningSignature = signature;
    store.getState().setBeginning(view && { ...view, of: STEPS.length });
  };

  /** Quem está na casca. */
  const pushBroods = (): void => {
    const now = broods(world);
    if (now.length > 0 || store.getState().broods.length > 0) store.getState().setBroods(now);
  };

  /** Os cartazes do que acabou de acontecer pela primeira vez. */
  let momentKey = 0;
  const pushMoments = (): void => {
    const fresh = world.getResource(MomentsResource);
    if (fresh.length === 0) return;
    store.getState().addMoments(
      fresh.map((one) => {
        const look = world.store(Appearance).get(one.who)?.look;
        const bio = world.store(Bio).get(one.who);
        momentKey += 1;
        return { ...one, key: momentKey, ...(look && bio ? { look, stage: lifeStage(bio) } : {}) };
      }),
    );
    fresh.length = 0;
    sounds.effect('unlock');
  };

  /**
   * A CAIXA, e a névoa por cima do mapa. Só quando muda: a névoa anda devagar.
   */
  let veilSignature = '';
  const pushRegions = (): void => {
    const { lifted, open } = world.getResource(RegionsResource);
    const signature = `${lifted.map((one) => Math.round(one * 25)).join()}|${open.join()}|${
      miniature ? 1 : 0
    }`;
    if (signature === veilSignature) return;
    veilSignature = signature;
    store.getState().setCrate({
      regions: readRegions(world),
      open: MACHINES.filter((one) => isOpen(world, one)),
    });
    store.getState().setVeil(miniature ? veilOver(miniature, lifted) : null);
  };
  /** A névoa pintada no mapa pequeno: um quadradinho branco onde ainda não se vê. */
  const veilOver = (map: Miniature, lifted: readonly number[]): HTMLCanvasElement | null => {
    if (lifted.every((one) => one >= 1)) return null;
    const veil = document.createElement('canvas');
    veil.width = map.image.width;
    veil.height = map.image.height;
    const pen = veil.getContext('2d');
    if (!pen) return null;
    const step = 14;
    for (let y = step / 2; y < WORLD_CONFIG.height; y += step) {
      for (let x = step / 2; x < WORLD_CONFIG.width; x += step) {
        const open = lifted[biomeAt(biomes, x, y)] ?? 1;
        if (open >= 1) continue;
        const [mapX, mapY] = map.toMap(x, y);
        pen.fillStyle = `rgba(236, 243, 250, ${0.86 - open * 0.55})`;
        pen.fillRect(Math.round(mapX) - 2, Math.round(mapY) - 1, 4, 3);
      }
    }
    return veil;
  };

  /** Quantas bolas, pedras e presentes já estão lá fora — só quando muda. */
  let stockSignature = '';
  const pushStock = (): void => {
    const stock = stockOf(world);
    const signature = Object.values(stock)
      .map((one) => one.have)
      .join();
    if (signature === stockSignature) return;
    stockSignature = signature;
    store.getState().setStock(stock);
  };

  /** Quem está te chamando. O sininho toca uma vez, quando ela começa. */
  let calling: number[] = [];
  const pushPleas = (): void => {
    const views = readPleas(world, (meaning) => MEANING_TEXT[meaning] ?? '…');
    if (views.length === 0 && calling.length === 0) return;
    for (const view of views) {
      const spot = world.store(Transform).get(view.id);
      if (!calling.includes(view.id) && spot && store.getState().speed <= 4) {
        soundAt('plea', spot.x, spot.y);
      }
    }
    calling = views.map((view) => view.id);
    store.getState().setPleas(
      views.flatMap((view) => {
        const body = world.store(Appearance).get(view.id);
        const bio = world.store(Bio).get(view.id);
        return body && bio ? [{ ...view, look: body.look, stage: lifeStage(bio) }] : [];
      }),
    );
  };

  /** Quem importa para a escolhida. Muda devagar: não se relê a cada quadro. */
  let marked = { id: -1, tick: -1, marks: readMarks(world, null) };
  const marksOf = (id: number | null): typeof marked.marks => {
    if (id !== (marked.id < 0 ? null : marked.id) || world.tick - marked.tick > 10) {
      marked = { id: id ?? -1, tick: world.tick, marks: readMarks(world, id) };
    }
    return marked.marks;
  };

  /** Os pontinhos do mapa e o retângulo do que está na tela. */
  let miniature: Miniature | null = null;
  const pushMap = (): void => {
    if (!miniature || !activeRenderer) return;
    const dots: MapDot[] = [];
    for (let i = 0; i < creatureBuffer.count; i++) {
      dots.push({
        id: creatureBuffer.id[i]!,
        x: creatureBuffer.x[i]!,
        y: creatureBuffer.y[i]!,
        color: creatureBuffer.look[i]?.body ?? 0xf5d010,
        egg: creatureBuffer.egg[i]! >= 0,
      });
    }
    for (const one of readTrasgos(world)) {
      dots.push({ id: one.id, x: one.x, y: one.y, color: 0x5a2f6a, egg: false });
    }
    const view = activeRenderer.viewport();
    const [centerX, centerY] = miniature.toMap(...activeRenderer.center());
    const width = view.width * miniature.scale;
    const height = view.height * miniature.scale;
    store.getState().setMapState(dots, {
      x: centerX - width / 2,
      y: centerY - height / 2,
      width,
      height,
    });
  };

  /** As vidas e as descobertas. São centenas de linhas: só com o livro aberto. */
  /** O laboratório aberto conta os segundos. O resto só muda quando muda. */
  let labSignature = '';
  const pushLab = (focus: number | null = store.getState().lab?.focus ?? null): void => {
    const lab = readLab(world);
    const signature = JSON.stringify([
      focus,
      lab.rest,
      lab.made,
      lab.samples.map((one) => [one.id, one.name, one.entity]),
    ]);
    if (signature === labSignature && store.getState().lab) return;
    labSignature = signature;
    store.getState().setLab({ ...lab, focus });
  };
  const openLab = (open: boolean, id?: number): void => {
    if (!open) return store.getState().setLab(null);
    let focus: number | null = null;
    if (id !== undefined) {
      const reply = takeSample(world, id);
      if (reply === 'taken') sounds.effect('pluck');
      const serial = personOf(world, id)?.serial;
      focus = readLab(world).samples.find((one) => one.serial === serial)?.id ?? null;
    }
    pushAlbum();
    pushLab(focus);
  };

  /** Desenhos novos no jardim, e a lista na janela, se ela estiver aberta. */
  const showMods = (): void => {
    activeRenderer?.setThingArt(modPictures(world));
    if (store.getState().mods) store.getState().setMods(readMods(world));
  };

  /** Um link chegou: a visita espera até a primeira de todas ter nome. */
  let knocking: string | null = null;
  const openMail = (open: boolean, id?: number, arriving: string | null = null): void => {
    if (!open) return store.getState().setMail(null);
    pushAlbum();
    store.getState().setMail({ ...readMail(world), focus: id ?? null, arriving });
  };
  const refreshMail = (): void => {
    const mail = store.getState().mail;
    if (mail) store.getState().setMail({ ...mail, ...readMail(world) });
  };
  const answerTheDoor = (): void => {
    if (knocking === null || store.getState().beginning || store.getState().comeback) return;
    openMail(true, undefined, knocking);
    knocking = null;
  };
  const onLink = (): void => {
    const code = findCode(window.location.hash);
    if (!code) return;
    knocking = code;
    // O link não fica na barra: recarregar a página não é receber de novo.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  };

  const pushAlbum = (): void => {
    const { reading } = store.getState();
    store.getState().setAlbum({
      people: readPeople(world),
      web: readWeb(world),
      life: reading === null ? null : readLife(world, reading),
      finds: readDiscoveries(world),
      genes: readGenePool(world),
    });
  };

  /**
   * As linhagens e as pedras.
   *
   * As pedras também existem NO JARDIM, então são vigiadas sempre; a árvore da
   * vida só é copiada com o livro aberto, que é quando alguém a lê.
   */
  let lastGraves = '';
  const pushAncestry = (): void => {
    const graves = world.getResource(RegistryResource).graves;
    const state = store.getState();
    const signature = graves.map((grave) => `${grave.serial}:${grave.flowers}`).join();
    const changed = signature !== lastGraves;
    if (changed && activeRenderer) {
      lastGraves = signature;
      activeRenderer.setGraves(graves.map((grave) => ({ ...grave, color: grave.look.body })));
    }
    const fresh = freshFinds(world);
    if (fresh !== state.fresh) state.setFresh(fresh);
    if (state.lab) pushLab();
    if (!state.bookOpen) return;
    pushAlbum();
    state.setLanguage(readLanguage(world));
    const lineages = world.getResource(LineagesResource).list;
    state.setAncestry(
      lineages.map((one) => ({ ...one })),
      changed ? [...graves] : state.graves.length === graves.length ? state.graves : [...graves],
    );
  };

  /** O que se ouve é o lugar para onde a câmera olha. */
  const hearThePlace = (): void => {
    if (!activeRenderer) return;
    const [x, y] = activeRenderer.center();
    let water = 0;
    const view = activeRenderer.viewport();
    for (let i = 0; i < 9; i++) {
      const dx = ((i % 3) - 1) * view.width * 0.3;
      const dy = (Math.floor(i / 3) - 1) * view.height * 0.3;
      if (isWaterAt(terrain, x + dx / 2 + dy, y + dy - dx / 2)) water += 1 / 9;
    }
    sounds.hear({
      place: biomeAt(biomes, x, y),
      darkness: cycle.darkness,
      rain: weather.intensity,
      water,
      near: activeRenderer.closeness(),
    });
  };

  /**
   * O livro da história chega à tela.
   *
   * O sussurro do canto mostra só o que acabou de acontecer e some sozinho; o
   * livro inteiro fica guardado e só aparece quando o jogador pede (tecla H).
   * A tela é do mundo — a interface só entra quando alguém a chama.
   */
  let lastEntry: unknown = null;
  const pushChronicle = (): void => {
    const book = world.getResource(ChronicleResource);
    // Pela última linha, e não pela contagem: com o livro cheio, cada linha nova
    // apaga uma velha, a contagem não muda mais e a tela parava de contar.
    const newest = book.entries[book.entries.length - 1];
    if (newest === lastEntry) return;
    lastEntry = newest;
    store.getState().setChronicle(recentEntries(world, 3), [...book.entries].reverse());
  };

  /**
   * BALÕES ESPONTÂNEOS — o mundo se explica sem texto, e CALA A BOCA no resto.
   *
   * Isto varre a população em rodízio, uma criatura por chamada, seis chamadas
   * por segundo. Numa população de sessenta, cada bicho tem a vez dele a cada
   * dez segundos e o jardim fica com um balão aqui e outro ali — que é o que se
   * queria.
   *
   * Num jardim de UMA criatura o rodízio degenera: `cursor % 1` é sempre zero,
   * então a mesma criatura é escolhida seis vezes por segundo, para sempre. E o
   * jogo COMEÇA com uma criatura só. Medido no que o jogador viu: um filhote
   * recém-nascido com a atenção acesa ganhava uma interrogação a cada meio
   * segundo — o espaçamento do `signal`, feito para a esponja, que é um gesto
   * contínuo do jogador e deve mesmo responder sempre —, e como cada símbolo
   * vive um segundo e meio, havia três deles no ar o tempo todo, subindo em
   * fila. Não é uma criatura pensando: é um jogo travado.
   *
   * O conserto é o silêncio. Um balão espontâneo é uma coisa que ESCAPA, não uma
   * legenda do que ela está sentindo — e o que diz que ela está viva é o corpo
   * dela fazendo coisas, não um ícone repetido em cima da cabeça. Depois de
   * falar, a criatura fica quieta por uns dez segundos, e o intervalo é
   * sorteado para não bater como metrônomo.
   */
  const voice = new AmbientVoice();

  /** O que ela sente, numa nuvem em cima da cabeça. */
  const think = (id: number, feel: Feel): void => {
    const spot = world.store(Transform).get(id);
    if (!spot) return;
    activeRenderer?.say({ text: feel, tone: 'thought', feel, life: 3.4 }, spot.x, spot.y, id);
  };

  /**
   * QUEM VOCÊ ESTÁ OLHANDO SE EXPLICA NA HORA.
   *
   * As outras têm um pensamento de vez em quando. A escolhida mostra assim que
   * muda: a fruta caiu na barriga, a nuvem de fome vira estrela, e você vê que
   * foi aquilo.
   */
  let watchedFeel = '';
  const showChosen = (): void => {
    const id = store.getState().selectedId;
    if (id === null || !world.store(Creature).has(id)) {
      watchedFeel = '';
      return;
    }
    const { feel } = feltBy(world, id);
    const key = `${id}|${feel}`;
    if (key === watchedFeel) return;
    watchedFeel = key;
    if (feel === 'calm') return;
    think(id, feel);
    speakUp(id, feelingOf(world, id), 1.5);
  };
  let ambientCursor = 0;

  const emitAmbientSignals = (): void => {
    const creatures = world.store(Creature);
    if (creatures.size === 0) return;
    let i = 0;
    let picked = -1;
    creatures.forEach((_tag, entity) => {
      if (i++ === ambientCursor % creatures.size) picked = entity;
    });
    ambientCursor += 1;
    if (picked < 0) return;

    const felt = feltBy(world, picked);
    if (felt.feel === 'calm') return;
    // O relógio corre no tempo do MUNDO, e não em quadros: acelerado em trinta e
    // dois, o jardim que o jogador está olhando é o mesmo jardim.
    if (!voice.speak(picked, world.tick * FIXED_DT)) return;
    think(picked, felt.feel);
    speakUp(picked, feelingOf(world, picked), 2);
    if (voice.size > CREATURE_CAPACITY) voice.forget((entity) => creatures.has(entity));
  };

  let catchingUp = false;
  const loop = new SimulationLoop(
    FIXED_DT,
    { step, render },
    {
      getSpeed: () => {
        const state = store.getState();
        // Correndo atrás do tempo que passou sem você, quem anda é `comeBack`.
        return state.isRunning && !catchingUp ? state.speed : 0;
      },
    },
  );

  const mountCanvas = (container: HTMLElement): (() => void) => {
    const renderer = createRenderer({
      worldWidth: WORLD_CONFIG.width,
      worldHeight: WORLD_CONFIG.height,
    });
    let cancelled = false;

    // Os gestos da mão viram ações no mundo. Nenhum botão envolvido.
    renderer.onSelectedScreen((x, y, visible) => {
      cardAnchor.x = x;
      cardAnchor.y = y;
      cardAnchor.visible = visible;
    });

    renderer.setHandlers({
      onSelect: (id) => {
        // Tocar no jardim desfaz o grupo, e só. Quem está no painel fica: ela é
        // companhia, não um menu que se fecha clicando fora.
        if (id === null) {
          store.getState().dismissGroup();
          return;
        }
        // LARGAR EM CIMA DE ALGUÉM.
        //
        // Com a bola, o presente ou o ovo na mão, o clique é sempre "põe isso
        // aqui" — e o lugar mais natural para largar uma bola é justamente aos
        // pés de quem vai brincar com ela. Antes disso, a criatura interceptava
        // o clique e virava seleção: a mão tinha uma bola e o jardim não fazia
        // nada, que é exatamente a interface aparecendo onde não devia.
        const dropping = tool() === TOOL.ball || tool() === TOOL.gift || tool() === TOOL.egg;
        if (dropping) {
          const [dx, dy] = creaturePoint(id);
          dropAt(dx + 18, dy + 8);
          return;
        }

        // COMIDA: encostar a maçã na criatura é dar de comer. A fruta cai à
        // frente dela e quem decide comer é ela.
        if (tool() === TOOL.food && !isEgg(world, id)) {
          const [fx, fy] = creaturePoint(id);
          activeRenderer?.emit(
            // A recusa tem sinal próprio: virar a cara não é o mesmo que o
            // jardim estar cheio. Um coração partido seria melhor; por ora, a
            // raiva diz "não" sem dizer "deu erro".
            ((r) => {
              if (r === 'given') did(world, 'feed');
              return r === 'given' ? 'star' : r === 'refused' ? 'anger' : 'question';
            })(feedCreature(world, id)),
            fx,
            fy - 14,
          );
          return;
        }

        const leaf = tool();
        if (isRemedy(leaf) && !isEgg(world, id)) {
          medicate(id, leaf);
          return;
        }

        // CARINHO, num toque só: cócegas. Segurar é afago; encostar e tirar é isto.
        if (tool() === TOOL.heart && !isEgg(world, id)) {
          const how = tickle(world, id);
          if (how === 'refused') {
            signal('question', id);
            speakUp(id, 'afraid');
          } else if (how === 'enough') {
            signal('anger', id);
            note(id, 'chega de cócegas');
            speakUp(id, 'angry');
          } else if (how) {
            signal('heart', id);
            if (how !== 'laughs') note(id, `isso: ${how.text}`);
          }
          return;
        }

        // ENSINO: apontar uma criatura é dizer "amigo" para quem estiver
        // olhando — inclusive para ela mesma.
        if (tool() === TOOL.book && !isEgg(world, id)) {
          nameThing(world, ...creaturePoint(id), WORD.friend);
          const spot = world.store(Transform).get(id);
          if (spot) pronounce(WORD.friend, spot.x - 14, spot.y - 14);
          return;
        }

        // O PRIMEIRO ovo nasce no toque.
        //
        // Enquanto não há nenhuma criatura viva, o jardim inteiro é uma casca
        // no chão — e pedir cinquenta segundos de mão parada antes que qualquer
        // coisa aconteça é cobrar paciência de quem ainda não conhece ninguém
        // ali dentro. Do segundo ovo em diante, quando já há gente no jardim e
        // já existe motivo para esperar, volta a valer o calor da mão.
        if (isEgg(world, id) && world.store(Creature).size === 0) {
          hatchNow(world, id);
          signal('star', id);
          speakUp(id, 'born', 0);
        }
        if (store.getState().followId !== null) store.getState().setFollowId(id);
        store.getState().setSelectedId(id);
        groupTimer = GROUP_SECONDS;
        speakUp(id, feelingOf(world, id, true));
        pushSelected();
      },
      onTapItem: (id) => tapTrasgo(id) || tapHerb(id) || tapMachine(id),
      onGrab: (itemId) => {
        // Arrancar com força é colher do mesmo jeito: o pé fica.
        if (tapHerb(itemId)) return;
        if (grabTrasgo(world, itemId)) return;
        const spotted = world.store(Transform).get(itemId);
        if (spotted && grabMachine(world, itemId)) {
          machineHome = { x: spotted.x, y: spotted.y };
          sounds.effect('pick');
          return;
        }
        grabItem(world, itemId);
        sounds.effect('pick');
        // Arrancar uma pedra da roda é abrir a roda, e quem está dentro viu a sua mão.
        const spot = world.store(Transform).get(itemId);
        if (spot && world.store(ItemComponent).get(itemId)?.kind === 'boulder') {
          openedBy(world, spot.x, spot.y);
          makeNoise(world, 'scrape', spot.x, spot.y);
        }
      },
      onDragHeld: (itemId, x, y) => {
        if (world.store(Herb).has(itemId)) return;
        if (world.store(Trasgo).has(itemId)) {
          const was = world.store(Trasgo).get(itemId)!.doing;
          if (was === 'held' && !moveTrasgo(world, itemId, x, y)) {
            activeRenderer?.say({ text: 'ai! ele te mordeu', tone: 'god', life: 1.6 }, x, y - 26);
          }
          return;
        }
        if (world.store(Machine).has(itemId)) moveMachine(world, itemId, x, y);
        else moveHeldItem(world, itemId, x, y);
      },
      onRelease: (itemId, x, y, vx, vy) => {
        if (world.store(Herb).has(itemId)) return;
        if (world.store(Trasgo).has(itemId)) return dropTrasgo(world, itemId);
        if (world.store(Machine).has(itemId)) {
          const reply = dropMachine(world, itemId, machineHome);
          if (reply === 'placed') return;
          activeRenderer?.say({ text: WHY_NOT[reply], tone: 'god', life: 1.4 }, x, y - 12);
          return;
        }
        // Uma semente pousada com cuidado numa casa vazia vira muda. Atirada,
        // continua sendo semente rolando pelo chão — e semente no chão chama
        // pássaro. O mesmo objeto, dois destinos, decididos pelo gesto.
        if (plantSeed(world, itemId, x, y, Math.hypot(vx, vy))) {
          renderer.setScenery(scenery);
          activeRenderer?.emit('star', x, y - 12);
          // Quem viu você enterrar a semente aprendeu a enterrar sementes.
          showHow(world, CRAFT.plant, x, y, -1);
          return;
        }
        // Sementes largadas no chão chamam os pássaros.
        if (world.store(ItemComponent).get(itemId)?.kind === 'seed') attractBirds(world, x, y);
        const drop = releaseItem(world, itemId, vx, vy);
        if (world.store(ItemComponent).get(itemId)?.kind === 'boulder') {
          makeNoise(world, 'thud', x, y, 0.6);
        } else sounds.effect('put');
        // Arrumar uma pilha ou esconder algo tem retorno visual imediato: é
        // assim que o jogador descobre que pode fazer isso.
        if (drop.stacked > 0) activeRenderer?.emit('star', x, y - 12);
        else if (drop.hidden) activeRenderer?.emit('question', x, y - 12);
        // Enfeitar um canto torna o lugar agradável: quem estava por perto
        // passa a lembrar bem dali e volta com mais frequência.
        rememberPleasantPlace(world, x, y, 120);
      },
      onPet: (creatureId, dt) => {
        // A mão parada sobre um ovo o esquenta, e ele rompe mais cedo. É a
        // primeira coisa que o jogador pode fazer por uma criatura — antes
        // mesmo de ela existir —, e quem chocou o ovo ganha o afeto de quem
        // saiu dele.
        if (isEgg(world, creatureId)) {
          warmEgg(world, creatureId, dt);
          signal('heart', creatureId);
          return;
        }

        // BANHO: a esponja na mão transforma o mesmo gesto em esfregar. A
        // espuma sai enquanto a sujeira sai, e quem tem medo não deixa
        // encostar.
        if (tool() === TOOL.bath) {
          // Um sinal por resposta; quem dá o ritmo é o `signal`, não um sorteio
          // por quadro. A espuma é o que diz "está saindo", a interrogação é
          // "ela não deixa" e a estrela é "já está limpa" — três respostas
          // diferentes para três coisas diferentes.
          const reply = scrub(world, creatureId, dt);
          if (reply === 'scrubbing') signal('bubble', creatureId);
          else if (reply === 'refused') signal('question', creatureId);
          else signal('star', creatureId);
          return;
        }

        // ENSINO: o livro em cima da criatura diz o nome dela — "amigo".
        if (tool() === TOOL.book) return;
        if (petCreature(world, creatureId, dt) === 'accepted') {
          signal('heart', creatureId);
          speakUp(creatureId, 'purr', 1.1);
        }
      },
      onPetRemembered: (creatureId) => {
        rememberPetting(world, creatureId);
        signal('star', creatureId);
        // Carinho logo depois de uma coisa diz "isso". É assim que se ensina.
        const lesson = judge(world, creatureId, 1);
        if (lesson) did(world, 'praise');
        if (lesson) note(creatureId, `aprendeu: ${lesson.text} é bom`);
        // Derretida de carinho, ela está olhando para você — e é a única hora
        // em que "você" é uma palavra que ela pode aprender por associação:
        // a coisa nomeada está bem ali, encostada nela.
        showAndTell(world, creatureId, WORD.player);
        speakUp(creatureId, 'happy');
        pushSelected();
      },
      // O COLO. A criatura sai do chão e atravessa o jardim na mão do jogador
      // — a única maneira de TIRAR um bicho de onde ele se meteu, e a mais
      // íntima de todas as interações: quem confia se aninha, quem não confia
      // se debate, e largar depressa é atirar.
      onLiftCreature: (creatureId) => {
        if (isEgg(world, creatureId)) return;
        if (liftCreature(world, creatureId)) {
          signal('question', creatureId);
          speakUp(creatureId, feelingOf(world, creatureId, true) === 'afraid' ? 'afraid' : 'ask');
        }
      },
      onCarryCreature: (creatureId, x, y) => moveCarried(world, creatureId, x, y),
      onDropCreature: (creatureId, _x, _y, vx, vy) => {
        dropCreature(world, creatureId, vx, vy);
        signal(Math.hypot(vx, vy) >= 320 ? 'anger' : 'heart', creatureId);
        pushSelected();
      },
      onRough: (creatureId, speed, dirX, dirY) => {
        roughGesture(world, creatureId, speed, dirX, dirY);
        const lesson = judge(world, creatureId, -1);
        if (lesson) note(creatureId, `aprendeu: ${lesson.text} é ruim`);
        signal('anger', creatureId);
        speakUp(creatureId, 'afraid', 0.3);
        pushSelected();
      },
      onCall: (creatureId) => {
        callAttention(world, creatureId);
        signal('question', creatureId);
        speakUp(creatureId, 'ask');
      },
      onObserve: (creatureId) => observeCreature(world, creatureId),
      onOffer: (itemId, creatureId) => {
        if (offerItem(world, itemId, creatureId)) {
          did(world, 'feed');
          signal('heart', creatureId);
          pushSelected();
        }
        // A oferta é também uma aula: a fruta na frente do nariz e o nome dela.
        nameIt(itemId, creatureId);
      },
      onHandMove: (x, y, inside) => {
        setHandPresence(world, x, y, inside);
        world.getResource(PlayerResource).menace = isDeed(tool());
      },

      // Mexer no cenário tem consequência: cai fruta, insetos voam, e as
      // criaturas curiosas vêm ver o que aconteceu.
      onPokeScenery: (kind, index) => {
        const piece = scenery[index];

        // COMIDA: sacudir a árvore com a maçã na mão derruba uma fruta de
        // verdade — é assim que o jogador alimenta sem nenhum menu.
        if (tool() === TOOL.food && piece) {
          const fruit = shakeFruitFrom(world, piece);
          activeRenderer?.shakeTreeAt(index);
          if (fruit >= 0) {
            activeRenderer?.emit('star', piece.x, piece.y - 20);
            showHow(world, CRAFT.knock, piece.x, piece.y, -1);
          } else activeRenderer?.emit('question', piece.x, piece.y - 20);
          return;
        }

        // A bola largada debaixo da árvore cai debaixo da árvore, e não sacode
        // a árvore: quem tem uma bola na mão está largando uma bola.
        if (piece && dropAt(piece.x, piece.y + 14)) return;

        // ENSINO: apontar uma árvore ou uma pedra é dizer o nome dela.
        if (tool() === TOOL.book && piece) {
          const named = wordForSpot(world, piece.x, piece.y, false);
          if (named) {
            const heard = nameThing(world, named.x, named.y, named.word);
            pronounce(named.word, piece.x, piece.y - 26);
            if (heard === 0) activeRenderer?.emit('question', piece.x, piece.y - 20);
          }
          return;
        }

        if (kind === 'tree') {
          const spot = shakeTree(world, index);
          if (spot.kind !== 'none') {
            activeRenderer?.shakeTreeAt(index);
            activeRenderer?.emit('star', spot.x, spot.y - 30);
          }
        } else if (kind === 'rock') {
          const spot = turnRock(world, index);
          if (spot.kind !== 'none') activeRenderer?.emit('question', spot.x, spot.y - 14);
        } else if (kind === 'computer') {
          // Tocar na máquina é sentar na frente dela.
          desk.sitDown();
        } else {
          pokeProps(world, 0, 0);
        }
      },
      // Arrastar o jardim: árvore e pedra saem do chão e pousam noutra casa.
      onGrabScenery: (index) => {
        // O chão em volta treme quando aquilo se solta da terra.
        const piece = scenery[index];
        if (piece) swayPropsNear(props, piece.x, piece.y, 44);
      },
      // Enquanto está no ar, quem cuida da peça é o renderer: para o mundo ela
      // continua exatamente onde estava até ser largada.
      onDragScenery: () => {},
      onDropScenery: (index, x, y) => {
        const drop = dropScenery(world, index, x, y);
        // Sempre redesenha: mesmo recusada, a peça precisa voltar ao chão.
        renderer.setScenery(scenery);
        if (drop.kind === 'moved') {
          activeRenderer?.emit('star', drop.x, drop.y - 14);
          rememberPleasantPlace(world, drop.x, drop.y, 120);
        } else if (drop.kind !== 'none') {
          // Água ou casa ocupada: a peça volta, e o sinal diz por quê.
          activeRenderer?.emit('question', drop.x, drop.y - 14);
        }
      },
      onPokeGround: (x, y) => {
        // O chão é onde as coisas nascem. Cada ferramenta larga a sua, e o
        // mundo responde na hora — sem diálogo, sem confirmação, sem janela.
        if (dropAt(x, y)) return;
        if (tool() === TOOL.book) {
          const named = wordForSpot(world, x, y, false);
          if (named) {
            nameThing(world, named.x, named.y, named.word);
            pronounce(named.word, named.x, named.y - 20);
          }
          return;
        }
        pokeProps(world, x, y);
      },
      // --- Comando de grupo -------------------------------------------
      // O retângulo em si é desenho puro; a simulação só recebe o resultado.
      onMarquee: () => {},
      onMarqueeEnd: (x1, y1, x2, y2) => {
        const dentro = renderer.creaturesInBox(x1, y1, x2, y2);
        if (dentro.length > 0) {
          store.getState().setSelectedIds(dentro);
          groupTimer = GROUP_SECONDS;
          pushSelected();
        }
      },
      // O que há debaixo da mão decide a ordem: fruta é "coma aquilo", água é
      // "beba ali", árvore é "sacuda", chão é "vá até lá". Um comando só — e a
      // etiqueta da mão já disse qual seria.
      onOrder: () => {
        const who = underCommand();
        if (who.length === 0) return;
        groupTimer = GROUP_SECONDS;
        const under = renderer.underHand();
        command(who, (id) => errandAt(world, under, id));
      },
      onPokeWater: (x, y) => {
        if (isMachine(tool()) && dropAt(x, y)) return;
        if (tool() === TOOL.book) {
          const named = wordForSpot(world, x, y, true);
          if (named) {
            nameThing(world, named.x, named.y, named.word);
            pronounce(named.word, x, y - 12);
          }
          return;
        }
        touchWater(world, x, y);
        activeRenderer?.ripple(x, y);
      },
    });

    // Só a mão e a comida levantam coisas do chão. Com a esponja, o livro ou o
    // ovo, apertar em cima de uma fruta não a arranca do mundo.
    renderer.setGrabTest(() => tool() === TOOL.hand || tool() === TOOL.food);
    // E mandar é gesto de mão vazia: com a bola, o presente ou o ovo na mão, o
    // toque no chão é aquilo, não uma ordem.
    renderer.setOrderTest(() => tool() === TOOL.hand);
    // O QUE ESTÁ NA SUA MÃO, DENTRO DO JARDIM.
    //
    // A ordem do cinto é a mesma do atlas de ícones — comida 0, bola 1,
    // esponja 2... —, então a ferramenta É o índice do desenho. A mão nua
    // (-1) continua sendo a mãozinha animada de sempre.
    // Os poderes vêm depois dos ícones do cinto, na mesma folha.
    renderer.setToolIcon(() => {
      const held = tool();
      if (held === TOOL.hand) return -1;
      // Poderes, gestos, máquinas e folhas vêm depois dos ícones do cinto, na mesma ordem.
      return held < TOOL_COUNT ? held : ICON_COUNT + (held - TOOL_COUNT);
    });
    renderer.setPowerTest(() => {
      const held = tool();
      return isPower(held) ? powerInfo(held) : isDeed(held) ? deedInfo(held) : null;
    });
    renderer.onPower((phase, x, y, target) => {
      (isDeed(tool()) ? heavy : god).handle(phase, x, y, target);
      // Soltar o dedo encerra o gesto das duas: a ferramenta pode ter mudado no meio.
      if (phase === 'up') (isDeed(tool()) ? god : heavy).handle(phase, x, y, target);
    });
    renderer.onFrameEvent(hearBody);
    // E só a mão nua machuca: esfregar com vontade não pode ser pancada.
    renderer.setRoughTest(() => tool() === TOOL.hand);

    void renderer.mount(container).then(() => {
      if (cancelled) return;
      renderer.setTerrain(
        terrain,
        WATER,
        world.rng.seed,
        (x, y) => biomeAt(biomes, x, y),
        terrain.born,
      );
      renderer.setScenery(scenery);
      renderer.setThingArt(modPictures(world));
      renderer.setProps(props);
      // O jogo abre OLHANDO para o primeiro ovo. Sem isto ele nasce em algum
      // canto de um jardim de novecentos por novecentos, e o jogador começa a
      // partida procurando o próprio jogo.
      forEachEgg(world, (_id, _progress, x, y) => renderer.lookAt(x, y));
      // Quem passeia pelo jardim parou de seguir alguém.
      renderer.onCameraMoved(() => {
        if (store.getState().followId !== null) store.getState().setFollowId(null);
      });
      activeRenderer = renderer;
      lastGraves = '';
      miniature = renderer.miniature(MAP_WIDTH);
      store.getState().setMap(miniature);
      welcome();
    });

    if (!loop.isRunning) loop.start();

    return () => {
      cancelled = true;
      if (activeRenderer === renderer) activeRenderer = null;
      renderer.destroy();
    };
  };

  // Controles invisíveis: existem para quem procurar, sem ocupar a tela.
  // Espaço pausa, + e − mudam a velocidade.
  // A música começa junto com o jogo. Se o navegador barrar o áudio — e ele
  // barra, enquanto ninguém tocou na página —, ela entra sozinha no primeiro
  // clique. O jogador nunca precisa apertar "tocar".
  const music = createMusic();
  music.start();
  const toggleSound = (): void => {
    const muted = music.toggleMute();
    sounds.setMuted(muted);
    store.getState().setMuted(muted);
  };

  /** Ir até alguém: a câmera chega, o painel abre, e ninguém recebe ordem. */
  const visit = (id: number): void => {
    const spot = world.store(Transform).get(id);
    if (!spot) return;
    const state = store.getState();
    state.setSelectedId(id);
    state.dismissGroup();
    state.setFollowId(id);
    activeRenderer?.lookAt(spot.x, spot.y);
    speakUp(id, feelingOf(world, id, true));
    pushSelected();
  };

  /**
   * A VOLTA.
   *
   * Quem abre um jardim que já conhece não deve cair num gramado qualquer: cai
   * em frente a quem mais gosta dele. Se fazia tempo, ela nota — e isso fica no
   * livro, porque para ela foi um acontecimento.
   */
  let welcomed = away === null;
  const welcome = (): void => {
    if (welcomed || away === null) return;
    welcomed = true;
    if (!comeBack(away)) receive(away);
  };
  /** Quem mais gosta de você nota, e é até ela que a câmera vai. */
  const receive = (gone: number): void => {
    const host = fondestOf(world);
    if (!host) return;
    if (host.fondness < FOND || gone < MISSED_YOU) {
      const spot = world.store(Transform).get(host.id);
      if (spot) activeRenderer?.lookAt(spot.x, spot.y);
      return;
    }
    chronicle(
      world,
      'volta',
      `Você voltou depois de ${timeAway(gone)}. ${host.name} notou primeiro`,
    );
    visit(host.id);
    callAttention(world, host.id);
    signal('heart', host.id);
  };

  /** De quanto tempo de tela cada quadro abre mão, e a espera que ninguém deveria passar. */
  const SLICE = 24;
  const LONGEST_WAIT = 9000;
  let goneFor = 0;
  /**
   * O jardim vive o que viveu sem você, e conta. `false` se não havia o que viver: você
   * mal saiu, deixou tudo parado, ou ainda não há ninguém.
   */
  const comeBack = (gone: number): boolean => {
    const seconds = livedAlone(gone);
    const state = store.getState();
    const nobody = world.store(Creature).size === 0 || state.beginning !== null;
    if (seconds === 0 || nobody || catchingUp || !state.isRunning || archive?.visiting) {
      return false;
    }
    catchingUp = true;
    goneFor = gone;
    const life = liveAlone({ world, scheduler }, seconds);
    const started = performance.now();
    const turn = (): void => {
      let done = life.advance(SLICE);
      if (done < 1 && performance.now() - started > LONGEST_WAIT) {
        life.stop();
        done = 1;
      }
      if (done < 1) {
        store.getState().setComeback({ phase: 'passing', gone: timeAway(gone), done });
        requestAnimationFrame(turn);
        return;
      }
      activeRenderer?.setScenery(scenery);
      activeRenderer?.syncProps(props);
      const host = fondestOf(world);
      store.getState().setComeback({
        phase: 'told',
        gone: timeAway(gone),
        lived: timeAway(life.lived),
        news: life.news(),
        host: host && host.fondness >= FOND ? host.name : null,
      });
      keepNow();
    };
    store.getState().setComeback({ phase: 'passing', gone: timeAway(gone), done: 0 });
    requestAnimationFrame(turn);
    return true;
  };
  const closeReturn = (id?: number): void => {
    if (store.getState().comeback?.phase !== 'told') return;
    store.getState().setComeback(null);
    catchingUp = false;
    if (id !== undefined && world.store(Creature).has(id)) visit(id);
    else receive(goneFor);
  };

  /** A lista da estante vai para o livro quando alguém abre aquele capítulo. */
  const pushGardens = async (): Promise<void> => {
    if (!archive) {
      store.getState().setGardens(null);
      return;
    }
    await archive.keep();
    const covers = await archive.list();
    store
      .getState()
      .setGardens(covers.map((cover) => ({ ...cover, current: cover.id === archive.current })));
  };
  const keepNow = (): void => void archive?.keep();
  // E já na chegada, para a primeira visita ter para onde voltar.
  keepNow();
  const keepTimer = window.setInterval(keepNow, KEEP_EVERY);
  // Fechar a aba no celular não avisa: quem avisa é ela ter saído de vista.
  let leftAt = 0;
  const onHide = (): void => {
    if (document.visibilityState === 'hidden') {
      keepNow();
      leftAt = Date.now();
    } else if (leftAt > 0) {
      // A aba esquecida no fundo também é uma ausência.
      comeBack((Date.now() - leftAt) / 1000);
      leftAt = 0;
    }
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', keepNow);
  store.getState().setVisiting(archive?.visiting ?? false);

  store.getState().setActions({
    closeReturn,
    select: visit,
    release: clearSelection,
    rename: (id, name) => {
      const done = renameCreature(world, id, name);
      if (done) speakUp(id, 'happy');
      // Um nome não espera o próximo minuto: é a única coisa do jardim que é sua.
      if (done) keepNow();
      pushSelected();
      return done;
    },
    follow: (id) => store.getState().setFollowId(id),
    call: (id) => {
      if (isEgg(world, id)) return;
      callAttention(world, id);
      signal('question', id);
      speakUp(id, feelingOf(world, id, true));
      pushSelected();
    },
    goTo: (x, y) => {
      store.getState().setFollowId(null);
      activeRenderer?.lookAt(x, y);
    },
    toggleSound,
    listGardens: () => void pushGardens(),
    openGarden: (id) => void archive?.open(id),
    plantGarden: () => void archive?.plant(),
    forgetGarden: (id) => void archive?.forget(id).then(pushGardens),
    readLife: (reading) => {
      store.getState().setAlbum({ reading });
      if (reading !== null) store.getState().setBookOpen(true);
      pushAlbum();
    },
    openLab,
    takeSample: (id) => {
      const reply = takeSample(world, id);
      if (reply === 'taken') sounds.effect('pluck');
      pushLab();
      return reply;
    },
    dropSample: (id) => {
      dropSample(world, id);
      pushLab();
    },
    readMixture: (a, b, recipe) => readMixture(world, a, b, recipe),
    mix: (a, b, recipe) => {
      const [x, y] = activeRenderer?.center() ?? [world.config.width / 2, world.config.height / 2];
      const { reply, egg } = mixSamples(world, a, b, recipe, x, y);
      if (reply !== 'placed') {
        pushLab();
        return reply;
      }
      // O ovo está no jardim: é para lá que se olha.
      openLab(false);
      const spot = world.store(Transform).get(egg);
      if (spot) activeRenderer?.emit('star', spot.x, spot.y - 10);
      visit(egg);
      return reply;
    },
    openMods: (open) => store.getState().setMods(open ? readMods(world) : null),
    addMod: (pack) => {
      const reply = addMod(world, pack);
      showMods();
      return reply;
    },
    setMod: (id, on) => {
      setMod(world, id, on);
      showMods();
    },
    removeMod: (id) => {
      removeMod(world, id);
      showMods();
    },
    placeModThing: (variant) => {
      const [x, y] = activeRenderer?.center() ?? [world.config.width / 2, world.config.height / 2];
      const reply = placeModThing(world, variant, x, y);
      if (reply === 'placed') sounds.effect('pluck');
      showMods();
      return reply;
    },
    openMail,
    knock: (code) => openMail(true, undefined, code),
    nameGarden: (text) => {
      nameGarden(world, text);
      refreshMail();
    },
    issuePassport: (id) => issuePassport(world, id),
    sendAway: (id) => {
      const spot = world.store(Transform).get(id);
      const at = spot && { ...spot };
      const sent = sendAway(world, id);
      if (sent.reply !== 'left') return sent;
      if (at) activeRenderer?.emit('star', at.x, at.y - 10);
      if (store.getState().selectedId === id) clearSelection();
      pushAlbum();
      refreshMail();
      // Ela agora só existe no link e aqui: isto não espera o próximo minuto.
      keepNow();
      return sent;
    },
    readPassport: (code) => readPassport(world, code),
    welcome: (code) => {
      const [x, y] = activeRenderer?.center() ?? [world.config.width / 2, world.config.height / 2];
      const { reply, entity } = letIn(world, code, x, y);
      if (reply !== 'welcome') return reply;
      openMail(false);
      const spot = world.store(Transform).get(entity);
      if (spot) activeRenderer?.emit('star', spot.x, spot.y - 10);
      visit(entity);
      keepNow();
      return reply;
    },
    keepHair: (code) => keepHair(world, code),
    readFinds: () => {
      markFindsRead(world);
      store.getState().setFresh(0);
    },
    guessWord: (form, meaning) => {
      const right = guessWord(world, form, meaning);
      store.getState().setLanguage(readLanguage(world));
      return right;
    },
    order: (key) => {
      const id = store.getState().selectedId;
      if (id !== null) command([id], (who) => panelErrand(world, who, key as PanelOrder));
    },
    pressKey: desk.pressKey,
    toggleScreen: desk.toggleScreen,
    openComputer: desk.sitDown,
    leaveComputer: desk.leaveComputer,
    renameWord: desk.renameWord,
    speak: desk.speak,
    openSpeech: desk.openSpeech,
    confirmNaming: (yes) => desk.confirmNaming(yes),
    christen: (id, name) => {
      const identity = world.store(Identity).get(id);
      if (!identity || name.trim() === '') return false;
      if (name.trim() !== identity.name && !renameCreature(world, id, name)) return false;
      // Batizada com o nome que já tinha também é batizada.
      const person = personOf(world, id);
      if (person) person.named = true;
      did(world, 'name');
      // Chamada pelo nome, ela sai.
      hatchNow(world, id);
      sounds.effect('unlock');
      chronicle(world, 'batismo', `Você deu o nome de ${identity.name} à primeira criatura`, true);
      keepNow();
      pushBeginning();
      return true;
    },
    skipBeginning: () => {
      endBeginning(world);
      pushBeginning();
    },
  });

  /**
   * AS SETAS PASSEIAM PELO JARDIM. São cinco lugares agora, e ir de um ao outro
   * arrastando com o botão do meio é coisa que ninguém descobre sozinho.
   */
  const held = new Set<string>();
  const steer = (): void => {
    const axis = (minus: string, plus: string): number =>
      (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);
    activeRenderer?.steer(axis('ArrowLeft', 'ArrowRight'), axis('ArrowUp', 'ArrowDown'));
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (held.delete(event.key)) steer();
  };
  // Trocar de aba com a seta apertada não pode deixar a câmera andando sozinha.
  const onBlur = (): void => {
    held.clear();
    steer();
  };
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  /** ESC larga uma coisa por vez: primeiro o que está na mão, depois quem está escolhida. */
  const onEscape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.target instanceof HTMLInputElement) return;
    const state = store.getState();
    if (desk.seated) {
      desk.leaveComputer();
      return;
    }
    if (
      state.tool === TOOL.hand &&
      state.selectedId !== null &&
      !state.bookOpen &&
      !state.lab &&
      !state.mail &&
      !state.mods
    )
      clearSelection();
  };
  // Na captura: antes de o cinto guardar a ferramenta, para não largar as duas de uma vez.
  window.addEventListener('keydown', onEscape, true);

  const visitNext = (step: number): void => {
    const ids: number[] = [];
    world.store(Creature).forEach((_tag, id) => {
      if (!isEgg(world, id)) ids.push(id);
    });
    if (ids.length === 0) return;
    ids.sort((a, b) => a - b);
    const at = ids.indexOf(store.getState().selectedId ?? -1);
    visit(ids[(at + step + ids.length) % ids.length] ?? ids[0]!);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const state = store.getState();
    // Quem está escrevendo um nome não está dando ordem ao jogo.
    if (event.target instanceof HTMLInputElement) return;
    if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      held.add(event.key);
      steer();
      return;
    }
    // N: a próxima. Com cinquenta bichos no mapa, procurar o vizinho com a câmera é
    // trabalho; passear por eles, uma tecla de cada vez, é visita.
    if (event.key === 'n' || event.key === 'N') {
      visitNext(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === 'm' || event.key === 'M') {
      toggleSound();
      return;
    }
    if (event.key === 'f' || event.key === 'F') {
      state.setFollowId(state.followId === null ? state.selectedId : null);
      return;
    }
    if (event.key === 'd' || event.key === 'D') {
      state.toggleDebug();
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      state.toggleRunning();
    }
    // As marchas são + e −. Os números são do cinto: um dia foram das duas
    // coisas, e pegar a esponja punha o jardim em 2×.
    const gear = SPEEDS.indexOf(state.speed);
    if (event.key === '+' || event.key === '=') state.setSpeed(SPEEDS[gear + 1] ?? state.speed);
    else if (event.key === '-' || event.key === '_')
      state.setSpeed(SPEEDS[gear - 1] ?? state.speed);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('hashchange', onLink);
  onLink();

  // Em desenvolvimento, o jardim fica ao alcance do console — e dos roteiros
  // que tiram retrato da tela. Na versão publicada isto não existe.
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__jardim = {
      world,
      store,
      step,
      renderer: () => activeRenderer,
    };
  }

  const root = createRoot(rootElement);
  root.render(createElement(StrictMode, null, createElement(App, { mountCanvas })));

  return {
    dispose(): void {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('hashchange', onLink);
      window.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', keepNow);
      document.removeEventListener('visibilitychange', onHide);
      window.clearInterval(keepTimer);
      music.dispose();
      sounds.dispose();
      loop.stop();
      root.unmount();
    },
  };
}
