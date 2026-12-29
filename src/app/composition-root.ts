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
} from '@world';
import { Creature, Egg, Emotions, Identity, Memory, Mind } from '@creatures';
import { TOOL, WORD, WORD_TEXT, subjects } from '@core';
import {
  callAttention,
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
  ORDER,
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
} from '@simulation';
import { createRenderer, type FeedbackKind, type Miniature, type Renderer } from '@rendering';
import { AmbientVoice, ambientKindFor } from './ambientSignals';
import { createMusic, createSoundscape, type VoiceFeeling } from '@audio';
import { feelingOf, throatOf } from './voices';
import { createConversation } from './conversation';
import { readLanguage } from './languageView';
import { FIXED_DT, WORLD_CONFIG, type Garden } from './garden';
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
/** Segundos que a tela fica acesa quando o jogador cutuca a máquina. */
const COMPUTER_FLASH = 4;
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

  /** Aquele objeto é uma fruta que dá para mandar comer? */
  const edible = (entity: number): boolean => {
    const item = world.store(ItemComponent).get(entity);
    return !!item && item.kind === 'fruit' && !item.held && item.carriedBy < 0;
  };

  /**
   * Em qual fruta o jogador clicou.
   *
   * A mira boa vem de fora: quem desenha a fruta sabe onde ela ESTÁ NA TELA e
   * já respondeu isso na hora do clique. A varredura por raio aqui embaixo é só
   * a rede de segurança para o dedo que passou de raspão pela fruta — sozinha
   * ela errava sempre, porque uma fruta é desenhada acima do seu ponto no chão
   * e o clique caía a trinta pixels de mundo do que se via.
   */
  const orderedFruit = (x: number, y: number, clicked: number | null): number => {
    if (clicked !== null && clicked >= 0 && edible(clicked)) return clicked;
    let best = -1;
    let bestDistance = 26;
    const transforms = world.store(Transform);
    world.store(ItemComponent).forEach((item, entity) => {
      if (item.kind !== 'fruit' || item.held || item.carriedBy >= 0) return;
      const spot = transforms.get(entity);
      if (!spot) return;
      const distance = Math.hypot(spot.x - x, spot.y - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = entity;
      }
    });
    return best;
  };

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

  /** Você dizendo o nome de uma coisa, com o balão em cima dela. */
  const pronounce = (word: number, x: number, y: number): void => {
    const text = WORD_TEXT[word];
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

  const step = (dt: number): void => {
    scheduler.update(world, dt);
    world.tick += 1;

    // O que foi dito neste tique vira bolha na tela. A simulação registrou
    // "fulana disse lidi vava"; quem transforma isso em imagem é esta camada.
    const said = world.getResource(SpeechResource);
    for (const utterance of said) converse(utterance);
    said.length = 0;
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
    });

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
      pushSelected();
      emitAmbientSignals();
      pushChronicle();
      pushMap();
      pushAncestry();
      hearThePlace();
    }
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
    if (!state.bookOpen) return;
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

    const mind = world.store(Mind).get(picked);
    const feel = world.store(Emotions).get(picked);
    if (!mind || !feel) return;

    const kind = ambientKindFor({
      intent: mind.intent,
      affection: mind.affection,
      attention: mind.attention,
      anger: feel.anger,
      happiness: feel.happiness,
    });
    if (!kind) return;
    // O relógio corre no tempo do MUNDO, e não em quadros: acelerado em trinta e
    // dois, o jardim que o jogador está olhando é o mesmo jardim.
    if (!voice.speak(picked, world.tick * FIXED_DT)) return;

    signal(kind, picked);
    speakUp(picked, feelingOf(world, picked), 2);
    if (voice.size > CREATURE_CAPACITY) voice.forget((entity) => creatures.has(entity));
  };

  const loop = new SimulationLoop(
    FIXED_DT,
    { step, render },
    {
      getSpeed: () => {
        const state = store.getState();
        return state.isRunning ? state.speed : 0;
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
            ((r) => (r === 'given' ? 'star' : r === 'refused' ? 'anger' : 'question'))(
              feedCreature(world, id),
            ),
            fx,
            fy - 14,
          );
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
      onGrab: (itemId) => grabItem(world, itemId),
      onDragHeld: (itemId, x, y) => moveHeldItem(world, itemId, x, y),
      onRelease: (itemId, x, y, vx, vy) => {
        // Uma semente pousada com cuidado numa casa vazia vira muda. Atirada,
        // continua sendo semente rolando pelo chão — e semente no chão chama
        // pássaro. O mesmo objeto, dois destinos, decididos pelo gesto.
        if (plantSeed(world, itemId, x, y, Math.hypot(vx, vy))) {
          renderer.setScenery(scenery);
          activeRenderer?.emit('star', x, y - 12);
          return;
        }
        // Sementes largadas no chão chamam os pássaros.
        if (world.store(ItemComponent).get(itemId)?.kind === 'seed') attractBirds(world, x, y);
        const drop = releaseItem(world, itemId, vx, vy);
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
          signal('heart', creatureId);
          pushSelected();
        }
        // A oferta é também uma aula: a fruta na frente do nariz e o nome dela.
        nameIt(itemId, creatureId);
      },
      onHandMove: (x, y, inside) => setHandPresence(world, x, y, inside),

      // Mexer no cenário tem consequência: cai fruta, insetos voam, e as
      // criaturas curiosas vêm ver o que aconteceu.
      onPokeScenery: (kind, index) => {
        const piece = scenery[index];

        // COMIDA: sacudir a árvore com a maçã na mão derruba uma fruta de
        // verdade — é assim que o jogador alimenta sem nenhum menu.
        if (tool() === TOOL.food && piece) {
          const fruit = shakeFruitFrom(world, piece);
          activeRenderer?.shakeTreeAt(index);
          if (fruit >= 0) activeRenderer?.emit('star', piece.x, piece.y - 20);
          else activeRenderer?.emit('question', piece.x, piece.y - 20);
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
          // Cutucar a máquina acende a tela e passa para a próxima palavra.
          // É como o jogador descobre para que ela serve: ninguém explica.
          const machine = scenery[index];
          if (machine) {
            machine.word = (machine.word + 1) % WORD_TEXT.length;
            machine.wordTimer = COMPUTER_FLASH;
            activeRenderer?.emit('star', machine.x, machine.y - 40);
          }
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
      onOrder: (x, y, alvo) => {
        const grupo = store.getState().selectedIds;
        if (grupo.length === 0) return;
        groupTimer = GROUP_SECONDS;

        // O que há no ponto decide a ordem: fruta é "coma aquilo", água é
        // "beba ali", o computador é "vá aprender", chão é "vá até lá". Um
        // comando só, quatro significados — como num jogo de estratégia, e sem
        // nenhum menu.
        const fruta = orderedFruit(x, y, alvo.item);
        const maquina =
          alvo.scenery?.kind === 'computer' ? (scenery[alvo.scenery.index] ?? null) : null;
        const naAgua = isWaterAt(terrain, x, y);
        const kind = maquina
          ? ORDER.learn
          : fruta >= 0
            ? ORDER.eat
            : naAgua
              ? ORDER.drink
              : ORDER.move;

        // Diante da tela, não em cima dela: quem estuda fica na casa da frente.
        const destinoX = maquina ? maquina.x : x;
        const destinoY = maquina ? maquina.y + 26 : y;

        let obedeceram = 0;
        for (const id of grupo) {
          // Espalha o destino: um grupo inteiro mirando o mesmo pixel vira
          // um empilhamento, e eles se empurram sem chegar nunca.
          const spread = grupo.length > 1 ? 16 + grupo.length * 2 : 0;
          const angle = (obedeceram / Math.max(1, grupo.length)) * Math.PI * 2;
          const alvoX = destinoX + Math.cos(angle) * spread;
          const alvoY = destinoY + Math.sin(angle) * spread;
          const reply = issueOrder(world, id, kind, alvoX, alvoY, fruta);
          if (reply === 'accepted') obedeceram += 1;
          else if (reply === 'refused') signal('question', id);
        }
        if (obedeceram > 0) activeRenderer?.emit('star', destinoX, destinoY - 8);
      },
      onPokeWater: (x, y) => {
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
    renderer.setToolIcon(() => (tool() === TOOL.hand ? -1 : tool()));
    // E só a mão nua machuca: esfregar com vontade não pode ser pancada.
    renderer.setRoughTest(() => tool() === TOOL.hand);

    void renderer.mount(container).then(() => {
      if (cancelled) return;
      renderer.setTerrain(terrain, WATER, world.rng.seed, (x, y) => biomeAt(biomes, x, y));
      renderer.setScenery(scenery);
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
    let fondest = -1;
    let fondness = -Infinity;
    world.store(Creature).forEach((_tag, id) => {
      const feeling = world.store(Memory).get(id)?.valenceOf(subjects.player()) ?? 0;
      if (feeling > fondness) {
        fondness = feeling;
        fondest = id;
      }
    });
    if (fondest < 0) return;
    if (fondness < FOND || away < MISSED_YOU) {
      const spot = world.store(Transform).get(fondest);
      if (spot) activeRenderer?.lookAt(spot.x, spot.y);
      return;
    }
    const name = world.store(Identity).get(fondest)?.name ?? 'Alguém';
    chronicle(world, 'volta', `Você voltou depois de ${timeAway(away)}. ${name} notou primeiro`);
    visit(fondest);
    callAttention(world, fondest);
    signal('heart', fondest);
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
  const onHide = (): void => {
    if (document.visibilityState === 'hidden') keepNow();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', keepNow);
  store.getState().setVisiting(archive?.visiting ?? false);

  store.getState().setActions({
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
    guessWord: (form, meaning) => {
      const right = guessWord(world, form, meaning);
      store.getState().setLanguage(readLanguage(world));
      return right;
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
