import { Application, Container, Graphics, Matrix, Sprite, Text, Texture } from 'pixi.js';
import {
  ANCESTRAL_LOOK,
  BIOME,
  BUSH,
  HERB_H,
  TRASGO_H,
  type TieSign,
  MACHINE_H,
  MACHINE_W,
  EGG_CRACK_AT,
  eggFrameAt,
  INTENT_NAMES,
  type ModPicture,
  MOOD,
  ROCK,
  TILE,
  TREE,
  pictogram,
  clamp,
  createRng,
  lerp,
  tileCenterX,
  tileCenterY,
  tileColOf,
  tileCols,
  tileRowOf,
  tileRows,
} from '@core';
import type { CreatureRenderBuffer, RenderBuffer, TileGrid } from '@engine';
import { makeThingTexture } from './textures/things';
import { FACING, headingOf, type Heading } from './textures/tintimSheet';
import { AnimationController } from './anim/AnimationController';
import { loadClipCatalog, type ClipCatalog } from './anim/clipCatalog';
import { faceOfMood } from './creature/clipFaces';
import { DRESSED_ANCHOR_X, DRESSED_ANCHOR_Y, EGG_ANCHOR_Y, Wardrobe } from './creature/wardrobe';
import { SpeechBubbles, type Speech } from './speechBubbles';
import { PRIORITY, PROP_IN_THE_WORLD, clipFps, type CreatureSignals } from './anim/states';
import { loadTerrainArt } from './textures/terrainSheet';
import {
  makeDustTexture,
  makePictureTexture,
  makeResourceTextures,
  makeSceneryTextures,
} from './textures/world';
import {
  GROUND_PIXEL,
  createGroundPainter,
  type GroundPainter,
  type GroundPatch,
} from './ground/paintGround';
import { PowerFx, type Burst, type ForcesView } from './effects/powerFx';
import { Mist } from './effects/mist';
import {
  Standing,
  type BeastView,
  type HerbSprite,
  type TrasgoSprite,
  type MachineView,
} from './effects/standing';
import { TieMarks } from './effects/tieMarks';
import { HERB_PIXEL, herbTextures } from './textures/herbs';
import { TRASGO_PIXEL } from './textures/trasgo';
import { MACHINE_PIXEL, machineTextures } from './textures/machines';
import { bodyMotion } from './creature/motion';
import { paintCloud, paintSkyBands } from './ground/paintSky';
import { FLORA_PIXEL, paintBushes, paintRocks, paintTrees } from './flora/paintFlora';
import { paintAir, paintDetails } from './flora/paintDetails';
import { paintGrave } from './flora/paintGrave';
import { footOf, rasterTexture } from './pixel/rasterTexture';
import type { Raster } from './creature/pose';
import { loadBallTextures, loadIconTextures, makePowerTextures } from './textures/toolIcons';
import { makeFeedbackTextures, type FeedbackKind } from './textures/feedback';
import { makeHandTextures, type HandState } from './textures/hand';
import { makeAmbientTextures, makeRainTextures } from './textures/ambient';
import { makePropTextures } from './textures/props';
import { GestureRecognizer, type GestureHandlers } from './gestures';
import { ISO_MATRIX, ISO_SQUASH, isoDepth, isoX, isoY, unIso } from './iso';

export interface RendererOptions {
  worldWidth: number;
  worldHeight: number;
}

export interface FrameInput {
  plants: RenderBuffer;
  items: RenderBuffer;
  creatures: CreatureRenderBuffer;
  alpha: number;
  selectedId: number | null;
  /** Todo o grupo selecionado: cada um ganha seu anel no chão. */
  selectedIds: readonly number[];
  followId: number | null;
  /** Ids dos itens, na mesma ordem do buffer `items` (para o hit-test). */
  itemIds: Int32Array;
  /** Bichinhos de ambiente (borboletas, abelhas, pássaros). */
  ambient: readonly AmbientView[];
  /** 0 = tempo bom, 1 = chuva forte. */
  rain: number;
  puddles: ReadonlyArray<{ x: number; y: number; life: number }>;
  /** 0..1 — arco-íris que aparece depois da chuva. */
  rainbow: number;
  /** 0 = dia pleno, 1 = noite fechada. */
  darkness: number;
  /** O que você soltou no jardim e ainda está lá. */
  forces: ForcesView;
  /** A fera, se houver uma solta. */
  beast?: BeastView | null;
  /** As máquinas de pé no jardim. */
  machines?: readonly MachineView[];
  /** Os pés de erva. */
  herbs?: readonly HerbSprite[];
  /** Quem importa para a escolhida, e como. */
  marks?: ReadonlyArray<{ id: number; mark: TieSign }>;
  /** O outro povo, e a toca dele. */
  trasgos?: readonly TrasgoSprite[];
  burrow?: { x: number; y: number; egg: boolean } | null;
  /** Por bioma, o quanto a névoa já saiu; sem isto não há névoa. */
  lifted?: readonly number[] | undefined;
  /** A palavra que o computador mostra, do jeito que se diz neste jardim. */
  screenText?: string;
  /** Aqui também não pode haver copa na frente: você está usando a máquina. */
  clear?: { x: number; y: number } | undefined;
}

/** O que está debaixo da mão, do jeito que se vê na tela. */
export interface UnderHand {
  kind:
    'nothing' | 'creature' | 'item' | 'tree' | 'rock' | 'bush' | 'computer' | 'water' | 'ground';
  /** A criatura, o objeto, ou o índice da peça de cenário; -1 no chão. */
  id: number;
  x: number;
  y: number;
}

/** Como a mão se comporta com um PODER nela. */
export interface PowerAim {
  radius: number;
  color: number;
}
export type PowerPhase = 'down' | 'move' | 'up';

/** O mínimo que o renderer precisa saber sobre um bichinho de ambiente. */
export interface AmbientView {
  kind: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  resting: number;
}

export interface Renderer {
  mount(container: HTMLElement): Promise<void>;
  /**
   * Pinta o chão inteiro. `biomeAt` diz de que lugar é cada ponto; um jardim sem
   * biomas é campo de ponta a ponta.
   */
  /** Os desenhos que vieram de mods, cada um no número dele (`@world/mods`). */
  setThingArt(art: ReadonlyArray<{ variant: number; picture: ModPicture }>): void;
  setTerrain(
    grid: TileGrid,
    waterValue: number,
    seed: number,
    biomeAt?: (x: number, y: number) => number,
    /** As células de antes de alguém cavar, se alguém cavou. */
    born?: Uint8Array,
  ): void;
  /** A terra mudou aqui: repinta só este pedaço. */
  repaintGround(patch: GroundPatch): void;
  /** Passa a limpo o que nasceu e o que sumiu do chão, sem refazer o resto. */
  syncProps(props: readonly PropView[]): void;
  /** O que está debaixo da mão agora. */
  underHand(): UnderHand;
  /** O objeto que está na mão agora, ou nada. */
  holding(): number | null;
  /** O que está debaixo da mão SEM contar objetos: é onde o da mão cairia. */
  underDrop(): UnderHand;
  /** Acende o que o clique alcançaria. `null` apaga. */
  highlight(target: UnderHand | null, color?: number): void;
  /** Quem responde se há um PODER na mão, e o alcance dele. */
  setPowerTest(test: () => PowerAim | null): void;
  /**
   * O gesto de um poder, cru: apertou, mexeu, soltou.
   *
   * Não passa pelo reconhecedor de gestos de propósito: lá, arrastar é carregar,
   * segurar é erguer e tocar é escolher. Com a chuva na mão, tudo isso é chover.
   */
  onPower(callback: (phase: PowerPhase, x: number, y: number, target: UnderHand) => void): void;
  /** Um punhado de partículas: brotou, cavou, fumegou. */
  burst(kind: Burst, x: number, y: number): void;
  /** Um quadro marcado de uma tira passou: um pé bateu no chão, uma boca mordeu. */
  onFrameEvent(callback: (emit: string, x: number, y: number) => void): void;
  /** O chão sacode, tantos pixels de tela. */
  jolt(pixels: number): void;
  /** Uma onda no chão a partir dali: a sua voz. */
  wave(x: number, y: number, reach: number, color: number): void;
  /** "É ali": o alvo de uma ordem. */
  mark(x: number, y: number, color: number): void;
  /** O jardim visto de cima, em miniatura — para o mapa da interface. */
  miniature(width: number): Miniature | null;
  /** Empurra a câmera enquanto valer (−1..1 em cada eixo da TELA). */
  steer(x: number, y: number): void;
  /** O pedaço de mundo que está na tela, em coordenadas projetadas. */
  viewport(): { isoX: number; isoY: number; width: number; height: number };
  /** O ponto do mundo no meio da tela. */
  center(): [number, number];
  /** Quão perto a câmera está: 0 é o jardim inteiro na tela, 1 é cara a cara. */
  closeness(): number;
  /** Onde um ponto do mundo cai na tela: −1..1 da esquerda à direita, de cima a baixo. */
  onScreen(worldX: number, worldY: number): { x: number; y: number };
  /** Avisa quando é o JOGADOR que move a câmera — quem segue alguém solta. */
  onCameraMoved(callback: () => void): void;
  /** As pedras de quem já se foi. */
  setGraves(graves: ReadonlyArray<{ x: number; y: number; color: number; flowers: number }>): void;
  setScenery(pieces: readonly ScenerySpot[]): void;
  /** Detalhes do jardim: grama, flores, pedrinhas, troncos, juncos... */
  setProps(props: readonly PropView[]): void;
  /** Onda circular na água, onde o jogador tocou. */
  ripple(x: number, y: number): void;
  /** Faz a árvore tremer quando sacudida. */
  shakeTreeAt(index: number): void;
  /** Quem está dentro do retângulo de seleção (cantos em coordenadas de mundo). */
  creaturesInBox(x1: number, y1: number, x2: number, y2: number): number[];
  setHandlers(handlers: GestureHandlers): void;
  /**
   * Quem responde se a ferramenta na mão levanta objetos.
   *
   * O renderer não sabe o que é um cinto de ferramentas — ele só pergunta, na
   * hora de fechar a mão, se aquilo pega. É a camada de cima que sabe o quê.
   */
  setGrabTest(test: () => boolean): void;
  /**
   * Quem responde se um toque no chão, com alguém selecionado, é uma ORDEM.
   *
   * Existe por um conflito de verdade: depois que o cinto chegou, um toque no
   * chão com uma criatura selecionada virava ordem de andar e a ferramenta na
   * mão não fazia nada — a bola não caía, o presente não aparecia. Mandar é
   * gesto de mão VAZIA; com um objeto na mão, o toque é o objeto.
   */
  setOrderTest(test: () => boolean): void;
  /**
   * Quem responde QUAL DESENHO está na mão do jogador dentro do jardim.
   *
   * Devolve o índice do ícone no atlas, ou -1 para a mão nua. É o que faz o
   * cursor virar a ferramenta de verdade: a seta do sistema não entra no
   * jardim (o canvas a esconde), então quem mostra o que você está segurando é
   * este desenho, aqui dentro do mundo, no tamanho e na luz do mundo.
   */
  setToolIcon(pick: () => number): void;
  /**
   * Quem responde se um gesto brusco MACHUCA.
   *
   * Só a mão nua bate. Com a esponja, a maçã ou o livro, esfregar depressa é
   * esfregar depressa — antes, uma esfregada de banho com vontade era
   * registrada como pancada, e o jogador assustava a criatura tentando cuidar
   * dela.
   */
  setRoughTest(test: () => boolean): void;
  /** Sinal visual acima de uma criatura (coração, gota, estrela...). */
  emit(kind: FeedbackKind, worldX: number, worldY: number): void;
  /** Alguém disse uma palavra: aparece uma bolha com ela por cima da cabeça. */
  say(speech: Speech, worldX: number, worldY: number, speaker?: number): void;
  /**
   * Aponta a câmera para um ponto do mundo, uma vez.
   *
   * Não é seguir: é olhar. Existe porque o jogo abre com UM ovo parado num
   * jardim de novecentos por novecentos — e uma coisa que o jogador não acha
   * é uma coisa que não existe. Depois disso a câmera é dele.
   */
  lookAt(worldX: number, worldY: number): void;
  /** Onde a criatura selecionada está NA TELA, para ancorar o cartão. */
  onSelectedScreen(callback: (x: number, y: number, visible: boolean) => void): void;
  frame(input: FrameInput): void;
  destroy(): void;
}

/** A ilha desenhada uma vez, e a conta que põe o mundo em cima dela. */
export interface Miniature {
  image: HTMLCanvasElement;
  toMap(worldX: number, worldY: number): [number, number];
  toWorld(mapX: number, mapY: number): [number, number];
  /** Pixels da miniatura por unidade projetada. */
  scale: number;
}

export interface ScenerySpot {
  kind: 'tree' | 'rock' | 'bush' | 'computer';
  /** A casa do tabuleiro em que a peça está plantada. */
  col: number;
  row: number;
  x: number;
  y: number;
  variant: number;
  /** 0 a 1 — uma muda recém-plantada é uma árvore pequena. */
  growth: number;
  /** Só o computador: a palavra que está na tela. */
  word: number;
  /** Só o computador: >0 enquanto alguém estiver aprendendo diante dele. */
  wordTimer: number;
}

/** Um detalhe do jardim, como o renderer precisa vê-lo. */
export interface PropView {
  kind: number;
  x: number;
  y: number;
  variant: number;
  sway: number;
  phase: number;
}

/** A quantos tamanhos do chão fica a plaquinha: acima das orelhas, não na testa. */
const NAME_LIFT = 3.4;
/** O alto da cabeça, antenas inclusive, em tamanhos de corpo. */
const HEAD_TOP = 3.3;
/** A altura da plaquinha do nome, em pixels de tela. */
const NAMEPLATE = 30;
/** O quanto uma árvore some quando está na frente de quem você acompanha. */
const VEIL_ALPHA = 0.32;

const BACKGROUND_COLOR = 0x8cc3ed;
const SELECTION_COLOR = 0x9be0b4;
/** O que a mão alcança agora. Mais claro e mais fino que a seleção: é só um convite. */
const HALO_COLOR = 0xfff2c4;
/**
 * Raios, em fração do tamanho da criatura, medidos NO MUNDO.
 *
 * Como a camada do chão achata tudo por 2:1, o que se vê na tela é uma elipse
 * de largura 1,41× o raio e altura 0,71× — por isso os números parecem
 * pequenos para o desenho que sai.
 */
const SHADOW_RADIUS = 0.44;
const RING_RADIUS = 0.95;
const SHADOW_COLOR = 0x101408;
/** A cor de uma árvore em chamas. */
const CHARRED = 0x8a5f48;
const PIXEL_SCALE = 0.8;
/** Coisinhas no ar ao mesmo tempo, na vista inteira. */
const AIR_COUNT = 64;
const WATER_FRAME_MS = 340;
/** Zoom da abertura e do mais perto que se chega, em pixels de tela por pixel de mundo. */
const OPENING_ZOOM = 5.4;
const CLOSEST_ZOOM = 14;
const FARTHEST_ZOOM = 0.86;
/** Velocidade da câmera nas setas, em pixels de tela por segundo. */
const STEER_SPEED = 620;
/** Nuvens abaixo da ilha, e o quanto elas acompanham a câmera (0 = coladas nela). */
const CLOUD_COUNT = 26;
const CLOUD_PARALLAX = 0.45;
const CLOUD_PIXEL = 4;
/**
 * A que distância abaixo do pé procuramos água, para saber se há reflexo. É
 * medida nos DOIS eixos do mundo, porque na tela "abaixo" é a diagonal dele.
 */
const REFLECTION_PROBES = [10, 22, 36, 52];
/** O reflexo é uma silhueta escura na água, não uma cópia clara dela. */
const REFLECTION_TINT = 0x3a6b92;
const NIGHT_COLOR = 0x131c38;
/** Índice do vaga-lume em @world/ambient. Cópia local: rendering não importa @world. */
const FIREFLY_KIND = 7;
/** Cogumelo luminoso em @world/items. Mesma razão. */
const GLOW_MUSHROOM_VARIANT = 12;
/** A pedra grande e a bola ficam DE PÉ entre as criaturas; o resto, no chão. */
const BOULDER_VARIANT = 14;
const BALL_VARIANT = 15;
const BALL_FLYING = 21;
const BALL_HIT = 23;
const BALL_LAST = 26;
/** Quanto uma pedra sobe quando é você quem a segura. */
const HELD_STONE_LIFT = 16;
/**
 * Índices de `PROP` em @world. Cópia local pelo mesmo motivo de sempre: o
 * desenho não importa a simulação, e os dois combinaram este vocabulário.
 */
const PROP_GRASS_TALL = 0;
const PROP_GRASS_LOW = 1;
const PROP_FLOWER = 2;
const PROP_LOG = 6;
const PROP_REED = 9;
/** Quadros de vento por segundo. Lento: é brisa, não ventania. */
const WIND_SPEED = 3.5;
/** A luz de cada lugar sobre o mesmo capim. */
const GRASS_TINT: Record<number, number> = {
  [BIOME.forest]: 0x9db98a,
  [BIOME.wetland]: 0xa3ad84,
  [BIOME.desert]: 0xf2d79a,
  [BIOME.snow]: 0xc4dcd6,
};
const PROP_FROST_TUFT = 11;
const PROP_DRY_TUFT = 12;
const PROP_FERN = 13;
const PROP_TOADSTOOL = 14;
const PROP_BONES = 15;
const PROP_PETAL = 16;
const PROP_ICE_FLOE = 17;
/** O quanto o arco-íris é achatado em relação a um semicírculo perfeito. */
const RAINBOW_SQUASH = 0.62;

/**
 * A VIDA DE FUNDO — o pouco que ainda é feito por código.
 *
 * Aqui existiam duas tabelas: uma que dizia como o corpo se mexe em cada
 * HUMOR e outra que dizia como ele se mexe em cada POSE — trinta e tantos
 * gestos escritos em seno e cosseno, porque na época o desenho era um quadro
 * parado e a única animação possível era deformar esse quadro.
 *
 * Agora cada estado é uma animação desenhada à mão, com quadros próprios, e
 * insistir na deformação por cima seria animar duas vezes: o corpo pulando no
 * desenho e o sprite inteiro pulando junto. As duas tabelas saíram, e no lugar
 * delas ficou só a RESPIRAÇÃO — discreta, com o tempo de cada criatura, para
 * que nem no quadro mais parado ela fique completamente imóvel. O resto da
 * promessa de "nunca parada" é das microanimações do ocioso, que são desenho e
 * não conta.
 */
function breathOf(t: number, seed: number): number {
  return 1 + Math.sin(t * 2.4 + seed) * 0.03;
}

/**
 * Bit de "escondido" que a simulação empacota junto do frescor, no campo
 * `color` do buffer de itens. Cópia local: o renderer não importa @simulation.
 */
/**
 * Onde fica o PÉ de cada peça, em fração da altura da textura. É por este
 * ponto que ela é plantada na casa — errar aqui faz a árvore pairar.
 */
const FOOT_ANCHOR: Record<ScenerySpot['kind'], number> = {
  tree: 0.985,
  rock: 0.96,
  bush: 0.95,
  computer: 0.918,
};

/** Uma peça de cenário pronta para a tela: os quadros, o pé e o tamanho do pixel. */
interface PieceArt {
  frames: Texture[];
  foot: number;
  scale: number;
  /** Luz própria à noite, se tiver. */
  glow?: { color: number; radius: number; rise: number };
}

/** O que acende quando escurece. */
const GLOWING: ReadonlyArray<{
  kind: ScenerySpot['kind'];
  variant: number;
  color: number;
  radius: number;
  rise: number;
}> = [
  { kind: 'rock', variant: ROCK.crystal, color: 0x8fc4ff, radius: 1.3, rise: 26 },
  { kind: 'bush', variant: BUSH.blueMushroom, color: 0x7ab0ff, radius: 0.95, rise: 18 },
];

/**
 * Onde fica a tela do computador, contando do topo e do meio da textura: onde o
 * desenho começa, o meio da linha da palavra, e a largura útil dela. Ficam aqui porque são medidas do DESENHO da máquina — o
 * texto tem de cair dentro do vidro, não em cima da carcaça.
 */
const SCREEN_CENTER_X = 40 - 44;
const SCREEN_TOP = 14;
const SCREEN_WIDTH = 40;
const SCREEN_WORD_Y = 45.5;
/** O desenho muda de quadro duas vezes por segundo, como tudo que é de fósforo. */
const PICTURE_BEAT = 0.5;

/**
 * As variantes de objeto que vêm do atlas de ícones, e qual ícone é cada uma.
 *
 * Cópia local dos números de `VARIANT` (@world) e `ICON` (@core): o renderer
 * não importa a simulação nem o mundo, e nunca importou. É uma tabela pequena e
 * o preço de manter a fronteira.
 */
const ICON_FOR_VARIANT: Record<number, number> = {
  15: 1, // bola
  16: 10, // ursinho
  17: 11, // flor
  18: 12, // almofada
  19: 13, // pedra bonita
  20: 14, // pena
};

/** Uma muda não é uma árvore em miniatura: começa baixinha e engrossa depois. */
const growthScale = (growth: number): number => 0.35 + growth * 0.65;

/** Cores do losango que mostra onde a peça arrastada vai pousar. */
const TILE_CURSOR_OK = 0xfff2a8;
const TILE_CURSOR_NO = 0xe06060;
/** Quanto a peça sobe do chão enquanto está na mão, em pixels de tela. */
const LIFT_HEIGHT = 26;
/** Erguida, ela passa na frente de tudo — está mais perto de quem olha. */
const LIFT_DEPTH_BONUS = 100000;

const HIDDEN_FLAG = 256;

/**
 * A mão do jogador, em pixels de TELA — o cursor do jogo.
 *
 * O dobro do que era, que é o tamanho em que a arte dela se lê: dá para ver os
 * dedos abrindo e fechando, e a ferramenta na mão passa a ser reconhecível sem
 * o jogador precisar olhar o cinto para lembrar o que escolheu.
 */
const HAND_SCREEN = 40;
/**
 * A ferramenta na mão — metade da mão, encostada na palma.
 *
 * Os três números são frações do tamanho da mão, e não pixels soltos: se a mão
 * mudar de tamanho amanhã, o que ela segura acompanha. Escritos em pixels, uma
 * mão maior deixaria a bola pendurada no ar a meio palmo do punho.
 *
 * A arte tem os dedos para cima e a palma abaixo à direita do ponto do cursor,
 * e é daí que sai o deslocamento. O que a mão segura é desenhado ANTES dela —
 * assim os dedos passam por cima, e é essa sobreposição que diz "isto está na
 * minha mão" em vez de "isto está caído no chão".
 */
const TOOL_SCREEN = HAND_SCREEN * 0.5;
const TOOL_HOLD_X = HAND_SCREEN * 0.52;
const TOOL_HOLD_Y = HAND_SCREEN * 0.42;
/** A altura da arte da mão, para o alvo acima virar escala. */
const HAND_ART = 20;

/** Props altos dividem camada com as criaturas (grama alta, tronco, junco). */
const TALL_PROP_KINDS = new Set([0, 6, 9, 13, 15]);
const isTall = (kind: number): boolean => TALL_PROP_KINDS.has(kind);

/**
 * Quantos pixels de DESENHO cabem no tamanho de uma criatura.
 *
 * Com 5,6 um adulto médio tem um palmo de tela a mais do que tinha: orelhas,
 * manchas e o rosto precisam ser lidos de onde o jogador está, senão a evolução
 * acontece e ninguém vê. É também o que deixa o pixel do bicho do mesmo tamanho
 * do pixel do cenário — dois tamanhos de pixel na mesma tela é o que faz um
 * jogo parecer colado.
 */
const CREATURE_PIXEL = 5.6;
/** O ovo é menor que o adulto que vai sair dele — cabe um filhote, não uma mãe. */
const EGG_FRACTION = 0.74;
/** Altura do corpo no desenho, dos pés ao alto da cabeça. */
const BODY_PIXELS = 19;
/**
 * A que distância do centro do corpo fica a sola do pé, em fração do tamanho.
 * É o mesmo número que posiciona a sombra: os dois têm de bater, senão a
 * criatura descola do chão.
 */
const GROUND_CONTACT = 0.42;
const DUST_INTERVAL = 0.22;

/**
 * Uma criatura na tela.
 *
 * DOIS sprites, não um. O de cima é a animação que está tocando; o de baixo é a
 * que está saindo, enquanto a travessia dura. Sem o segundo, trocar de estado
 * seria um corte seco de textura — e é justamente o corte seco que faz um jogo
 * parecer feito de bonecos trocados por um interruptor.
 *
 * Quem escolhe O QUE tocar é o `AnimationController`: ele olha para os sinais
 * da criatura (intenção, humor, medo, cicatriz, velocidade) e resolve o estado,
 * a travessia, a fila e as microanimações. O slot aqui só desenha o que ele
 * disser.
 */
interface CreatureSlot {
  container: Container;
  sprite: Sprite;
  /** O sprite de baixo, onde a animação que está saindo termina de sumir. */
  fading: Sprite;
  /** O reflexo dela na água, quando ela está na beira. */
  mirror: Sprite;
  anim: AnimationController;
  /** Ainda na casca? O ovo tem folha, âncora e escala próprias. */
  isEgg: boolean;
  facing: number;
  seen: number;
  /** Onde ela estava no quadro anterior, para medir a velocidade de verdade. */
  lastX: number;
  lastY: number;
  /** A pose do quadro anterior, e quando começou: o corpo vai junto com ela. */
  pose: number;
  poseAt: number;
  /** Defasagem própria do relógio de respiração. */
  /** O tamanho do corpo agora — para saber onde fica a cabeça. */
  size: number;
  phase: number;
  /**
   * O rumo em que ela está virada. Guardado entre quadros porque ele sobrevive
   * à parada: ela para virada para onde estava indo, e só depois se volta.
   */
  heading: Heading;
}

interface Dust {
  sprite: Sprite;
  life: number;
  vx: number;
  vy: number;
}

/** Sinal visual efêmero (coração, gota, estrela) subindo sobre uma criatura. */
interface Feedback {
  sprite: Sprite;
  life: number;
  maxLife: number;
  kind: FeedbackKind;
}

interface Drift {
  sprite: Sprite;
  /** Onde vai pousar, em coordenadas do mundo. */
  x: number;
  y: number;
  /** Altura acima do chão, em pixels de tela. */
  z: number;
  fall: number;
  sway: number;
  phase: number;
  /** Segundos deitada no chão antes de sumir. */
  rest: number;
}

interface Cloud {
  sprite: Sprite;
  x: number;
  y: number;
  speed: number;
}

export function createRenderer(options: RendererOptions): Renderer {
  let app: Application | null = null;
  let worldLayer: Container | null = null;
  let bedLayer: Container | null = null;
  let landLayer: Container | null = null;
  let foamSprite: Sprite | null = null;
  let skySprite: Sprite | null = null;
  let cloudLayer: Container | null = null;
  let sceneryShadowG: Graphics | null = null;
  let glowTexture: Texture | null = null;
  let groundCanvas: HTMLCanvasElement | null = null;
  let biomeOf: (x: number, y: number) => number = () => BIOME.meadow;
  let groundOrigin = { x: 0, y: 0 };
  const steering = { x: 0, y: 0 };
  let cameraMoved: (() => void) | null = null;
  const graveSprites: Sprite[] = [];
  let airTextures: Texture[][] = [];
  const clouds: Cloud[] = [];
  const lamps: Array<{ sprite: Sprite; phase: number }> = [];
  let decorationLayer: Container | null = null;
  let resourceLayer: Container | null = null;
  let itemLayer: Container | null = null;
  let hiddenItemLayer: Container | null = null;
  let reflectionLayer: Container | null = null;
  let shadowG: Graphics | null = null;
  let selectionG: Graphics | null = null;
  let halo: UnderHand | null = null;
  let haloColor = HALO_COLOR;
  let marqueeG: Graphics | null = null;
  let creatureLayer: Container | null = null;
  let particleLayer: Container | null = null;
  let destroyed = false;

  // Texturas geradas no mount.
  /**
   * TODAS as animações da criatura, lidas da pasta na abertura do jogo.
   *
   * Não existe lista escrita em lugar nenhum: o catálogo é a pasta. Pôr um PNG
   * novo em `assets/creatures/animations/` basta para o jogo passar a conhecer
   * a animação — e a máquina de estados a pedir pelo nome.
   */
  let clips: ClipCatalog = new Map();
  /**
   * E o corpo de cada uma, pintado sobre elas (ver `Wardrobe`): a animação é da
   * espécie, a aparência é do genoma. O ovo também sai daqui — a casca de cada
   * criatura tem a cor de quem está lá dentro.
   */
  const wardrobe = new Wardrobe();
  let resourceTextures: Texture[] = [];
  /** De mod, e trocadas quando eles mudam. O número delas começa depois das da casa. */
  const thingTextures = new Map<number, Texture>();
  /** Desligar e ligar de novo não redesenha: é o mesmo desenho. */
  const drawnThings = new WeakMap<ModPicture, Texture>();
  const textureFor = (variant: number): Texture =>
    thingTextures.get(variant) ??
    resourceTextures[variant] ??
    resourceTextures[variant % resourceTextures.length]!;
  let waterFrames: Texture[] = [];
  /** O desenho de cada peça de cenário: por tipo e por variante. */
  let pieceArt: Map<string, PieceArt> | null = null;

  /**
   * A câmera vive em coordenadas JÁ PROJETADAS. Guardá-la em cartesiano faria
   * o arrasto andar na diagonal errada: o jogador puxa para a direita e o mundo
   * desce.
   */
  const camera = {
    isoX: isoX(options.worldWidth / 2, options.worldHeight / 2),
    isoY: isoY(options.worldWidth / 2, options.worldHeight / 2),
    zoom: 1,
  };
  let fitZoom = 1;
  let cameraReady = false;

  const creatureSlots = new Map<number, CreatureSlot>();
  const resourceSprites: Sprite[] = [];
  const drifts: Drift[] = [];
  const dust: Dust[] = [];
  const dustPool: Sprite[] = [];
  const itemSprites: Sprite[] = [];
  const feedback: Feedback[] = [];
  /** Por tipo e variante de detalhe, os quadros de vento dele. */
  let propArt: Texture[][][] = [];
  /** Pixels de mundo por pixel de desenho de cada tipo de detalhe. */
  const propScale: number[] = [];
  const tallProps: Array<{ sprite: Sprite; view: PropView }> = [];
  const treeSprites: Array<{ sprite: Sprite; phase: number; shake: number }> = [];
  /**
   * O RELÓGIO DO VENTO.
   *
   * Cada peça que o vento mexe guarda os seis quadros dela e uma defasagem
   * própria. Sem a defasagem o jardim inteiro balançaria no mesmo instante,
   * que é a cara de um papel de parede se repetindo; com ela, cada árvore tem
   * o seu tempo e o mato parece mato.
   */
  const windy: Array<{ sprite: Sprite; frames: Texture[]; phase: number }> = [];
  /** Um por peça de cenário, na MESMA ordem de `sceneryList`: é o que permite
   *  levantar do chão exatamente a árvore que o dedo pegou. */
  const sceneryEntries: Array<{
    sprite: Sprite;
    /** A escala do desenho adulto; `scale` é ela vezes o crescimento. */
    base: number;
    scale: number;
    growth: number;
    /** Retângulo que o sprite ocupa na tela, medido a partir do PÉ da peça. */
    halfWidth: number;
    up: number;
    down: number;
  }> = [];
  const reflections: Array<{ sprite: Sprite; phase: number; scale: number }> = [];
  /**
   * A tela do computador.
   *
   * A palavra é TEXTO de verdade, não pixel desenhado na textura: ela muda a
   * cada lição, e é a única coisa do jogo que o jogador lê literalmente. Sem
   * isso, a máquina seria uma caixa piscando e ensinar seria um número subindo
   * em silêncio — o jogador precisa VER a palavra que a criatura está olhando.
   */
  let screenLabel: {
    text: Text;
    picture: Sprite;
    /** A máquina: se ela fica transparente, a tela vai junto. */
    body: Sprite;
    piece: ScenerySpot;
    width: number;
    showing: string;
  } | null = null;
  const pictures = new Map<number, Texture>();
  const pictureOf = (word: number, beat: 0 | 1): Texture => {
    const key = word * 2 + beat;
    let texture = pictures.get(key);
    if (!texture) {
      texture = makePictureTexture(pictogram(word, beat));
      pictures.set(key, texture);
    }
    return texture;
  };
  /** O que está sendo dito em voz alta. */
  let bubbles: SpeechBubbles | null = null;
  let tieMarks: TieMarks | null = null;
  const ripples: Array<{ x: number; y: number; life: number }> = [];
  let groundPropLayer: Container | null = null;
  let tileCursorG: Graphics | null = null;
  let rippleG: Graphics | null = null;
  let rainbowG: Graphics | null = null;
  let ambientTextures: Texture[][] = [];
  let rainTextures: Texture[] = [];
  const ambientSprites: Sprite[] = [];
  const rainDrops: Array<{ sprite: Sprite; x: number; y: number; speed: number }> = [];
  let ambientLayer: Container | null = null;
  /** O que emite luz própria fica ACIMA do escurecimento da noite. */
  let glowLayer: Container | null = null;
  let rainLayer: Container | null = null;
  let puddleG: Graphics | null = null;
  let weatherTint: Graphics | null = null;
  let selectedScreenCb: ((x: number, y: number, visible: boolean) => void) | null = null;
  /** Pergunta feita à camada de cima: a ferramenta atual pega coisas? */
  let canGrab: () => boolean = () => true;
  /** E manda? Com um objeto na mão, tocar o chão é usar o objeto, não mandar. */
  let canOrder: () => boolean = () => true;
  /** E machuca? Só a mão nua. */
  let canHurt: () => boolean = () => true;
  /** Qual ícone está na mão do jogador (-1 = a mão nua). */
  let toolIcon: () => number = () => -1;
  /** Há um poder na mão? */
  let powerAim: () => PowerAim | null = () => null;
  /** Há um poder em uso agora. A câmera espera: não se cava um lago num chão que foge. */
  let casting = false;
  let powerCb: ((phase: PowerPhase, x: number, y: number, target: UnderHand) => void) | null = null;
  let fx: PowerFx | null = null;
  let standing: Standing | null = null;
  let mist: Mist | null = null;
  let lastMachines: readonly MachineView[] = [];
  let lastHerbs: readonly HerbSprite[] = [];
  let lastTrasgos: readonly TrasgoSprite[] = [];
  const calm =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let powerG: Graphics | null = null;
  let groundPainter: GroundPainter | null = null;
  let groundTextures: { bed: Texture; land: Texture } | null = null;
  /** Quadros de água repintados que ainda não foram para a placa de vídeo. */
  const staleWater = new Set<number>();
  /** O desenho de cada detalhe do chão, para tirar um sem refazer dois mil. */
  const propSprites = new Map<PropView, Sprite>();
  /** Os quinze ícones desenhados à mão, para o cursor dentro do mundo. */
  let iconTextures: Texture[] | null = null;
  let dustTexture: Texture | null = null;
  let feedbackTextures: Record<FeedbackKind, Texture> | null = null;
  let handTextures: Record<HandState, Texture> | null = null;
  let handSprite: Sprite | null = null;
  /** O que a mão está segurando, desenhado ao lado dela. */
  let heldSprite: Sprite | null = null;
  let dustTimer = 0;
  let frameId = 0;
  let lastTime = 0;
  let elapsed = 0;

  /**
   * Os sinais de UMA criatura, reaproveitados a cada quadro. Ver o preenchimento
   * no laço de desenho: eles morrem dentro da chamada que os consome.
   */
  const signals: CreatureSignals = {
    intent: 'wander',
    pose: 0,
    mood: 0,
    moving: false,
    speed: 0,
    carrying: false,
    ball: false,
    scar: 0,
    fear: 0,
    happiness: 0.5,
    energy: 1,
    health: 1,
    touched: false,
    carried: false,
    lift: 0,
    isBaby: false,
    company: 0,
    routine: 0,
  };
  /** Onde a criatura que está tocando uma animação está, para as partículas. */
  const emitAt = { x: 0, y: 0, size: 8 };
  /** Quem a mão do jogador está acariciando agora, se alguém. */
  let pettingId: number | null = null;

  /** Toca uma animação AGORA no corpo de uma criatura, se ela estiver na tela. */
  function gestureOn(
    creatureId: number,
    key: string,
    priority: number = PRIORITY.interaction,
  ): boolean {
    return creatureSlots.get(creatureId)?.anim.trigger(key, { priority }) ?? false;
  }

  /** Pequena nuvem de poeira ao pisar. */
  function spawnDust(x: number, y: number, size: number): void {
    if (!particleLayer || !dustTexture || dust.length > 60) return;
    const sprite = dustPool.pop() ?? new Sprite(dustTexture);
    sprite.anchor.set(0.5);
    sprite.alpha = 0.5;
    sprite.scale.set(size / 22);
    sprite.position.set(isoX(x, y), isoY(x, y));
    particleLayer.addChild(sprite);
    dust.push({ sprite, life: 0.45, vx: (Math.random() - 0.5) * 6, vy: -4 - Math.random() * 4 });
  }

  /**
   * Sinal visual efêmero (coração, gota, estrela) subindo sobre uma criatura.
   *
   * `once` pede que ele NÃO se empilhe: enquanto um sinal igual estiver no ar
   * ali perto, o novo não nasce. É o que separa um pedido do jogo — que tem de
   * aparecer sempre — de um sinal de animação, que sai a cada volta do laço:
   * uma criatura assustada por dez segundos renderia dezesseis interrogações
   * empilhadas na cabeça dela, e uma coluna de símbolos não é susto, é defeito.
   */
  function signal(kind: FeedbackKind, worldX: number, worldY: number, once = false): void {
    if (!particleLayer || !feedbackTextures || feedback.length > 40) return;
    const spotX = isoX(worldX, worldY);
    const spotY = isoY(worldX, worldY);
    if (once) {
      for (const alive of feedback) {
        if (alive.kind !== kind) continue;
        if (
          Math.abs(alive.sprite.position.x - spotX) < 26 &&
          Math.abs(alive.sprite.position.y - spotY) < 40
        ) {
          return;
        }
      }
    }
    const sprite = new Sprite(feedbackTextures[kind]);
    sprite.anchor.set(0.5, 1);
    sprite.position.set(spotX, spotY);
    particleLayer.addChild(sprite);
    feedback.push({ sprite, life: 1.4, maxLife: 1.4, kind });
  }

  /**
   * UM QUADRO MARCADO PASSOU.
   *
   * É aqui que a animação encosta no resto do jogo: a poeira sai no quadro em
   * que o pé bate no chão, a espuma no quadro em que a mão esfrega, a fagulha
   * no quadro em que a criatura entende a palavra. Sem isto, partícula e
   * desenho correm em relógios diferentes e a poeira sai com a pata no ar —
   * que é o defeito que faz um jogo parecer montado com peças de outro.
   *
   * Quem diz QUAIS quadros são marcados é a tabela `FRAME_EVENTS`, ao lado do
   * controlador; aqui só se decide o que cada marca vira na tela. Um evento
   * sem tradução visual — a mordida, o gole — não é esquecimento: é o lugar
   * onde o som vai entrar quando houver som, e a tabela já o está anunciando.
   */
  let frameEventCb: ((emit: string, x: number, y: number) => void) | null = null;
  function playFrameEvent(emit: string, x: number, y: number, size: number): void {
    frameEventCb?.(emit, x, y);
    const foot = size * GROUND_CONTACT * ISO_SQUASH;
    switch (emit) {
      case 'footstep':
      case 'ballHit':
        spawnDust(x + foot, y + foot, size);
        break;
      case 'bubble':
        signal('bubble', x, y, true);
        break;
      case 'droplets':
      case 'sip':
      case 'tear':
      case 'sneeze':
        signal('drop', x, y, true);
        break;
      case 'heart':
        signal('heart', x, y, true);
        break;
      case 'spark':
      case 'star':
        signal('star', x, y, true);
        break;
      case 'startle':
        signal('question', x, y, true);
        break;
      default:
        break;
    }
  }

  let gestures: GestureRecognizer | null = null;
  let lastCreatures: CreatureRenderBuffer | null = null;
  let lastItems: RenderBuffer | null = null;
  let lastItemIds: Int32Array | null = null;
  let sceneryList: readonly ScenerySpot[] = [];
  /** Índice da peça de cenário que está na mão agora, ou null. */
  let draggedScenery: number | null = null;
  /**
   * Retângulo de seleção, em coordenadas JÁ PROJETADAS.
   *
   * Guardado assim de propósito: na tela o retângulo é alinhado aos eixos, mas
   * no mundo ele é um losango. Comparar em espaço projetado é o que faz a
   * varredura pegar exatamente quem o jogador enxergou dentro da caixa.
   */
  let marquee: { x1: number; y1: number; x2: number; y2: number } | null = null;
  /** Quem está selecionado agora, para o gesto saber se um toque é ordem. */
  const selectedNow = new Set<number>();
  /** A peça que estava tremendo, para poder devolvê-la ao lugar ao soltar. */
  let lastLoosening: number | null = null;
  let dragX = 0;
  let dragY = 0;
  let waterProbe: ((x: number, y: number) => boolean) | null = null;
  const handWorld = { x: 0, y: 0, inside: false };
  /**
   * A última entrada veio de um dedo. Dedo é mais grosso e menos preciso que
   * um cursor, então os alvos crescem — sem isso, pegar uma fruta no celular
   * vira sorte.
   */
  let touchMode = false;
  const pickSlack = (): number => (touchMode ? 1.7 : 1);

  /**
   * Tela → mundo, desfazendo a câmera E a projeção isométrica.
   *
   * Sem o segundo passo o clique cai num lugar e a criatura está em outro: a
   * mão do jogador deixaria de coincidir com o que ele enxerga, e todo o jogo
   * (que é só gesto) desmoronaria.
   */
  const screenToWorld = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): { x: number; y: number } =>
    unIso((sx - sw / 2) / camera.zoom + camera.isoX, (sy - sh / 2) / camera.zoom + camera.isoY);

  /**
   * A criatura sob o ponto.
   *
   * Aqui estava o motivo de "o mouse não faz nada nelas". O alvo era um
   * círculo em volta do PONTO DO MUNDO da criatura — o centro do corpo, que
   * fica no chão. Só que o desenho sobe da tela a partir dali: clicar na
   * cabeça, que é a parte que o jogador enxerga e mira, caía a trinta pixels
   * de mundo do centro, fora de um alcance de vinte e dois. O clique só pegava
   * se acertasse exatamente os pés.
   *
   * Agora o alvo é o RETÂNGULO DO DESENHO, a mesma conta que já valia para as
   * árvores e os objetos: qualquer pixel da criatura que esteja na tela é
   * clicável, que é o que qualquer um espera.
   */
  function pickCreature(worldX: number, worldY: number): number | null {
    const buffer = lastCreatures;
    if (!buffer) return null;
    let best: number | null = null;
    let bestDepth = -Infinity;
    let bestOff = Infinity;
    for (let i = 0; i < buffer.count; i++) {
      const x = buffer.x[i]!;
      const y = buffer.y[i]!;
      const box = creatureBox(buffer.size[i]!);
      // O ovo é mais estreito que um bicho do mesmo tamanho.
      const half = buffer.egg[i]! >= 0 ? box.halfWidth * 0.7 : box.halfWidth;
      if (!insideSprite(worldX, worldY, x, y, half, box.up, box.down)) continue;
      // Duas coladas: ganha aquela em cujo MEIO o dedo está. A da frente só leva no
      // empate — antes levava sempre, e um ovo ao lado dos pés de alguém engolia todo
      // toque que era para o corpo atrás dele.
      const off = Math.abs(worldX - x - (worldY - y)) / half;
      const depth = isoDepth(x, y);
      const wins = Math.abs(off - bestOff) < 0.35 ? depth > bestDepth : off < bestOff;
      if (wins) {
        bestDepth = depth;
        bestOff = off;
        best = buffer.id[i]!;
      }
    }
    return best;
  }

  /**
   * A MÃO AINDA ESTÁ EM CIMA DAQUELA criatura?
   *
   * Mais frouxo que `pickCreature` de propósito, e por dois motivos práticos.
   * Uma criatura tem dezesseis pixels; esfregar é um gesto largo, e a esponja
   * sai de cima dela a cada ida e volta. E ela ANDA — dar banho num bicho que
   * caminha exigia perseguir o desenho pixel a pixel, o que na prática
   * significava que ninguém conseguia dar banho.
   *
   * Aqui a pergunta é outra: "a mão continua junto dela?". O retângulo do
   * desenho cresce à volta, e a resposta acompanha a criatura enquanto ela se
   * move — é o contato que segue o corpo, e não o corpo que precisa ficar
   * parado embaixo do cursor.
   */
  function stillTouching(worldX: number, worldY: number, id: number): boolean {
    const buffer = lastCreatures;
    if (!buffer) return false;
    for (let i = 0; i < buffer.count; i++) {
      if (buffer.id[i] !== id) continue;
      const box = creatureBox(buffer.size[i]!);
      return insideSprite(
        worldX,
        worldY,
        buffer.x[i]!,
        buffer.y[i]!,
        box.halfWidth * TOUCH_SLACK,
        box.up * TOUCH_SLACK,
        box.down * TOUCH_SLACK,
      );
    }
    return false;
  }

  /**
   * O dedo está EM CIMA do desenho?
   *
   * Esta é a conta que faltava, e é a razão de arrastar não funcionar direito.
   * O ponteiro devolve um ponto do CHÃO — a casa onde o dedo pousou. Mas uma
   * árvore não está deitada no chão: ela sobe pela tela. Encostar no meio da
   * copa devolve um ponto do mundo que fica lá atrás, uma casa e meia adiante,
   * e o teste "que peça está nesse ponto?" respondia *nenhuma*.
   *
   * Aqui o ponto do mundo é convertido de volta para o deslocamento em TELA
   * relativo ao pé da peça, e comparado com o retângulo que o sprite ocupa.
   * Isso é exatamente o que o jogador enxerga, e não depende do zoom: sprite e
   * mundo são ampliados pelo mesmo fator.
   */
  function insideSprite(
    worldX: number,
    worldY: number,
    footX: number,
    footY: number,
    halfWidth: number,
    up: number,
    down: number,
    slack = pickSlack(),
  ): boolean {
    const dx = worldX - footX;
    const dy = worldY - footY;
    const screenX = dx - dy;
    const screenY = (dx + dy) * ISO_SQUASH;
    return (
      Math.abs(screenX) <= halfWidth * slack &&
      screenY <= down * slack + 2 &&
      screenY >= -up * slack
    );
  }

  /** O quanto o alvo cresce quando a mão JÁ está em contato com a criatura. */
  const TOUCH_SLACK = 1.9;

  /**
   * O retângulo que a criatura ocupa na tela, medido a partir do seu ponto no
   * mundo. Uma conta só, usada pelo clique e por quem precisar mirar nela.
   */
  function creatureBox(size: number): { halfWidth: number; up: number; down: number } {
    const height = BODY_PIXELS * (size / CREATURE_PIXEL);
    const foot = size * GROUND_CONTACT * ISO_SQUASH;
    return {
      halfWidth: Math.max(height / 2.4, 9),
      up: Math.max(height - foot, 12),
      down: Math.max(foot, 4),
    };
  }

  function pickItem(worldX: number, worldY: number): number | null {
    const buffer = lastItems;
    const ids = lastItemIds;
    if (!buffer || !ids) return null;
    let best: number | null = null;
    let bestDepth = -Infinity;
    for (let i = 0; i < buffer.count; i++) {
      const x = buffer.x[i]!;
      const y = buffer.y[i]!;
      const half = Math.max(buffer.radius[i]! * 1.4, 8);
      if (!insideSprite(worldX, worldY, x, y, half, half * 1.8, half * 0.7)) continue;
      // Empate resolve pela frente: quem está mais perto de quem olha.
      const depth = isoDepth(x, y);
      if (depth > bestDepth) {
        bestDepth = depth;
        best = ids[i]!;
      }
    }
    // A erva é fina, e o dedo não: um pouco de folga para os lados.
    for (const one of lastHerbs) {
      if (!insideSprite(worldX, worldY, one.x, one.y, 11, HERB_H * HERB_PIXEL, 5, 1)) continue;
      const depth = isoDepth(one.x, one.y);
      if (depth > bestDepth) {
        bestDepth = depth;
        best = one.id;
      }
    }
    // O trasgo anda: a folga é a de um bicho, e ele ganha do que estiver no chão.
    for (const one of lastTrasgos) {
      if (!insideSprite(worldX, worldY, one.x, one.y, 11, TRASGO_H * TRASGO_PIXEL, 5)) continue;
      const depth = isoDepth(one.x, one.y) + 20;
      if (depth > bestDepth) {
        bestDepth = depth;
        best = one.id;
      }
    }
    // As máquinas se pegam do mesmo jeito; o desenho inteiro é alvo, e não só o pé.
    for (const one of lastMachines) {
      const wide = MACHINE_W * MACHINE_PIXEL * 0.42;
      if (!insideSprite(worldX, worldY, one.x, one.y, wide, MACHINE_H * MACHINE_PIXEL * 0.9, 5, 1))
        continue;
      const depth = isoDepth(one.x, one.y);
      if (depth > bestDepth) {
        bestDepth = depth;
        best = one.id;
      }
    }
    return best;
  }

  /**
   * Árvore/pedra/arbusto sob o ponto.
   *
   * Duas tentativas. A primeira é o DESENHO: o tronco, a copa, a pedra inteira
   * — tudo que o jogador vê é alvo, porque é isso que ele acha que está
   * tocando. A segunda é a CASA, que pega o caso do dedo no chão em volta do
   * pé, onde não há pixel de sprite mas há a promessa da grade.
   */
  function pickScenery(worldX: number, worldY: number): { kind: string; index: number } | null {
    const under = (slack: number): { kind: string; index: number } | null => {
      let best: { kind: string; index: number } | null = null;
      let bestDepth = -Infinity;
      for (let i = 0; i < sceneryList.length; i++) {
        const piece = sceneryList[i]!;
        const box = sceneryEntries[i];
        if (!box) continue;
        const { halfWidth, up, down } = box;
        if (!insideSprite(worldX, worldY, piece.x, piece.y, halfWidth, up, down, slack)) continue;
        // Várias copas se sobrepõem: ganha a que está desenhada por cima.
        const depth = isoDepth(piece.x, piece.y);
        if (depth > bestDepth) {
          bestDepth = depth;
          best = { kind: piece.kind, index: i };
        }
      }
      return best;
    };
    // A folga do dedo é para quem está quase acertando, e só entra depois: senão a
    // copa engordada da árvore vizinha rouba o toque dado em cima da pedra.
    const best = under(1) ?? (pickSlack() > 1 ? under(pickSlack()) : null);
    if (best) return best;

    const col = tileColOf(worldX);
    const row = tileRowOf(worldY);
    for (let i = 0; i < sceneryList.length; i++) {
      const piece = sceneryList[i]!;
      if (piece.col === col && piece.row === row) return { kind: piece.kind, index: i };
    }
    return null;
  }

  /**
   * Quem ficou dentro do retângulo.
   *
   * A comparação acontece em espaço PROJETADO: é lá que a caixa é um
   * retângulo. Em coordenadas de mundo ela seria um losango, e a varredura
   * pegaria criaturas que o jogador não viu dentro dela.
   */
  function creaturesInBox(x1: number, y1: number, x2: number, y2: number): number[] {
    const buffer = lastCreatures;
    if (!buffer) return [];
    const left = Math.min(isoX(x1, y1), isoX(x2, y2));
    const right = Math.max(isoX(x1, y1), isoX(x2, y2));
    const top = Math.min(isoY(x1, y1), isoY(x2, y2));
    const bottom = Math.max(isoY(x1, y1), isoY(x2, y2));
    const found: number[] = [];
    for (let i = 0; i < buffer.count; i++) {
      const px = isoX(buffer.x[i]!, buffer.y[i]!);
      const py = isoY(buffer.x[i]!, buffer.y[i]!);
      if (px >= left && px <= right && py >= top && py <= bottom) found.push(buffer.id[i]!);
    }
    return found;
  }

  /** O desenho de uma peça. O jardim antigo sorteava de 0 a 3: 2 e 3 repetem 0 e 1. */
  function artOf(piece: ScenerySpot): PieceArt {
    const found =
      pieceArt?.get(`${piece.kind}${piece.variant}`) ??
      pieceArt?.get(`${piece.kind}${piece.variant % 2}`) ??
      pieceArt?.get(`${piece.kind}0`);
    if (!found) throw new Error(`Cenário sem desenho: ${piece.kind} ${piece.variant}`);
    return found;
  }

  /** Há água logo abaixo deste ponto, do jeito que se vê na tela? */
  function nearWater(x: number, y: number): boolean {
    const probe = waterProbe;
    return !!probe && REFLECTION_PROBES.some((d) => probe(x + d, y + d));
  }

  /** O reflexo de uma criatura na beira d'água: a mesma pose, virada. */
  function reflect(slot: CreatureSlot, x: number, y: number, lift: number): void {
    const { mirror, sprite, container } = slot;
    mirror.visible = lift < 1 && nearWater(x, y);
    if (!mirror.visible) return;
    mirror.texture = sprite.texture;
    mirror.anchor.copyFrom(sprite.anchor);
    mirror.position.copyFrom(container.position);
    mirror.scale.set(container.scale.x, -container.scale.y * 0.94);
    mirror.skew.x = Math.sin(elapsed * 1.9 + slot.phase) * 0.07;
    mirror.alpha = 0.5;
  }

  /** Um clarão redondo em degraus, para o que brilha à noite. */
  function makeGlowTexture(): Texture {
    const size = 48;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
        const step = Math.ceil(Math.max(0, 1 - d) * 6) / 6;
        data[(y * size + x) * 4 + 3] = Math.round(step * step * 150);
      }
    }
    const texture = rasterTexture({ width: size, height: size, data });
    return texture;
  }

  /** Sorteia onde uma pétala (ou floco, ou folha) vai cair, dentro da vista. */
  function scatter(drift: Drift, left: number, top: number, width: number, height: number): void {
    for (let tries = 0; tries < 6; tries++) {
      const point = unIso(left + Math.random() * width, top + Math.random() * height);
      const inside =
        point.x > 0 && point.y > 0 && point.x < options.worldWidth && point.y < options.worldHeight;
      if (!inside) continue;
      const place = biomeOf(point.x, point.y);
      const set = airTextures[place];
      if (!set || set.length === 0) return;
      drift.sprite.texture = set[Math.floor(Math.random() * set.length)]!;
      drift.sprite.scale.set(FLORA_PIXEL * (0.7 + Math.random() * 0.4));
      drift.x = point.x;
      drift.y = point.y;
      drift.z = 60 + Math.random() * 130;
      // Floco desce devagar, areia passa correndo de lado.
      drift.fall =
        place === BIOME.desert ? 14 : place === BIOME.wetland ? 6 : 18 + Math.random() * 14;
      drift.sway = place === BIOME.desert ? 90 : 10 + Math.random() * 12;
      drift.rest = 1.6;
      return;
    }
    drift.rest = 0.4;
    drift.z = 0;
    drift.sprite.texture = Texture.EMPTY;
  }

  /** Até que altura vai o que está plantado naquela casa. É onde o fogo sobe. */
  function heightAt(col: number, row: number): number {
    if (col < 0) return 0;
    for (let i = 0; i < sceneryList.length; i++) {
      const piece = sceneryList[i]!;
      if (piece.col === col && piece.row === row) return sceneryEntries[i]?.up ?? 0;
    }
    return 0;
  }

  /** A casa está livre para receber a peça que está sendo arrastada? */
  function tileAcceptsDrop(col: number, row: number, ignoreIndex: number): boolean {
    if (col < 0 || row < 0 || col >= tileCols(options.worldWidth)) return false;
    if (row >= tileRows(options.worldHeight)) return false;
    // Água na casa: o renderer sabe disso pelo mesmo mapa que desenha o lago.
    const probe = waterProbe;
    if (probe) {
      for (let sy = 0; sy < 3; sy++) {
        for (let sx = 0; sx < 3; sx++) {
          const x = col * TILE + ((sx + 0.5) / 3) * TILE;
          const y = row * TILE + ((sy + 0.5) / 3) * TILE;
          if (probe(x, y)) return false;
        }
      }
    }
    for (let i = 0; i < sceneryList.length; i++) {
      if (i === ignoreIndex) continue;
      if (sceneryList[i]!.col === col && sceneryList[i]!.row === row) return false;
    }
    return true;
  }

  /** O que a mão está apontando. A mesma ordem dos gestos: quem está na frente ganha. */
  function whatIsAt(x: number, y: number): UnderHand {
    const creature = pickCreature(x, y);
    if (creature !== null) return { kind: 'creature', id: creature, x, y };
    const item = pickItem(x, y);
    if (item !== null) return { kind: 'item', id: item, x, y };
    const piece = pickScenery(x, y);
    if (piece) return { kind: piece.kind as UnderHand['kind'], id: piece.index, x, y };
    if (x < 0 || y < 0 || x > options.worldWidth || y > options.worldHeight) {
      return { kind: 'nothing', id: -1, x, y };
    }
    return { kind: waterProbe?.(x, y) ? 'water' : 'ground', id: -1, x, y };
  }

  /**
   * O REALCE: quatro cantos no chão, em volta do que a mão alcança.
   *
   * Cantos, e não um anel: o anel já quer dizer "escolhida". Fica no chão, atrás do
   * corpo, para nunca passar por cima da cara de ninguém.
   */
  function drawHalo(g: Graphics, target: UnderHand, color: number): void {
    let x = target.x;
    let y = target.y;
    let r = 9;
    if (target.kind === 'creature') {
      const all = lastCreatures;
      if (!all) return;
      let i = 0;
      while (i < all.count && all.id[i] !== target.id) i++;
      if (i >= all.count) return;
      r = all.size[i]! * 1.15;
      const foot = all.size[i]! * GROUND_CONTACT * ISO_SQUASH;
      x = all.x[i]! + foot;
      y = all.y[i]! + foot;
    } else if (target.kind === 'item') {
      const machine =
        lastMachines.find((one) => one.id === target.id) ??
        lastHerbs.find((one) => one.id === target.id) ??
        lastTrasgos.find((one) => one.id === target.id);
      const at = lastItemIds?.indexOf(target.id) ?? -1;
      if (machine) {
        x = machine.x;
        y = machine.y;
        r = 14;
      } else {
        if (!lastItems || at < 0 || at >= lastItems.count) return;
        x = lastItems.x[at]!;
        y = lastItems.y[at]!;
        r = Math.max(8, lastItems.radius[at]! * 1.3);
      }
    } else if (target.id >= 0) {
      const piece = sceneryList[target.id];
      if (!piece) return;
      x = piece.x;
      y = piece.y;
      r = 15;
    }
    r += Math.sin(elapsed * 5) * 0.8;
    const arm = r * 0.55;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = x + sx * r;
        const cy = y + sy * r;
        g.moveTo(cx - sx * arm, cy)
          .lineTo(cx, cy)
          .lineTo(cx, cy - sy * arm);
      }
    }
    g.stroke({ width: 1.6, color, alpha: 0.85 });
  }

  /** Um detalhe do chão vira sprite. */
  function placeProp(prop: PropView): void {
    const variants = propArt[prop.kind];
    if (!variants || variants.length === 0 || !groundPropLayer || !creatureLayer) return;
    const frames = variants[prop.variant % variants.length]!;
    const sprite = new Sprite(frames[0]!);
    sprite.scale.set(propScale[prop.kind] ?? 1);
    // O capim da folha é o do campo, verde-limão. Na mata e no brejo a luz é
    // outra, e o mesmo desenho escurece junto com o chão.
    if (prop.kind <= PROP_GRASS_LOW || prop.kind === PROP_REED) {
      sprite.tint = GRASS_TINT[biomeOf(prop.x, prop.y)] ?? 0xffffff;
    }
    sprite.anchor.set(0.5, 0.9);
    sprite.position.set(isoX(prop.x, prop.y), isoY(prop.x, prop.y));
    if (frames.length > 1) {
      windy.push({ sprite, frames, phase: prop.phase });
    }
    if (isTall(prop.kind)) {
      // Vegetação alta divide camada com as criaturas: quem está mais
      // abaixo na tela aparece na frente. É o que dá volume ao mundo.
      sprite.zIndex = isoDepth(prop.x, prop.y);
      creatureLayer.addChild(sprite);
      tallProps.push({ sprite, view: prop });
    } else {
      groundPropLayer.addChild(sprite);
    }
    propSprites.set(prop, sprite);
  }

  /** O pedaço repintado vai do desenho para a tela de onde a textura lê. */
  function blit(texture: Texture, image: Raster, x: number, y: number, w: number, h: number): void {
    const canvas = texture.source.resource as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx || w <= 0 || h <= 0) return;
    const pixels = ctx.createImageData(w, h);
    for (let row = 0; row < h; row++) {
      const from = ((y + row) * image.width + x) * 4;
      pixels.data.set(image.data.subarray(from, from + w * 4), row * w * 4);
    }
    ctx.putImageData(pixels, x, y);
  }

  /**
   * Entrada.
   *
   * A filosofia do jogo é "um dedo (ou o mouse) É a mão" — tudo o que ela toca
   * é o mundo, nunca um botão. Isso deixa a câmera sem gesto no celular, então
   * ela fica com o que sobra e não conflita: **dois dedos**. Pinçar dá zoom,
   * arrastar com dois move. No mouse continuam a roda e o botão do meio.
   */
  function attachInput(canvas: HTMLCanvasElement): void {
    canvas.style.touchAction = 'none';
    // A seta do sistema some: quem representa o jogador é a mão desenhada.
    canvas.style.cursor = 'none';

    // Câmera por mouse: botão do meio arrasta.
    let panning = false;
    let panStartX = 0;
    let panStartY = 0;
    let panCamX = 0;
    let panCamY = 0;

    /** Dedos encostados agora, na ordem em que chegaram. */
    const touches = new Map<number, { x: number; y: number }>();
    /** Estado do gesto de dois dedos, entre um quadro e o seguinte. */
    let pinchDistance = 0;
    let pinchMidX = 0;
    let pinchMidY = 0;

    const localX = (event: PointerEvent): number =>
      event.clientX - canvas.getBoundingClientRect().left;
    const localY = (event: PointerEvent): number =>
      event.clientY - canvas.getBoundingClientRect().top;

    const toWorld = (event: PointerEvent): { x: number; y: number } => {
      const rect = canvas.getBoundingClientRect();
      return {
        ...screenToWorld(
          event.clientX - rect.left,
          event.clientY - rect.top,
          app?.screen.width ?? 0,
          app?.screen.height ?? 0,
        ),
      };
    };

    /** Zoom mantendo fixo o ponto do mundo sob (sx, sy) na tela. */
    const zoomAt = (sx: number, sy: number, factor: number): void => {
      if (!app) return;
      const anchorX = (sx - app.screen.width / 2) / camera.zoom + camera.isoX;
      const anchorY = (sy - app.screen.height / 2) / camera.zoom + camera.isoY;
      camera.zoom = clamp(camera.zoom * factor, fitZoom * FARTHEST_ZOOM, fitZoom * CLOSEST_ZOOM);
      camera.isoX = anchorX - (sx - app.screen.width / 2) / camera.zoom;
      camera.isoY = anchorY - (sy - app.screen.height / 2) / camera.zoom;
    };

    const startPinch = (): void => {
      const [a, b] = [...touches.values()];
      if (!a || !b) return;
      pinchDistance = Math.hypot(b.x - a.x, b.y - a.y);
      pinchMidX = (a.x + b.x) / 2;
      pinchMidY = (a.y + b.y) / 2;
    };

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    /** O dedo soltou, ou virou outra coisa: o poder em curso acaba aqui. */
    const stopCasting = (x: number, y: number): void => {
      casting = false;
      powerCb?.('up', x, y, whatIsAt(x, y));
    };

    /** Capturar o ponteiro pode falhar (o dedo já saiu, o navegador recusou).
     *  Isso não pode derrubar o resto do gesto. */
    const capture = (id: number): void => {
      try {
        canvas.setPointerCapture(id);
      } catch {
        /* segue o jogo */
      }
    };
    const release = (id: number): void => {
      try {
        if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      } catch {
        /* segue o jogo */
      }
    };

    canvas.addEventListener('pointerdown', (event) => {
      capture(event.pointerId);
      // Botão direito: ordem, como em qualquer jogo de estratégia.
      if (event.button === 2) {
        event.preventDefault();
        const { x, y } = toWorld(event);
        gestures?.secondaryDown(x, y);
        return;
      }
      if (event.button === 1) {
        event.preventDefault();
        panning = true;
        panStartX = event.clientX;
        panStartY = event.clientY;
        panCamX = camera.isoX;
        panCamY = camera.isoY;
        return;
      }

      touchMode = event.pointerType === 'touch';
      if (event.pointerType === 'touch') {
        touches.set(event.pointerId, { x: localX(event), y: localY(event) });
        if (touches.size === 2) {
          // Chegou o segundo dedo: o que o primeiro tinha começado é cancelado.
          // Sem isto, pinçar para dar zoom acabaria arremessando uma fruta.
          gestures?.cancel();
          if (casting) stopCasting(handWorld.x, handWorld.y);
          handWorld.inside = false;
          startPinch();
          return;
        }
        if (touches.size > 2) return;
      }

      const { x, y } = toWorld(event);
      handWorld.x = x;
      handWorld.y = y;
      handWorld.inside = true;
      if (powerAim() && powerCb) {
        casting = true;
        powerCb('down', x, y, whatIsAt(x, y));
        return;
      }
      gestures?.pointerDown(x, y, event.timeStamp, event.button);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (panning) {
        cameraMoved?.();
        camera.isoX = panCamX - (event.clientX - panStartX) / camera.zoom;
        camera.isoY = panCamY - (event.clientY - panStartY) / camera.zoom;
        return;
      }

      if (event.pointerType === 'touch' && touches.has(event.pointerId)) {
        touches.set(event.pointerId, { x: localX(event), y: localY(event) });
        if (touches.size >= 2) {
          const [a, b] = [...touches.values()];
          if (!a || !b) return;
          const distance = Math.hypot(b.x - a.x, b.y - a.y);
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;

          // Arrastar com dois dedos move a câmera...
          if (app) {
            // Dois dedos tremem: só conta como passeio depois de andar de fato.
            if (Math.hypot(midX - pinchMidX, midY - pinchMidY) > 3) cameraMoved?.();
            camera.isoX -= (midX - pinchMidX) / camera.zoom;
            camera.isoY -= (midY - pinchMidY) / camera.zoom;
          }
          // ...e afastá-los ou juntá-los dá zoom, ancorado no meio deles.
          if (pinchDistance > 0 && distance > 0) zoomAt(midX, midY, distance / pinchDistance);

          pinchDistance = distance;
          pinchMidX = midX;
          pinchMidY = midY;
          return;
        }
      }

      const { x, y } = toWorld(event);
      handWorld.x = x;
      handWorld.y = y;
      handWorld.inside = true;
      if (casting) {
        powerCb?.('move', x, y, whatIsAt(x, y));
        return;
      }
      gestures?.pointerMove(x, y, event.timeStamp);
    });

    const endPointer = (event: PointerEvent): void => {
      release(event.pointerId);
      if (event.button === 1 || panning) {
        panning = false;
        return;
      }

      if (event.pointerType === 'touch') {
        const wasPinching = touches.size >= 2;
        touches.delete(event.pointerId);
        if (wasPinching) {
          // Saindo da pinça: o dedo que ficou não vira um gesto pela metade.
          if (touches.size >= 2) startPinch();
          else pinchDistance = 0;
          handWorld.inside = false;
          return;
        }
        // No toque não existe "passar o mouse": a mão some quando o dedo sai.
        handWorld.inside = false;
      }

      const { x, y } = toWorld(event);
      if (casting) {
        stopCasting(x, y);
        return;
      }
      gestures?.pointerUp(x, y, event.timeStamp, event.button);
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    canvas.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'touch') return; // já tratado no pointerup
      // Com o ponteiro capturado, sair da tela no meio de uma chuva não a solta.
      if (casting) return;
      handWorld.inside = false;
      gestures?.pointerLeave();
    });

    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        zoomAt(
          event.clientX - rect.left,
          event.clientY - rect.top,
          event.deltaY < 0 ? 1.12 : 1 / 1.12,
        );
      },
      { passive: false },
    );
  }

  return {
    async mount(container: HTMLElement): Promise<void> {
      const instance = new Application();
      await instance.init({
        resizeTo: container,
        background: BACKGROUND_COLOR,
        antialias: false,
        autoDensity: true,
        resolution: window.devicePixelRatio || 1,
      });
      if (destroyed) {
        instance.destroy(true);
        return;
      }

      resourceTextures = makeResourceTextures();
      dustTexture = makeDustTexture();
      feedbackTextures = makeFeedbackTextures();
      handTextures = makeHandTextures();
      ambientTextures = makeAmbientTextures();
      const drawnProps = makePropTextures();
      rainTextures = makeRainTextures();
      airTextures = paintAir().map((specks) => specks.map(rasterTexture));
      const computer = makeSceneryTextures(createRng(7)).computer[0]!;

      // A FOLHA DO TERRENO, desenhada à mão: o chão, as árvores, as moitas e o
      // mato — cada um com os seis quadros de vento dele.
      const art = await loadTerrainArt();

      // O CENÁRIO: A FOLHA PARA O CAMPO, O PINTOR PARA O RESTO DO MUNDO.
      //
      // Carvalho, moita, pedra e cogumelo são os desenhados à mão. Pinheiro,
      // cacto, chorão, palmeira, bétula e a cerejeira a folha não trouxe — são
      // pintados na mesma densidade de pixel. O computador não é natureza e
      // continua sendo o dele.
      const art2 = new Map<string, PieceArt>();
      const drawn = (kind: ScenerySpot['kind'], variant: number, frames: Texture[]): void => {
        art2.set(`${kind}${variant}`, { frames, foot: FOOT_ANCHOR[kind], scale: PIXEL_SCALE });
      };
      drawn('tree', TREE.oak, art.wind.tree);
      drawn('tree', TREE.fruitOak, art.wind.fruitTree);
      drawn('bush', BUSH.green, art.wind.bush);
      drawn('bush', BUSH.redMushroom, art.wind.mushroom);
      drawn('rock', ROCK.gray, [art.statics.rock]);
      // A tela é a luz do jardim de noite: é por ela que se acha a máquina.
      art2.set('computer0', {
        frames: [computer],
        foot: FOOT_ANCHOR.computer,
        scale: PIXEL_SCALE,
        glow: { color: 0x7dffa0, radius: 1.5, rise: 46 },
      });
      const painted = (kind: ScenerySpot['kind'], set: Map<number, Raster[]>): void => {
        for (const [variant, frames] of set) {
          const glow = GLOWING.find((g) => g.kind === kind && g.variant === variant);
          art2.set(`${kind}${variant}`, {
            frames: frames.map(rasterTexture),
            foot: footOf(frames[0]!),
            scale: FLORA_PIXEL,
            ...(glow ? { glow } : {}),
          });
        }
      };
      painted('tree', paintTrees());
      painted('bush', paintBushes());
      painted('rock', paintRocks());
      pieceArt = art2;

      // E O MATO TAMBÉM: o da folha onde ela traz, o dos biomas onde não.
      const details = paintDetails();
      const textures = (variants: Raster[][]): Texture[][] =>
        variants.map((frames) => frames.map(rasterTexture));
      propArt = drawnProps.map((variants) => variants.map((texture) => [texture]));
      propArt[PROP_GRASS_TALL] = [art.wind.tallGrass];
      propArt[PROP_GRASS_LOW] = [art.wind.grass];
      propArt[PROP_REED] = [art.wind.reed];
      propArt[PROP_LOG] = [[art.statics.log]];
      const bySpecies: ReadonlyArray<readonly [number, Raster[][]]> = [
        [PROP_FLOWER, details.flowers],
        [PROP_FROST_TUFT, details.frostTuft],
        [PROP_DRY_TUFT, details.dryTuft],
        [PROP_FERN, details.fern],
        [PROP_TOADSTOOL, details.toadstool],
        [PROP_BONES, details.bones],
        [PROP_PETAL, details.petal],
        [PROP_ICE_FLOE, details.iceFloe],
      ];
      for (const [kind, variants] of bySpecies) {
        propArt[kind] = textures(variants);
        propScale[kind] = FLORA_PIXEL;
      }

      // AS ANIMAÇÕES DA CRIATURA — a pasta inteira, mas SEM SEGURAR O JARDIM.
      //
      // São 223 tiras. Esperá-las para só então montar o chão, as árvores e o
      // lago é abrir o jogo numa tela verde vazia enquanto elas chegam — e foi
      // o que aconteceu. O jardim não depende delas: quem depende é a criatura,
      // que aparece assim que a pasta chegar (e o desenho dela já sabe lidar
      // com uma animação que ainda não existe, caindo no ocioso).
      void loadClipCatalog(PROP_IN_THE_WORLD).then((loaded) => {
        if (destroyed) return;
        clips = loaded;
        wardrobe.open(loaded);
      });

      // A bola e os presentes NÃO são desenhados por código: são os ícones
      // desenhados à mão, os mesmos do cinto e do cursor. O que o jogador
      // segura e o que ele larga na grama têm de ser a mesma coisa.
      const icons = await loadIconTextures();
      iconTextures = [
        ...icons,
        ...makePowerTextures(),
        ...[...machineTextures().values()].map((frames) => frames[0]!),
        ...[...herbTextures().values()].map((one) => one.ripe),
      ];
      for (const [variant, icon] of Object.entries(ICON_FOR_VARIANT)) {
        const texture = icons[icon];
        if (texture) resourceTextures[Number(variant)] = texture;
      }

      // Os seis quadros da bola entram como variantes 21 a 26: quem escolhe
      // qual deles aparece é a FÍSICA, lá no mundo, não o desenho.
      const ballFrames = await loadBallTextures();
      for (let i = 0; i < ballFrames.length; i++) resourceTextures[21 + i] = ballFrames[i]!;

      const root = new Container();
      root.sortableChildren = false;

      // O CHÃO não se monta aqui: ele é um desenho só, pintado em `setTerrain`,
      // quando o mundo diz onde há água e de que lugar é cada pedaço. São dois
      // andares — o leito do lago embaixo, a terra furada em cima — e entre os
      // dois vive o reflexo.
      const bed = new Container();
      const land = new Container();
      const cloudsLayer = new Container();
      const sky = new Sprite(rasterTexture(paintSkyBands()));
      instance.stage.addChild(sky);
      skySprite = sky;

      const cloudRng = createRng(99);
      const cloudTextures = Array.from({ length: 7 }, (_unused, i) => rasterTexture(paintCloud(i)));
      for (let i = 0; i < CLOUD_COUNT; i++) {
        const sprite = new Sprite(cloudTextures[i % cloudTextures.length]!);
        const near = cloudRng.next();
        sprite.scale.set(CLOUD_PIXEL * (0.7 + near * 0.8));
        sprite.alpha = 0.55 + near * 0.4;
        cloudsLayer.addChild(sprite);
        clouds.push({
          sprite,
          x: cloudRng.range(-1, 1),
          y: (i + cloudRng.next()) / CLOUD_COUNT,
          speed: 3 + near * 7,
        });
      }

      // Onde a peça arrastada vai pousar. Desenhado como quadrado, some como
      // losango aceso em volta da casa.
      const tileCursor = new Graphics();
      const reflections = new Container();
      const sceneryShadows = new Graphics();
      const hiddenItems = new Container();
      const resources = new Container();
      const groundProps = new Container();
      const ripplesG = new Graphics();
      const rainbow = new Graphics();
      const puddles = new Graphics();
      const itemsLayer = new Container();
      const ambient = new Container();
      const rain = new Container();
      const tint = new Graphics();
      const glow = new Container();
      const shadows = new Graphics();
      const selection = new Graphics();
      const marqueeRect = new Graphics();
      const creatures = new Container();
      creatures.sortableChildren = true;
      const particles = new Container();
      const voices = new Container();
      const hand = new Sprite(handTextures.open);
      hand.anchor.set(0.25, 0.15);
      // O QUE A MÃO SEGURA — um desenho à parte, e não a mão trocada por ele.
      const held = new Sprite(handTextures.open);
      held.anchor.set(0.5, 0.5);
      held.visible = false;
      // O CHÃO recebe a matriz isométrica: tudo que for desenhado aqui usa
      // coordenadas cartesianas e sai projetado em losango, de graça.
      const ground = new Container();
      ground.setFromMatrix(
        new Matrix(ISO_MATRIX.a, ISO_MATRIX.b, ISO_MATRIX.c, ISO_MATRIX.d, 0, 0),
      );
      // As manchas e os anéis dos poderes: chão também.
      const powersG = new Graphics();
      const airborne = new Container();
      ground.addChild(sceneryShadows, ripplesG, puddles, powersG, tileCursor, shadows, selection);

      // O QUE FICA EM PÉ não é inclinado — só a POSIÇÃO é projetada. Uma
      // criatura girada 45 graus não é isométrica, é uma criatura tombada.
      const upright = new Container();
      upright.sortableChildren = true;
      // Cenário e criaturas na MESMA camada ordenada. Em vista isométrica, uma
      // árvore que está atrás não pode ser desenhada por cima de quem está na
      // frente — e com camadas separadas isso era inevitável.
      upright.addChild(groundProps, hiddenItems, resources, creatures, itemsLayer, marqueeRect);

      mist = new Mist(cloudTextures);
      root.addChild(
        cloudsLayer,
        bed,
        reflections,
        land,
        ground,
        upright,
        ambient,
        // Por cima dos bichos do mato também: o que não se vê, não se vê.
        mist.layer,
        particles,
        airborne,
        rain,
        tint,
        glow,
        rainbow,
        // Acima da noite: o que elas dizem tem de se ler no escuro também.
        voices,
        held,
        hand,
      );
      instance.stage.addChild(root);

      // O que está no ar: pétala, folha, floco, areia, pólen. Nascem todas
      // "vencidas" — o primeiro quadro sorteia onde cada uma cai, já dentro da
      // vista e já no sotaque do lugar.
      for (let i = 0; i < AIR_COUNT; i++) {
        const sprite = new Sprite();
        sprite.anchor.set(0.5);
        particles.addChild(sprite);
        drifts.push({ sprite, x: 0, y: 0, z: 0, fall: 0, sway: 0, phase: i, rest: -1 });
      }

      app = instance;
      handSprite = hand;
      heldSprite = held;
      itemLayer = itemsLayer;
      hiddenItemLayer = hiddenItems;
      reflectionLayer = reflections;
      ambientLayer = ambient;
      glowLayer = glow;
      groundPropLayer = groundProps;
      rippleG = ripplesG;
      rainbowG = rainbow;
      rainLayer = rain;
      puddleG = puddles;
      weatherTint = tint;
      worldLayer = root;
      tileCursorG = tileCursor;
      powerG = powersG;
      bedLayer = bed;
      landLayer = land;
      cloudLayer = cloudsLayer;
      sceneryShadowG = sceneryShadows;
      glowTexture = makeGlowTexture();
      // `decorations` deixou de ser camada própria: aponta para a ordenada.
      decorationLayer = creatures;
      resourceLayer = resources;
      shadowG = shadows;
      selectionG = selection;
      marqueeG = marqueeRect;
      creatureLayer = creatures;
      particleLayer = particles;
      bubbles = new SpeechBubbles(voices);
      tieMarks = new TieMarks();
      particles.addChild(tieMarks.layer);
      fx = new PowerFx(powersG, airborne, glow);
      const streaks = new Graphics();
      airborne.addChild(streaks);
      standing = new Standing(creatures, shadows, streaks);

      container.appendChild(instance.canvas);
      attachInput(instance.canvas);
    },

    setThingArt(art) {
      thingTextures.clear();
      for (const { variant, picture } of art) {
        const texture = drawnThings.get(picture) ?? makeThingTexture(picture);
        drawnThings.set(picture, texture);
        thingTextures.set(variant, texture);
      }
    },

    setTerrain(
      grid: TileGrid,
      waterValue: number,
      seed: number,
      biomeAt: (x: number, y: number) => number = () => BIOME.meadow,
      born?: Uint8Array,
    ): void {
      if (!bedLayer || !landLayer) return;
      const { cols, rows, cellSize, cells } = grid;
      const wetIn =
        (map: Uint8Array) =>
        (x: number, y: number): boolean => {
          const cx = Math.floor(x / cellSize);
          const cy = Math.floor(y / cellSize);
          return cx >= 0 && cy >= 0 && cx < cols && cy < rows && map[cy * cols + cx] === waterValue;
        };
      const isWater = wetIn(cells);
      waterProbe = isWater;
      biomeOf = biomeAt;
      mist?.plant(options.worldWidth, options.worldHeight, biomeAt);

      groundPainter = createGroundPainter({
        width: options.worldWidth,
        height: options.worldHeight,
        isWater,
        wasWater: born ? wetIn(born) : undefined,
        biomeAt,
        seed,
        hub: { x: options.worldWidth / 2, y: options.worldHeight / 2 },
      });
      const { art } = groundPainter;
      const lay = (layer: Container, texture: Texture): Sprite => {
        const sprite = new Sprite(texture);
        sprite.position.set(art.originX, art.originY);
        sprite.scale.set(GROUND_PIXEL);
        layer.addChild(sprite);
        return sprite;
      };
      for (const layer of [bedLayer, landLayer]) {
        for (const old of layer.removeChildren())
          old.destroy({ texture: true, textureSource: true });
      }
      const bedTexture = rasterTexture(art.bed);
      const landTexture = rasterTexture(art.base);
      waterFrames = art.water.map(rasterTexture);
      groundTextures = { bed: bedTexture, land: landTexture };
      staleWater.clear();
      lay(bedLayer, bedTexture);
      lay(landLayer, landTexture);
      foamSprite = lay(landLayer, waterFrames[0]!);

      // A miniatura sai do mesmo desenho: o mapa da interface é o jardim visto
      // de longe, não uma legenda dele.
      groundCanvas = document.createElement('canvas');
      groundCanvas.width = art.base.width;
      groundCanvas.height = art.base.height;
      const ctx = groundCanvas.getContext('2d');
      for (const texture of [bedTexture, landTexture]) {
        ctx?.drawImage(texture.source.resource as HTMLCanvasElement, 0, 0);
      }
      groundOrigin = { x: art.originX, y: art.originY };
    },

    repaintGround(patch: GroundPatch): void {
      if (!groundPainter || !groundTextures) return;
      const { x, y, width, height } = groundPainter.repaint(patch);
      const { art } = groundPainter;
      blit(groundTextures.bed, art.bed, x, y, width, height);
      blit(groundTextures.land, art.base, x, y, width, height);
      groundTextures.bed.source.update();
      groundTextures.land.source.update();
      // A água tem quatro quadros, e só um está na tela: os outros sobem para a
      // placa de vídeo quando chegar a vez deles, em vez de os quatro agora.
      art.water.forEach((frame, i) => {
        blit(waterFrames[i]!, frame, x, y, width, height);
        staleWater.add(i);
      });
      const map = groundCanvas?.getContext('2d');
      if (map) {
        map.clearRect(x, y, width, height);
        for (const texture of [groundTextures.bed, groundTextures.land]) {
          const canvas = texture.source.resource as HTMLCanvasElement;
          map.drawImage(canvas, x, y, width, height, x, y, width, height);
        }
      }
    },

    holding(): number | null {
      return gestures?.carrying ?? null;
    },

    underDrop(): UnderHand {
      const { x, y } = handWorld;
      if (!handWorld.inside) return { kind: 'nothing', id: -1, x, y };
      const creature = pickCreature(x, y);
      if (creature !== null) return { kind: 'creature', id: creature, x, y };
      if (x < 0 || y < 0 || x > options.worldWidth || y > options.worldHeight) {
        return { kind: 'nothing', id: -1, x, y };
      }
      return { kind: waterProbe?.(x, y) ? 'water' : 'ground', id: -1, x, y };
    },

    highlight(target: UnderHand | null, color = HALO_COLOR): void {
      halo = target;
      haloColor = color;
    },

    underHand(): UnderHand {
      if (!handWorld.inside) return { kind: 'nothing', id: -1, x: handWorld.x, y: handWorld.y };
      return whatIsAt(handWorld.x, handWorld.y);
    },

    setPowerTest(test: () => PowerAim | null): void {
      powerAim = test;
    },

    onPower(callback): void {
      powerCb = callback;
    },

    burst(kind: Burst, x: number, y: number): void {
      fx?.burst(kind, x, y);
    },

    onFrameEvent(callback): void {
      frameEventCb = callback;
    },

    jolt(pixels: number): void {
      fx?.jolt(pixels);
    },

    wave(x: number, y: number, reach: number, color: number): void {
      fx?.wave(x, y, reach, color);
    },

    mark(x: number, y: number, color: number): void {
      fx?.mark(x, y, color);
    },

    miniature(width: number): Miniature | null {
      if (!groundCanvas) return null;
      const small = document.createElement('canvas');
      small.width = width;
      small.height = Math.round((width * groundCanvas.height) / groundCanvas.width);
      const ctx = small.getContext('2d');
      if (!ctx) return null;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(groundCanvas, 0, 0, small.width, small.height);
      const scale = width / (groundCanvas.width * GROUND_PIXEL);
      const { x: left, y: top } = groundOrigin;
      return {
        image: small,
        scale,
        toMap: (x, y) => [(isoX(x, y) - left) * scale, (isoY(x, y) - top) * scale],
        toWorld: (mapX, mapY) => {
          const spot = unIso(mapX / scale + left, mapY / scale + top);
          return [clamp(spot.x, 0, options.worldWidth), clamp(spot.y, 0, options.worldHeight)];
        },
      };
    },

    center(): [number, number] {
      const spot = unIso(camera.isoX, camera.isoY);
      return [spot.x, spot.y];
    },

    closeness(): number {
      if (!cameraReady) return 0.5;
      return clamp((camera.zoom / fitZoom - 1) / (CLOSEST_ZOOM - 1), 0, 1);
    },

    onScreen(worldX: number, worldY: number) {
      const halfW = Math.max(1, (app?.screen.width ?? 1) / 2);
      const halfH = Math.max(1, (app?.screen.height ?? 1) / 2);
      return {
        x: ((isoX(worldX, worldY) - camera.isoX) * camera.zoom) / halfW,
        y: ((isoY(worldX, worldY) - camera.isoY) * camera.zoom) / halfH,
      };
    },

    onCameraMoved(callback: () => void): void {
      cameraMoved = callback;
    },

    setGraves(graves): void {
      if (!creatureLayer) return;
      for (const sprite of graveSprites) {
        sprite.destroy({ texture: true, textureSource: true });
      }
      graveSprites.length = 0;
      for (const grave of graves) {
        const sprite = new Sprite(rasterTexture(paintGrave(grave.color, grave.flowers)));
        sprite.scale.set(FLORA_PIXEL);
        sprite.anchor.set(0.5, 0.88);
        sprite.position.set(isoX(grave.x, grave.y), isoY(grave.x, grave.y));
        sprite.zIndex = isoDepth(grave.x, grave.y);
        creatureLayer.addChild(sprite);
        graveSprites.push(sprite);
      }
    },

    steer(x: number, y: number): void {
      steering.x = x;
      steering.y = y;
      if (x !== 0 || y !== 0) cameraMoved?.();
    },

    viewport() {
      return {
        isoX: camera.isoX,
        isoY: camera.isoY,
        width: (app?.screen.width ?? 0) / camera.zoom,
        height: (app?.screen.height ?? 0) / camera.zoom,
      };
    },

    /** Desenha o cenário que o MUNDO possui (as árvores que dão frutas). */
    setScenery(pieces: readonly ScenerySpot[]): void {
      if (!decorationLayer || !pieceArt) return;

      // Tira da camada SÓ o que este método pôs ali.
      //
      // Aqui morava um bug feio: a chamada era `removeChildren()`, e desde que
      // a vista virou isométrica esta camada é a MESMA das criaturas — cenário
      // e bicho precisam se intercalar por profundidade, senão a árvore de trás
      // cobre quem está na frente. Limpar tudo arrancava as criaturas junto.
      // Enquanto o cenário só era desenhado uma vez, no início, ninguém via.
      // Quando as árvores e pedras passaram a ser arrastáveis, cada arrasto
      // fazia o rebanho inteiro sumir e deixar só as sombras no chão.
      for (const entry of sceneryEntries) {
        decorationLayer.removeChild(entry.sprite);
        entry.sprite.destroy();
      }
      if (screenLabel) {
        decorationLayer.removeChild(screenLabel.text, screenLabel.picture);
        screenLabel.text.destroy();
        screenLabel.picture.destroy();
        screenLabel = null;
      }
      for (const mirror of reflections) mirror.sprite.destroy();
      for (const lamp of lamps) lamp.sprite.destroy();
      lamps.length = 0;
      sceneryShadowG?.clear();
      treeSprites.length = 0;
      reflections.length = 0;
      sceneryEntries.length = 0;
      windy.length = 0;
      sceneryList = pieces;
      for (const piece of pieces) {
        const look = artOf(piece);
        const texture = look.frames[0]!;
        const sprite = new Sprite(texture);
        // Âncora no PÉ da peça, não no meio: é o pé que encosta na casa, e é
        // em torno dele que a árvore balança. Cada tipo tem o seu, porque a
        // sombra está desenhada em alturas diferentes nas texturas.
        sprite.anchor.set(0.5, look.foot);
        const scale = look.scale * growthScale(piece.growth);
        sprite.scale.set(scale);
        sprite.position.set(isoX(piece.x, piece.y), isoY(piece.x, piece.y));
        sprite.zIndex = isoDepth(piece.x, piece.y);
        decorationLayer.addChild(sprite);
        const anchorY = look.foot;
        sceneryEntries.push({
          sprite,
          base: look.scale,
          scale,
          growth: piece.growth,
          halfWidth: (texture.width * scale) / 2,
          up: texture.height * scale * anchorY,
          down: texture.height * scale * (1 - anchorY),
        });
        if (piece.kind === 'tree') {
          treeSprites.push({ sprite, phase: (piece.x + piece.y) * 0.05, shake: 0 });
        }
        // O ciclo de vento daquela peça, se ela tiver um. A defasagem sai da
        // POSIÇÃO: duas árvores vizinhas balançam quase juntas, uma do outro
        // lado do jardim balança em outro tempo — é o vento atravessando.
        const { frames } = look;
        if (frames.length > 1) {
          windy.push({ sprite, frames, phase: (piece.x * 0.7 + piece.y * 1.3) * 0.05 });
        }

        // A SOMBRA DELA NO CHÃO. Sem isto uma árvore é um adesivo: é a mancha
        // embaixo que diz que ela tem peso e que está ali, e não na frente.
        const spread = Math.min(46, texture.width * scale * (piece.kind === 'tree' ? 0.24 : 0.3));
        // Tronco pisa num ponto; moita e pedra deitam no chão, e a mancha entra
        // para baixo delas.
        const sink = piece.kind === 'tree' ? 2 : -spread * 0.34;
        sceneryShadowG
          ?.circle(piece.x + sink, piece.y + sink, spread)
          .fill({ color: SHADOW_COLOR, alpha: 0.12 })
          .circle(piece.x + sink, piece.y + sink, spread * 0.7)
          .fill({ color: SHADOW_COLOR, alpha: 0.12 });

        if (look.glow && glowLayer && glowTexture) {
          const light = new Sprite(glowTexture);
          light.anchor.set(0.5);
          light.scale.set(look.glow.radius);
          light.tint = look.glow.color;
          light.blendMode = 'add';
          light.position.set(sprite.position.x, sprite.position.y - look.glow.rise);
          glowLayer.addChildAt(light, 0);
          lamps.push({ sprite: light, phase: piece.x * 0.03 });
        }

        if (piece.kind === 'computer') {
          const label = new Text({
            text: '',
            style: {
              fontFamily: 'monospace',
              fontSize: 22,
              fontWeight: 'bold',
              fill: 0x9dffa8,
              align: 'center',
            },
          });
          label.anchor.set(0.5);
          // Tudo medido a partir do PÉ da peça, como sempre aqui.
          const foot = texture.height * anchorY;
          const x = sprite.position.x + SCREEN_CENTER_X * scale;
          label.position.set(x, sprite.position.y - (foot - SCREEN_WORD_Y) * scale);
          label.zIndex = sprite.zIndex + 0.5;
          label.visible = false;
          const picture = new Sprite(pictureOf(piece.word, 0));
          picture.anchor.set(0.5, 0);
          picture.scale.set(scale);
          picture.position.set(x, sprite.position.y - (foot - SCREEN_TOP) * scale);
          picture.zIndex = sprite.zIndex + 0.5;
          picture.visible = false;
          decorationLayer.addChild(picture, label);
          screenLabel = {
            text: label,
            picture,
            body: sprite,
            piece,
            width: SCREEN_WIDTH * scale,
            showing: '',
          };
        }

        // Quem está na beira aparece de cabeça para baixo na água. O desenho vai
        // por baixo da terra: só se vê o que cair no furo do lago.
        if (reflectionLayer && nearWater(piece.x, piece.y)) {
          const mirror = new Sprite(texture);
          mirror.anchor.set(0.5, look.foot);
          mirror.scale.set(scale, -scale);
          mirror.position.copyFrom(sprite.position);
          mirror.tint = REFLECTION_TINT;
          mirror.alpha = 0.45;
          reflectionLayer.addChild(mirror);
          reflections.push({ sprite: mirror, phase: (piece.x - piece.y) * 0.04, scale });
        }
      }
    },

    setProps(props: readonly PropView[]): void {
      if (!groundPropLayer || !creatureLayer || propArt.length === 0) return;
      groundPropLayer.removeChildren();
      for (const tall of tallProps) tall.sprite.destroy();
      tallProps.length = 0;
      // Os props somem junto com a camada; o cenário tem lista própria e é
      // remontado noutro lugar, então aqui só saem os que são de prop.
      for (let i = windy.length - 1; i >= 0; i--) {
        if (windy[i]!.sprite.destroyed || !windy[i]!.sprite.parent) windy.splice(i, 1);
      }

      propSprites.clear();
      for (const prop of props) placeProp(prop);
    },

    syncProps(props: readonly PropView[]): void {
      if (!groundPropLayer || !creatureLayer || propArt.length === 0) return;
      const alive = new Set(props);
      const gone = new Set<Sprite>();
      for (const [view, sprite] of propSprites) {
        if (alive.has(view)) continue;
        gone.add(sprite);
        propSprites.delete(view);
      }
      if (gone.size > 0) {
        for (let i = windy.length - 1; i >= 0; i--) {
          if (gone.has(windy[i]!.sprite)) windy.splice(i, 1);
        }
        for (let i = tallProps.length - 1; i >= 0; i--) {
          if (gone.has(tallProps[i]!.sprite)) tallProps.splice(i, 1);
        }
        for (const sprite of gone) sprite.destroy();
      }
      for (const prop of props) if (!propSprites.has(prop)) placeProp(prop);
    },

    creaturesInBox,

    shakeTreeAt(index: number): void {
      const spot = sceneryList[index];
      if (!spot) return;
      let treeIndex = 0;
      for (let i = 0; i < index; i++) if (sceneryList[i]!.kind === 'tree') treeIndex += 1;
      const tree = treeSprites[treeIndex];
      if (tree) tree.shake = 1;
    },

    ripple(x: number, y: number): void {
      if (ripples.length > 12) return;
      ripples.push({ x, y, life: 1 });
    },

    onSelectedScreen(callback: (x: number, y: number, visible: boolean) => void): void {
      selectedScreenCb = callback;
    },

    setGrabTest(test: () => boolean): void {
      canGrab = test;
    },

    setOrderTest(test: () => boolean): void {
      canOrder = test;
    },

    setToolIcon(pick: () => number): void {
      toolIcon = pick;
    },

    setRoughTest(test: () => boolean): void {
      canHurt = test;
    },

    setHandlers(next: GestureHandlers): void {
      // O renderer se intromete no arrasto do cenário porque a peça na mão é
      // um assunto SÓ dele: a simulação não precisa saber que uma árvore está
      // no ar por dois segundos — precisa saber apenas onde ela pousou.
      const watched: GestureHandlers = {
        ...next,
        // O retângulo é assunto do desenho: a simulação só recebe quem ficou
        // dentro dele, no fim.
        onMarquee: (x1, y1, x2, y2) => {
          marquee = { x1: isoX(x1, y1), y1: isoY(x1, y1), x2: isoX(x2, y2), y2: isoY(x2, y2) };
          next.onMarquee(x1, y1, x2, y2);
        },
        onMarqueeEnd: (x1, y1, x2, y2) => {
          marquee = null;
          next.onMarqueeEnd(x1, y1, x2, y2);
        },
        onGrabScenery: (index) => {
          draggedScenery = index;
          // O alvo começa DEBAIXO DA MÃO. Sem esta linha, quem segura sem
          // arrastar levanta a árvore para a casa (0,0) — ela some do mapa até
          // o dedo se mexer, que foi exatamente o que aconteceu no teste.
          dragX = handWorld.x;
          dragY = handWorld.y;
          next.onGrabScenery(index);
        },
        onDragScenery: (index, x, y) => {
          dragX = x;
          dragY = y;
          next.onDragScenery(index, x, y);
        },
        onDropScenery: (index, x, y) => {
          draggedScenery = null;
          next.onDropScenery(index, x, y);
        },

        // O QUE O JOGADOR FAZ, NO CORPO DELA — na hora, sem esperar o próximo
        // passo da simulação.
        //
        // Estes três não são estados: são acontecimentos. O estado descreve o
        // que a criatura ESTÁ fazendo e volta sozinho quando o gesto acaba; o
        // tapa e o cheiro da fruta na cara são instantes, e instante é o que a
        // fila de animação sabe tocar por cima de tudo e devolver o comando
        // depois. É por isso que o motor tem `trigger` e prioridade: sem eles,
        // bater numa criatura só mudaria um número, e ela continuaria andando
        // como se nada tivesse acontecido até a simulação reparar.
        onRough: (creatureId, speed, dirX, dirY) => {
          gestureOn(creatureId, 'tapa', PRIORITY.urgent);
          next.onRough(creatureId, speed, dirX, dirY);
        },
        onCall: (creatureId) => {
          gestureOn(creatureId, 'ouvirPalavra');
          next.onCall(creatureId);
        },
        onOffer: (itemId, creatureId) => {
          gestureOn(creatureId, 'cheirarComida');
          next.onOffer(itemId, creatureId);
        },
      };
      gestures = new GestureRecognizer(watched, {
        creatureAt: pickCreature,
        stillTouching,
        canGrab: () => canGrab(),
        canHurt: () => canHurt(),
        hasSelection: () => selectedNow.size > 0 && canOrder(),
        itemAt: pickItem,
        sceneryAt: pickScenery,
        isWater: (x, y) => waterProbe?.(x, y) ?? false,
      });
    },

    emit(kind: FeedbackKind, worldX: number, worldY: number): void {
      signal(kind, worldX, worldY);
    },

    lookAt(worldX: number, worldY: number): void {
      camera.isoX = isoX(worldX, worldY);
      camera.isoY = isoY(worldX, worldY);
    },

    say(speech: Speech, worldX: number, worldY: number, speaker = -1): void {
      if (!bubbles) return;
      // QUEM FALA, FALA COM O CORPO. O balão por si só é uma legenda; com a
      // animação junto, é a criatura dizendo.
      if (speaker >= 0 && speech.tone !== 'thought') gestureOn(speaker, 'falar');
      bubbles.say(speaker, isoX(worldX, worldY), isoY(worldX, worldY), speech);
    },

    frame(input: FrameInput): void {
      if (
        !app ||
        !worldLayer ||
        !resourceLayer ||
        !shadowG ||
        !selectionG ||
        !creatureLayer ||
        !particleLayer
      ) {
        return;
      }
      lastCreatures = input.creatures;
      lastItems = input.items;
      lastItemIds = input.itemIds;
      lastMachines = input.machines ?? [];
      lastHerbs = input.herbs ?? [];
      lastTrasgos = input.trasgos ?? [];

      const now = performance.now();
      const dt = lastTime === 0 ? 0 : Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      elapsed += dt;
      gestures?.tick(dt);

      const screenWidth = app.screen.width;
      const screenHeight = app.screen.height;

      if (!cameraReady) {
        // Projetado, o mundo mede 2×largura por (largura+altura)/2 — não cabe
        // pela mesma conta de antes.
        const spanX = (options.worldWidth + options.worldHeight) * 1;
        const spanY = (options.worldWidth + options.worldHeight) * ISO_SQUASH;
        fitZoom = Math.min(screenWidth / spanX, screenHeight / spanY);
        // A ABERTURA É UM RETRATO DO OVO, não um mapa do jardim.
        //
        // Era 2,4, e a casca saía do tamanho de uma unha no meio de novecentos
        // por novecentos: a câmera já estava centrada nela, e mesmo assim o
        // jogador não tinha como saber que aquilo era o começo do jogo. Em 3,8
        // o ovo é o assunto da tela, o lago aparece atrás dele e as árvores
        // emolduram — e o resto do jardim continua a um arrastar de distância.
        camera.zoom = fitZoom * OPENING_ZOOM;
        cameraReady = true;
      }

      if (input.followId !== null && !casting) {
        const buffer = input.creatures;
        for (let i = 0; i < buffer.count; i++) {
          if (buffer.id[i] === input.followId) {
            const followX = lerp(buffer.prevX[i]!, buffer.x[i]!, input.alpha);
            const followY = lerp(buffer.prevY[i]!, buffer.y[i]!, input.alpha);
            camera.isoX = isoX(followX, followY);
            camera.isoY = isoY(followX, followY);
            break;
          }
        }
      }

      // AS SETAS. Velocidade em pixels de TELA: de perto ou de longe, o jardim
      // passa debaixo dos olhos no mesmo ritmo.
      if (steering.x !== 0 || steering.y !== 0) {
        camera.isoX += (steering.x * STEER_SPEED * dt) / camera.zoom;
        camera.isoY += (steering.y * STEER_SPEED * dt) / camera.zoom;
      }
      // A câmera não sai da ilha: perder o jardim de vista num céu vazio é um
      // jeito bobo de o jogo parecer quebrado.
      {
        const spot = unIso(camera.isoX, camera.isoY);
        const x = clamp(spot.x, 0, options.worldWidth);
        const y = clamp(spot.y, 0, options.worldHeight);
        if (x !== spot.x || y !== spot.y) {
          camera.isoX = isoX(x, y);
          camera.isoY = isoY(x, y);
        }
      }

      worldLayer.scale.set(camera.zoom);
      const tremor = fx?.shake ?? 0;
      worldLayer.position.set(
        screenWidth / 2 - camera.isoX * camera.zoom + Math.sin(elapsed * 71) * tremor,
        screenHeight / 2 - camera.isoY * camera.zoom + Math.cos(elapsed * 83) * tremor,
      );

      // O PEDAÇO DE MUNDO QUE ESTÁ NA TELA, em coordenadas desta camada.
      //
      // Existe por causa de um defeito que só aparecia à noite: a escuridão era
      // um retângulo de (0,0) até (largura, altura) do mundo — coordenadas NÃO
      // projetadas. Depois que a vista virou isométrica, o mundo desenhado é um
      // losango que vai de -altura a +largura no eixo X, e aquele retângulo
      // passou a cobrir um pedaço torto da tela: metade do jardim anoitecia e a
      // outra metade ficava em pleno dia, separadas por uma linha reta.
      //
      // Nada que cobre a tela — a noite, a chuva — pertence a um lugar do
      // mundo. Essas coisas se desenham AQUI, na vista, e por isso continuam
      // certas em qualquer zoom e em qualquer canto para onde a câmera vá.
      const viewWidth = screenWidth / camera.zoom;
      const viewHeight = screenHeight / camera.zoom;
      const viewLeft = camera.isoX - viewWidth / 2;
      const viewTop = camera.isoY - viewHeight / 2;

      // O CÉU cobre a tela, não o mundo; as nuvens ficam entre os dois.
      if (skySprite) {
        skySprite.width = screenWidth;
        skySprite.height = screenHeight;
      }
      if (cloudLayer) {
        const span = options.worldWidth + options.worldHeight;
        cloudLayer.position.set(camera.isoX * CLOUD_PARALLAX, camera.isoY * CLOUD_PARALLAX);
        for (const cloud of clouds) {
          cloud.x += (cloud.speed * dt) / span;
          if (cloud.x > 1.15) cloud.x = -1.3;
          cloud.sprite.position.set(cloud.x * span, (cloud.y * 1.5 - 0.45) * span * 0.62);
        }
      }

      // A água: quatro quadros de brilho e espuma sobre o leito.
      if (foamSprite && waterFrames.length > 0) {
        const frame = Math.floor((elapsed * 1000) / WATER_FRAME_MS) % waterFrames.length;
        if (staleWater.delete(frame)) waterFrames[frame]!.source.update();
        foamSprite.texture = waterFrames[frame]!;
      }

      // Recursos (plantas).
      const plants = input.plants;
      for (let i = 0; i < plants.count; i++) {
        let sprite = resourceSprites[i];
        if (!sprite) {
          sprite = new Sprite(resourceTextures[0]);
          sprite.anchor.set(0.5, 0.78);
          resourceLayer.addChild(sprite);
          resourceSprites[i] = sprite;
        }
        const variant = plants.variant[i]! % resourceTextures.length;
        sprite.texture = resourceTextures[variant]!;
        const px = plants.prevX[i]!;
        const py = plants.prevY[i]!;
        const plantX = px + (plants.x[i]! - px) * input.alpha;
        const plantY = py + (plants.y[i]! - py) * input.alpha;
        sprite.position.set(isoX(plantX, plantY), isoY(plantX, plantY));
        sprite.zIndex = isoDepth(plantX, plantY);
        sprite.scale.set(clamp(plants.radius[i]! * 0.16, 0.35, 1.15));
        sprite.visible = true;
      }
      for (let i = plants.count; i < resourceSprites.length; i++)
        resourceSprites[i]!.visible = false;

      // Criaturas + sombras.
      frameId += 1;
      wardrobe.tick(dt);
      const creatures = input.creatures;
      shadowG.clear();
      // QUEM ESTÁ SENDO ACARICIADO — uma pergunta por quadro, não uma por
      // criatura. É o sinal que faz a criatura tocar `afagar` enquanto a mão
      // do jogador estiver nela, e parar quando ela sair.
      pettingId =
        handWorld.inside && gestures?.handState === 'petting'
          ? pickCreature(handWorld.x, handWorld.y)
          : null;
      let selX = 0;
      let selY = 0;
      let selSize = 0;
      let selLift = 0;
      let selFound = false;

      for (let i = 0; i < creatures.count; i++) {
        const id = creatures.id[i]!;
        const px = creatures.prevX[i]!;
        const py = creatures.prevY[i]!;
        const cx = px + (creatures.x[i]! - px) * input.alpha;
        const cy = py + (creatures.y[i]! - py) * input.alpha;
        const size = creatures.size[i]!;
        // Só o eixo x interessa agora, e só para saber para que lado ela olha.
        const dx = creatures.x[i]! - px;
        const moving = creatures.moving[i] === 1;
        const mood = creatures.mood[i]!;
        const stage = creatures.stage[i]!;
        const look = creatures.look[i] ?? ANCESTRAL_LOOK;

        let slot = creatureSlots.get(id);
        if (!slot) {
          const container = new Container();
          const fading = new Sprite();
          const sprite = new Sprite();
          // Âncora no CORPO, não no meio do quadro: o quadro é largo para caber
          // a mão do jogador e o amigo do lado, e o bicho mora na esquerda dele.
          fading.anchor.set(DRESSED_ANCHOR_X, DRESSED_ANCHOR_Y);
          sprite.anchor.set(DRESSED_ANCHOR_X, DRESSED_ANCHOR_Y);
          container.addChild(fading, sprite);
          creatureLayer.addChild(container);
          const mirror = new Sprite();
          mirror.visible = false;
          mirror.tint = REFLECTION_TINT;
          reflectionLayer?.addChild(mirror);
          slot = {
            container,
            sprite,
            mirror,
            fading,
            anim: new AnimationController({
              has: (key) => clips.has(key),
              frameCount: (key) => clips.get(key)?.frameCount ?? 1,
              fps: clipFps,
              onEvent: (emit) => playFrameEvent(emit, emitAt.x, emitAt.y, emitAt.size),
            }),
            isEgg: false,
            facing: 1,
            seen: frameId,
            phase: (id % 17) * 0.41,
            pose: 0,
            poseAt: 0,
            size,
            lastX: cx,
            lastY: cy,
            heading: { facing: FACING.s, mirror: false },
          };
          creatureSlots.set(id, slot);
        }

        // Quanto ela andou desde o quadro passado, na posição JÁ interpolada.
        //
        // É daqui que sai a velocidade que a máquina de estados usa para
        // separar o passo da corrida e para acertar o compasso do ciclo. Medir
        // com `x - prevX` seria medir o passo de um TICK da simulação (vinte
        // por segundo) enquanto o desenho roda a sessenta: a conta sai três
        // vezes maior e toda criatura parece estar correndo.
        const movedNow = Math.hypot(cx - slot.lastX, cy - slot.lastY);
        // Para ONDE ela andou, em coordenadas de tela. O passo é medido no
        // mundo, mas a direção que o jogador vê é a projetada: andar para o
        // leste do mundo, aqui, é subir e ir para a direita.
        const wentX = cx - slot.lastX;
        const wentY = cy - slot.lastY;
        slot.lastX = cx;
        slot.lastY = cy;
        slot.size = size;
        const speed = movedNow / Math.max(dt, 1 / 240);

        // O OVO viaja pelo mesmo buffer: o canal diz o quanto falta para
        // romper, e -1 quer dizer "isto aqui já nasceu".
        const hatching = creatures.egg[i]!;

        // O OVO — e ele sai por aqui, antes de tudo.
        //
        // Quem está na casca não anda, não tem humor, não gesticula e não tem
        // máquina de estados: só existe o quanto falta para romper. E o desenho
        // dele não vem da pasta de animações: nenhuma delas é um ovo, todas
        // mostram o PAI ao lado do ovo.
        if (hatching >= 0) {
          if (!slot.isEgg) {
            slot.isEgg = true;
            slot.sprite.anchor.set(0.5, EGG_ANCHOR_Y);
            slot.fading.visible = false;
            slot.sprite.alpha = 1;
          }
          const shell = wardrobe.egg(look)[eggFrameAt(hatching, EGG_CRACK_AT)];
          if (shell && slot.sprite.texture !== shell) slot.sprite.texture = shell;
          const eggScale = (size / CREATURE_PIXEL) * EGG_FRACTION;
          // O ovo não respira nem se inclina — ele BALANÇA, e cada vez mais
          // perto da hora. Um ovo perfeitamente imóvel parece um enfeite do
          // cenário; esse tremor é o que diz que há alguém ali dentro.
          const stir = hatching * hatching;
          slot.container.scale.set(eggScale, eggScale);
          slot.container.rotation =
            Math.sin(elapsed * (3 + hatching * 9) + slot.phase) * 0.06 * stir;
          slot.container.position.set(
            isoX(cx, cy),
            isoY(cx, cy) + size * GROUND_CONTACT * ISO_SQUASH,
          );
          slot.container.zIndex = isoDepth(cx, cy);
          reflect(slot, cx, cy, 0);
          slot.seen = frameId;
          const eggFoot = size * GROUND_CONTACT * ISO_SQUASH;
          shadowG
            .ellipse(cx + eggFoot, cy + eggFoot, size * SHADOW_RADIUS, size * SHADOW_RADIUS)
            .fill({
              color: SHADOW_COLOR,
              alpha: 0.24,
            });
          if (id === input.selectedId) {
            selX = cx + eggFoot;
            selY = cy + eggFoot;
            selSize = size;
            selLift = 0;
            selFound = true;
          }
          continue;
        }
        if (slot.isEgg) {
          // NASCEU. A entidade é a mesma — o nome que estava no ovo é o nome de
          // quem saiu dele —, então o slot também é, e ele troca de vida aqui.
          slot.isEgg = false;
          slot.sprite.anchor.set(DRESSED_ANCHOR_X, DRESSED_ANCHOR_Y);
          slot.container.rotation = 0;
        }

        // A DIREÇÃO em que ela caminha decide para que lado o desenho olha.
        if (movedNow > 0.001) {
          slot.heading = headingOf(wentX - wentY, (wentX + wentY) * ISO_SQUASH);
        }
        const heading = slot.heading;

        // OS SINAIS DA CRIATURA, do jeito que a máquina de estados os pede.
        //
        // Um objeto só, reaproveitado a cada criatura e a cada quadro: ele é
        // consumido dentro do `update` e não sobrevive à chamada. Com trezentas
        // criaturas a sessenta quadros, criar um objeto novo aqui seria criar
        // dezoito mil por segundo para o coletor de lixo recolher.
        signals.intent = INTENT_NAMES[creatures.intent[i]!] ?? 'wander';
        signals.pose = creatures.pose[i]!;
        signals.mood = mood;
        signals.moving = moving;
        signals.speed = speed;
        signals.carrying = creatures.carrying[i]! > 0;
        signals.treasure = creatures.carrying[i] === 2;
        signals.ball = creatures.ball[i] === 1;
        signals.scar = creatures.scar[i]!;
        signals.fear = creatures.fear[i]!;
        signals.happiness = creatures.happiness[i]!;
        signals.energy = creatures.energy[i]!;
        signals.health = creatures.health[i]!;
        signals.touched = pettingId === id;
        signals.carried = creatures.carried[i] === 1;
        signals.lift = creatures.lift[i]!;
        signals.isBaby = stage === 0;
        signals.company = creatures.company[i]!;
        signals.routine = creatures.routine[i]!;

        // Onde as partículas de quadro vão sair. Lido pelo `onEvent` do slot,
        // que dispara lá dentro do `update` — logo abaixo, no mesmo instante.
        emitAt.x = cx;
        emitAt.y = cy;
        emitAt.size = size;
        slot.anim.update(signals, dt);

        // O QUE DESENHAR: o que o controlador disser, e nada além disso.
        const view = slot.anim.view();
        const face = faceOfMood(mood);
        const texture = view
          ? wardrobe.dress(look, stage, view.key, face)?.[view.frame]
          : undefined;
        if (texture && slot.sprite.texture !== texture) slot.sprite.texture = texture;

        // A TRAVESSIA, desenhada: a animação que sai continua na tela por um
        // instante, sumindo por baixo da que entra. É o que tira o "corte
        // seco" da troca de estado — sem isto, parar de correr é um estalo.
        const leaving = view?.fadingKey ? wardrobe.dress(look, stage, view.fadingKey, face) : null;
        if (leaving && view) {
          const old = leaving[Math.min(view.fadingFrame, leaving.length - 1)];
          if (old && slot.fading.texture !== old) slot.fading.texture = old;
          slot.fading.visible = true;
          slot.fading.alpha = 1 - view.blend;
          slot.sprite.alpha = view.blend;
        } else if (slot.fading.visible) {
          slot.fading.visible = false;
          // Solta a textura: escondido, ele não a usa — e o guarda-roupa pode
          // querer devolvê-la à placa de vídeo.
          slot.fading.texture = Texture.EMPTY;
          slot.sprite.alpha = 1;
        }

        // De que lado ela está virada.
        //
        // Andando, quem decide é o rumo: a folha tem um perfil só, e o outro é
        // o espelho dele. Parada, vale o último movimento — ou a mão do
        // jogador, se ela estiver curiosa, porque um bicho curioso encara.
        if (moving) slot.facing = heading.mirror ? -1 : 1;
        else if (creatures.face[i] !== 0) slot.facing = creatures.face[i]!;
        else if (dx > 0.05) slot.facing = 1;
        else if (dx < -0.05) slot.facing = -1;
        else if (mood === MOOD.curious && handWorld.inside) {
          slot.facing = handWorld.x >= cx ? 1 : -1;
        }

        // A RESPIRAÇÃO — o único movimento que ainda é conta, e de propósito
        // quase invisível: o resto do corpo se mexe porque foi DESENHADO se
        // mexendo. Cada criatura no seu tempo, senão o jardim inteiro infla e
        // desinfla em uníssono.
        const scale = size / CREATURE_PIXEL;
        const breath = breathOf(elapsed + slot.phase, slot.phase);
        const pose = creatures.pose[i]!;
        if (pose !== slot.pose) {
          slot.pose = pose;
          slot.poseAt = elapsed;
        }
        const motion = bodyMotion(pose, elapsed - slot.poseAt, elapsed + slot.phase, calm);
        slot.container.scale.set(slot.facing * scale * motion.wide, scale * breath * motion.tall);
        slot.container.rotation = motion.lean * slot.facing;

        // O PÉ NO CHÃO — ou no ar, se ela estiver no colo.
        //
        // A posição da criatura no mundo é o centro do corpo, não a sola do
        // pé — é com o centro que a simulação faz colisão. A sombra sempre foi
        // desenhada embaixo desse centro, à distância do raio do corpo. O
        // desenho desce a mesma distância: sem isso a criatura fica com os pés
        // acima da própria sombra, que é exatamente a cara de quem flutua.
        //
        // NO AR, ela sobe NA TELA — não no mundo: subir no mundo a mandaria na
        // diagonal — e passa na frente de tudo, porque está mais perto de quem
        // olha. É a mesma conta da árvore levantada do chão. A sombra fica onde
        // estava, no chão, e é ela que conta a altura: sem sombra parada
        // embaixo, erguer não se lê, e a queda não tem para onde cair.
        //
        // A altura é interpolada como a posição. A queda dura três décimos e a
        // simulação corre a vinte passos por segundo: sem isto ela desceria em
        // seis degraus visíveis em vez de cair.
        const lift = lerp(creatures.prevLift[i]!, creatures.lift[i]!, input.alpha);
        // No balanço, quem manda na posição é o assento.
        const ride = standing?.riderOf(id);
        const [sitX, sitY] = ride ? [ride.x, ride.y] : [cx, cy];
        slot.container.position.set(
          isoX(sitX, sitY) + (ride ? ride.dx : motion.forward * slot.facing),
          isoY(sitX, sitY) +
            size * GROUND_CONTACT * ISO_SQUASH -
            lift -
            (ride ? ride.up : motion.hop),
        );
        slot.container.zIndex =
          isoDepth(sitX, sitY) + (ride ? 0.4 : 0) + (lift > 0.5 ? LIFT_DEPTH_BONUS : 0);

        reflect(slot, cx, cy, lift);
        slot.seen = frameId;

        // O PÉ DELA, em coordenadas do mundo.
        //
        // A criatura é posicionada pelo CENTRO do corpo (é com o centro que a
        // simulação faz colisão), e o desenho desce um tanto para os pés
        // encostarem no chão. Tudo que acompanha os pés — sombra, poeira, anel
        // de seleção — desce o mesmo tanto, e nos DOIS eixos: no mundo, mexer
        // só no y empurra o desenho na diagonal; nos dois, ele desce reto na
        // tela, que é para onde o corpo desceu.
        const foot = size * GROUND_CONTACT * ISO_SQUASH;

        // Poeirinha dos passos, aos pés dela — nos dois eixos, como a sombra.
        if (moving && dustTimer <= 0) {
          spawnDust(cx + foot, cy + foot, size);
        }

        // SOMBRA SUAVE — E DEITADA NO CHÃO DE VERDADE.
        //
        // Um CÍRCULO, não uma elipse. Esta camada carrega a matriz do chão, e
        // é ela que achata o que for desenhado aqui: um círculo do mundo sai
        // como a elipse 2:1 da perspectiva, alinhada com a tela e com o
        // losango das casas. Uma elipse desenhada já achatada sai GIRADA 45
        // graus — e uma sombra torta embaixo de uma criatura em pé é
        // exatamente o que faz parecer que ela está tombada no chão.
        //
        shadowG.ellipse(cx + foot, cy + foot, size * SHADOW_RADIUS, size * SHADOW_RADIUS).fill({
          color: SHADOW_COLOR,
          alpha: 0.24,
        });

        if (id === input.selectedId) {
          selX = cx + foot;
          selY = cy + foot;
          selSize = size;
          selLift = lift;
          selFound = true;
        }
      }

      // Recicla criaturas que sumiram.
      for (const [id, slot] of creatureSlots) {
        if (slot.seen !== frameId) {
          creatureLayer.removeChild(slot.container);
          slot.container.destroy({ children: true });
          slot.mirror.destroy();
          creatureSlots.delete(id);
        }
      }

      // Posição do selecionado NA TELA, para o cartão flutuante seguir.
      //
      // A ALTURA ENTRA NA CONTA. O cartão fica um tanto acima da criatura, e
      // esse tanto era medido a partir do CHÃO — o que basta enquanto ela anda
      // por aí. Erguida no colo, ela subia e o cartão não: a ficha dela ficava
      // por cima do próprio bicho, tapando justamente o que o jogador está
      // olhando enquanto o segura.
      if (selectedScreenCb) {
        if (selFound) {
          selectedScreenCb(
            isoX(selX, selY) * camera.zoom + screenWidth / 2 - camera.isoX * camera.zoom,
            (isoY(selX, selY) - selSize * NAME_LIFT - selLift) * camera.zoom +
              screenHeight / 2 -
              camera.isoY * camera.zoom,
            true,
          );
        } else {
          selectedScreenCb(0, 0, false);
        }
      }

      // Anel de seleção animado.
      // Anéis de seleção: um para cada criatura do grupo. Ficam no container do
      // chão, então saem elípticos na medida da perspectiva sem nenhuma conta
      // extra — é o mesmo losango das casas, só que redondo.
      selectionG.clear();
      const pulse = 1 + Math.sin(elapsed * 4) * 0.12;
      selectedNow.clear();
      for (const id of input.selectedIds) selectedNow.add(id);
      if (input.selectedIds.length > 0) {
        for (let i = 0; i < creatures.count; i++) {
          if (!selectedNow.has(creatures.id[i]!)) continue;
          const each = creatures.size[i]!;
          const pé = each * GROUND_CONTACT * ISO_SQUASH;
          selectionG
            .ellipse(
              creatures.x[i]! + pé,
              creatures.y[i]! + pé,
              each * RING_RADIUS * pulse,
              each * RING_RADIUS * pulse,
            )
            .stroke({ width: 1.5, color: SELECTION_COLOR, alpha: 0.9 });
        }
      } else if (selFound) {
        selectionG
          .ellipse(selX, selY, selSize * RING_RADIUS * pulse, selSize * RING_RADIUS * pulse)
          .stroke({ width: 1.5, color: SELECTION_COLOR, alpha: 0.9 });
      }

      if (halo && handWorld.inside && !touchMode) drawHalo(selectionG, halo, haloColor);

      // O retângulo da varredura. Vai no container SEM a matriz do chão: na
      // tela ele é alinhado aos eixos, como em qualquer jogo de estratégia —
      // inclinar junto com o terreno faria a caixa não bater com o gesto.
      if (marqueeG) {
        marqueeG.clear();
        if (marquee) {
          const x = Math.min(marquee.x1, marquee.x2);
          const y = Math.min(marquee.y1, marquee.y2);
          const w = Math.abs(marquee.x2 - marquee.x1);
          const h = Math.abs(marquee.y2 - marquee.y1);
          marqueeG
            .rect(x, y, w, h)
            .fill({ color: SELECTION_COLOR, alpha: 0.12 })
            .stroke({ width: 1.5 / camera.zoom, color: SELECTION_COLOR, alpha: 0.9 });
        }
      }

      // Objetos físicos (frutas, brinquedos).
      const items = input.items;
      standing?.begin();
      if (itemLayer) {
        for (let i = 0; i < items.count; i++) {
          const kind = items.variant[i]!;
          if (
            standing &&
            ((kind >= BALL_FLYING && kind <= BALL_LAST) ||
              kind === BALL_VARIANT ||
              kind === BOULDER_VARIANT)
          ) {
            const lift = lerp(items.prevLift[i]!, items.lift[i]!, input.alpha);
            const gx = lerp(
              items.prevX[i]! + items.prevLift[i]!,
              items.x[i]! + items.lift[i]!,
              input.alpha,
            );
            const gy = lerp(
              items.prevY[i]! + items.prevLift[i]!,
              items.y[i]! + items.lift[i]!,
              input.alpha,
            );
            const id = input.itemIds[i]!;
            const inHand = gestures?.carrying === id;
            if (kind === BOULDER_VARIANT) {
              standing.stone(id, gx, gy, inHand ? HELD_STONE_LIFT : lift, inHand, dt);
            } else {
              const texture = textureFor(kind);
              if (texture) {
                standing.ball(
                  id,
                  texture,
                  gx,
                  gy,
                  lift,
                  kind === BALL_FLYING || kind === 22 || kind === 24,
                  kind === BALL_HIT,
                  dt,
                );
              }
            }
            const spare = itemSprites[i];
            if (spare) spare.visible = false;
            continue;
          }
          let sprite = itemSprites[i];
          if (!sprite) {
            sprite = new Sprite(resourceTextures[0]);
            sprite.anchor.set(0.5, 0.78);
            itemLayer.addChild(sprite);
            itemSprites[i] = sprite;
          }
          sprite.texture = textureFor(items.variant[i]!);
          const px = items.prevX[i]!;
          const py = items.prevY[i]!;
          const itemX = px + (items.x[i]! - px) * input.alpha;
          const itemY = py + (items.y[i]! - py) * input.alpha;
          sprite.position.set(isoX(itemX, itemY), isoY(itemX, itemY));
          // Mesma escala da camada de recursos: até agora todo objeto era
          // desenhado duas vezes, uma aqui e outra lá, e o que o jogador via
          // era o de lá. Ao apagar a cópia, o tamanho tinha de continuar o
          // mesmo — senão o jardim inteiro encolheria de repente.
          sprite.scale.set(clamp(items.radius[i]! * 0.16, 0.35, 1.15));
          // Frutas passadas escurecem: dá para ver que estão apodrecendo.
          const packed = items.color[i]!;
          const freshness = (packed & 0xff) / 255;
          const hidden = (packed & HIDDEN_FLAG) !== 0;
          sprite.tint = freshness > 0.5 ? 0xffffff : 0xa89070;
          // Escondido atrás da pedra: mal se vê a pontinha. Quem olhar com
          // atenção percebe; as criaturas precisam ir até lá.
          sprite.alpha = hidden ? 0.55 : 0.5 + freshness * 0.5;
          // O que está escondido desce para debaixo do cenário: a pedra passa
          // a cobri-lo de verdade, em vez de ficar transparente por cima dela.
          // O cogumelo luminoso acende quando escurece: sobe para a camada de
          // luz e atravessa a noite em vez de sumir nela.
          const glowing =
            items.variant[i] === GLOW_MUSHROOM_VARIANT && input.darkness > 0.3 && !hidden;
          if (glowing) sprite.alpha = 0.6 + input.darkness * 0.4;
          const wanted = hidden ? hiddenItemLayer : glowing ? glowLayer : itemLayer;
          if (wanted && sprite.parent !== wanted) wanted.addChild(sprite);
          sprite.visible = true;
        }
        // Pode haver buracos na lista: pedra e bola têm sprite próprio, em outro lugar.
        for (let i = items.count; i < itemSprites.length; i++) {
          const spare = itemSprites[i];
          if (spare) spare.visible = false;
        }
      }
      standing?.forgetRiders();
      for (const one of lastHerbs) standing?.herb(one);
      standing?.burrow(input.burrow, elapsed);
      for (const one of lastTrasgos) standing?.trasgo(one, input.alpha, dt, elapsed);
      for (const one of lastMachines) standing?.machine(one, elapsed);
      mist?.update(input.lifted, input.creatures, input.darkness, dt, elapsed);
      standing?.beast(input.beast, input.alpha, dt, elapsed);
      standing?.end();

      // A MÃO DO JOGADOR DENTRO DO MUNDO — e o que ela está segurando.
      //
      // O canvas esconde a seta do sistema de propósito: quem representa o
      // jogador é este desenho, que vive no mundo, com o tamanho e a luz do
      // mundo. Por isso é AQUI que a ferramenta tem de aparecer. Enquanto só a
      // mãozinha era desenhada, escolher a esponja não mudava nada do que se
      // via dentro do jardim: o cinto dizia "banho" e a mão continuava a mesma.
      //
      // Carregando alguma coisa, volta a mão: o que está na mão é o objeto que
      // ela pegou, e uma esponja fechada em volta de uma fruta seria mentira.
      if (handSprite && handTextures) {
        const state = gestures?.handState ?? 'open';
        // A MÃO SOME QUANDO A ANIMAÇÃO JÁ A DESENHA.
        //
        // As tiras do artista são CENAS: `esfregar` tem a esponja, `afagar` tem
        // a mão do jogador, `receberPresente` tem o embrulho. Enquanto o cursor
        // desenhava a mesma coisa por cima, o banho num filhote virava duas
        // esponjas empilhadas em cima de um bicho de vinte e oito pixels — e o
        // que o jogador via não era o cuidado dele, era um amontoado.
        //
        // Em contato com a criatura, quem mostra a sua mão é o desenho dela.
        // O cursor volta no instante em que a mão sai — e não pisca no vaivém
        // do banho, porque o contato tem folga: o estado só cede depois dela.
        const inContact = state === 'petting';
        handSprite.visible = handWorld.inside && !inContact;
        if (heldSprite) heldSprite.visible = false;
        if (handSprite.visible) {
          handSprite.texture = handTextures[state];
          // O TAMANHO DA MÃO NA TELA, e não a escala da textura.
          //
          // Era escala fixa, e o resultado eram vinte pixels: do tamanho da
          // setinha do sistema, num jogo em que o cursor É a sua mão dentro do
          // jardim e o desenho dela tem cara. Agora quem manda é o alvo em
          // pixels de tela, e a escala sai dividindo pela altura da textura.
          //
          // Continua constante na tela: dividir pelo zoom é o que impede o
          // cursor de encolher quando o jogador se afasta do jardim.
          const art = handSprite.texture.height || HAND_ART;
          handSprite.scale.set(HAND_SCREEN / art / camera.zoom);
          const hx = isoX(handWorld.x, handWorld.y);
          const hy = isoY(handWorld.x, handWorld.y);
          // O tremor de esfregar morava aqui. Saiu junto com o cursor: quem
          // esfrega agora é a criatura, e o balanço da esponja é o do desenho.
          handSprite.position.set(hx, hy);

          // A MÃO CONTINUA SENDO UMA MÃO, E A FERRAMENTA VAI DENTRO DELA.
          //
          // A ferramenta SUBSTITUÍA a mão: com a bola escolhida, o cursor era
          // uma bola solta, do mesmo desenho e quase do mesmo tamanho de uma
          // bola caída na grama. O jogador largou uma bola, o ponteiro ficou
          // parado ali do lado, e ele viu DUAS — "puxou outra sei lá de onde".
          // Ele não tinha como distinguir: as duas eram a mesma figura.
          //
          // Uma mão nunca é um objeto do jardim. Desenhando as duas coisas — a
          // mão, e o que ela segura, menor e encostado na palma —, o que está
          // na sua mão e o que está no chão param de se confundir, e isso vale
          // para a bola, o presente, o ovo e a fruta.
          //
          // Carregando um objeto do mundo (`holding`), nada entra aqui: o que
          // está na mão é aquele objeto, e quem o desenha é a camada de itens.
          const icon = state === 'holding' ? -1 : toolIcon();
          const tool = icon >= 0 ? iconTextures?.[icon] : null;
          if (heldSprite && tool) {
            heldSprite.visible = true;
            heldSprite.texture = tool;
            const toolArt = tool.height || HAND_ART;
            const scale = TOOL_SCREEN / toolArt / camera.zoom;
            heldSprite.scale.set(scale);
            // Na palma: um pouco à frente e abaixo do topo da mão, que é onde
            // ela fecharia em volta da coisa.
            heldSprite.position.set(hx + TOOL_HOLD_X / camera.zoom, hy + TOOL_HOLD_Y / camera.zoom);
          }
        }
      }

      // Sinais visuais (corações, gotas, estrelas) subindo e desaparecendo.
      for (let i = feedback.length - 1; i >= 0; i--) {
        const signal = feedback[i]!;
        signal.life -= dt;
        if (signal.life <= 0) {
          particleLayer.removeChild(signal.sprite);
          signal.sprite.destroy();
          feedback.splice(i, 1);
          continue;
        }
        const t = 1 - signal.life / signal.maxLife;
        signal.sprite.position.y -= 14 * dt;
        signal.sprite.alpha = 1 - t * t;
        signal.sprite.scale.set(0.8 + t * 0.4);
      }

      // As falas, presas na cabeça de quem fala.
      const head = (speaker: number): { x: number; y: number } | null => {
        const slot = creatureSlots.get(speaker);
        if (!slot || slot.seen !== frameId) return null;
        // A plaquinha do nome mora logo acima da cabeça de quem está selecionada:
        // a fala sobe mais um andar.
        const chosen = speaker === input.selectedId;
        return {
          x: slot.container.position.x,
          y:
            slot.container.position.y -
            slot.size * (chosen ? NAME_LIFT : HEAD_TOP) -
            (chosen ? NAMEPLATE / camera.zoom : 0),
        };
      };
      const named = input.selectedId === null ? null : head(input.selectedId);
      tieMarks?.update(input.marks ?? [], head, camera.zoom, elapsed);
      bubbles?.update(
        dt,
        camera.zoom,
        head,
        named && {
          x: named.x,
          y: named.y + NAMEPLATE / camera.zoom,
          width: 70 / camera.zoom,
          height: NAMEPLATE / camera.zoom,
        },
      );

      // A tela do computador. Ela só acende quando alguém está aprendendo:
      // uma máquina que fica piscando sozinha no meio do mato é enfeite; uma
      // que acende quando a criatura chega é uma coisa acontecendo.
      if (screenLabel) {
        const { piece, text, picture } = screenLabel;
        const on = piece.wordTimer > 0;
        const written = input.screenText ?? '';
        text.visible = on && written !== '';
        picture.visible = on;
        if (on) {
          if (screenLabel.showing !== written) {
            screenLabel.showing = written;
            text.text = written;
            // Encolhe o que não couber no vidro: uma palavra vazando pela carcaça
            // estragaria a ilusão de que aquilo é uma tela.
            text.scale.set(1);
            const natural = text.width;
            text.scale.set(natural > 0 ? Math.min(0.5, screenLabel.width / natural) : 0.5);
          }
          picture.texture = pictureOf(
            piece.word,
            elapsed % (PICTURE_BEAT * 2) < PICTURE_BEAT ? 0 : 1,
          );
          // Pulsa de leve, como monitor velho.
          text.alpha = picture.alpha =
            (0.88 + Math.sin(elapsed * 6) * 0.1) * screenLabel.body.alpha;
        }
      }

      // Mudas crescendo.
      //
      // `sceneryList` é a MESMA lista que o mundo edita, então a muda plantada
      // engorda aqui sozinha, um pouquinho por quadro. Reconstruir o cenário
      // inteiro a cada quadro só para ver uma árvore crescer seria caro e sem
      // motivo — o que muda é uma escala.
      const veilX = isoX(selX, selY);
      const veilY = isoY(selX, selY) - selSize;
      const veilDepth = isoDepth(selX, selY);
      for (let i = 0; i < sceneryEntries.length; i++) {
        const entry = sceneryEntries[i]!;

        // A COPA ABRE para você ver quem escolheu. As criaturas gostam de árvore,
        // e a sua sumia atrás de uma justo quando você estava olhando para ela.
        const { sprite } = entry;
        const covers = (x: number, y: number, depth: number, wide = 0): boolean =>
          sprite.zIndex > depth &&
          Math.abs(sprite.x - x) < entry.halfWidth * 0.85 + wide &&
          y > sprite.y - entry.up &&
          y < sprite.y + entry.down + wide;
        const { clear } = input;
        const hides =
          (selFound && covers(veilX, veilY, veilDepth)) ||
          (clear !== undefined &&
            covers(
              isoX(clear.x, clear.y),
              isoY(clear.x, clear.y) - 24,
              isoDepth(clear.x, clear.y),
              26,
            ));
        const veil = hides ? VEIL_ALPHA : 1;
        if (sprite.alpha !== veil) {
          const next = lerp(sprite.alpha, veil, Math.min(1, dt * 7));
          sprite.alpha = Math.abs(next - veil) < 0.01 ? veil : next;
        }

        const piece = sceneryList[i];
        if (!piece || piece.growth === entry.growth) continue;
        entry.growth = piece.growth;
        const grown = entry.base * growthScale(piece.growth);
        // A muda cresce e o ALVO cresce junto: se a caixa ficasse com o
        // tamanho de quando ela nasceu, a árvore adulta seria clicável só no
        // pedacinho onde a muda estava.
        const ratio = grown / entry.scale;
        entry.scale = grown;
        entry.halfWidth *= ratio;
        entry.up *= ratio;
        entry.down *= ratio;
        if (i !== draggedScenery) entry.sprite.scale.set(entry.scale);
      }

      // Aviso de que a peça está cedendo: ela treme, cada vez mais forte, até
      // sair do chão. Sem isto, segurar uma árvore é meio segundo de nada
      // acontecendo — e ninguém segura até o fim uma coisa que não responde.
      const loosening = gestures?.liftIndex ?? null;
      if (loosening !== null && loosening !== lastLoosening) lastLoosening = loosening;
      if (lastLoosening !== null) {
        const entry = sceneryEntries[lastLoosening];
        const piece = sceneryList[lastLoosening];
        if (entry && piece) {
          const grip = loosening === null ? 0 : (gestures?.liftProgress ?? 0);
          const shiver = grip * grip * 2.2 * Math.sin(elapsed * 42);
          entry.sprite.position.set(
            isoX(piece.x, piece.y) + shiver,
            isoY(piece.x, piece.y) - grip * 2,
          );
          if (grip === 0) lastLoosening = null;
        } else {
          lastLoosening = null;
        }
      }

      // A peça que está na mão: sobe do chão, cresce um pouco e balança —
      // e o losango da casa embaixo diz, antes de largar, se ali dá.
      if (tileCursorG) {
        tileCursorG.clear();
        const entry = draggedScenery === null ? null : sceneryEntries[draggedScenery];
        if (draggedScenery !== null && entry) {
          const col = tileColOf(dragX);
          const row = tileRowOf(dragY);
          const fits = tileAcceptsDrop(col, row, draggedScenery);
          const anchorX = tileCenterX(col);
          const anchorY = tileCenterY(row);

          // No ar, pousada sobre a casa apontada. O balanço é o peso dela.
          const swing = Math.sin(elapsed * 5) * 2.5;
          entry.sprite.position.set(
            isoX(anchorX, anchorY) + swing,
            isoY(anchorX, anchorY) - LIFT_HEIGHT,
          );
          entry.sprite.zIndex = isoDepth(anchorX, anchorY) + LIFT_DEPTH_BONUS;
          entry.sprite.scale.set(entry.scale * 1.08);
          entry.sprite.alpha = fits ? 1 : 0.65;

          // O losango: um quadrado no container do chão já sai assim.
          tileCursorG
            .rect(col * TILE + 1, row * TILE + 1, TILE - 2, TILE - 2)
            .fill({ color: fits ? TILE_CURSOR_OK : TILE_CURSOR_NO, alpha: 0.22 })
            .stroke({ width: 2, color: fits ? TILE_CURSOR_OK : TILE_CURSOR_NO, alpha: 0.9 });
        }
      }

      // Vento na copa das árvores; sacudir soma um tranco por cima.
      // O VENTO, QUADRO A QUADRO.
      //
      // Cada planta anda pelos seis desenhos dela no seu próprio tempo. É
      // desenho, não deformação: antes o mundo inteiro balançava girando os
      // sprites alguns graus, o que dobra o pixel e borra a arte. Agora o
      // tronco fica parado e a copa se mexe porque foi DESENHADA se mexendo.
      for (const plant of windy) {
        const step = Math.floor(elapsed * WIND_SPEED + plant.phase) % plant.frames.length;
        const texture = plant.frames[step]!;
        if (plant.sprite.texture !== texture) plant.sprite.texture = texture;
      }

      // A árvore ainda tem o TRANCO de quando alguém a sacode: isso é um
      // acontecimento, não vento, e continua sendo torção.
      for (const tree of treeSprites) {
        if (tree.shake > 0) tree.shake = Math.max(0, tree.shake - dt * 2.2);
        tree.sprite.rotation = tree.shake * Math.sin(elapsed * 26) * 0.09;
      }

      // O reflexo na água nunca fica parado: ondula e respira com a superfície.
      for (const mirror of reflections) {
        const wobble = Math.sin(elapsed * 1.7 + mirror.phase);
        mirror.sprite.skew.x = wobble * 0.09;
        mirror.sprite.scale.y =
          -mirror.scale * (0.86 + Math.sin(elapsed * 1.1 + mirror.phase) * 0.06);
        mirror.sprite.alpha = 0.42 + wobble * 0.06;
      }

      // O toque: quem passa a mão no mato faz o mato balançar. O vento dele
      // já está nos quadros desenhados.
      for (const entry of tallProps) {
        entry.sprite.rotation = entry.view.sway * Math.sin(elapsed * 22) * 0.3;
      }

      // Ondas onde o jogador tocou a água.
      if (rippleG) {
        rippleG.clear();
        for (let i = ripples.length - 1; i >= 0; i--) {
          const wave = ripples[i]!;
          wave.life -= dt * 0.9;
          if (wave.life <= 0) {
            ripples.splice(i, 1);
            continue;
          }
          const radius = (1 - wave.life) * 34;
          // Círculo: a onda é redonda NA ÁGUA, e quem a achata é a matriz do
          // chão. Achatá-la aqui a deixaria girada, como a sombra ficava.
          rippleG
            .ellipse(wave.x, wave.y, radius * 0.72, radius * 0.72)
            .stroke({ width: 1.4, color: 0xcfe8f7, alpha: wave.life * 0.7 });
        }
      }

      // Arco-íris depois da chuva. É um ARCO — meia volta, com os pés no chão —
      // e só existe de dia: à noite não há sol para atravessar a água no ar.
      if (rainbowG) {
        rainbowG.clear();
        const daylight = 1 - input.darkness;
        if (input.rainbow > 0.01 && daylight > 0.25) {
          const colors = [0xef6b6b, 0xf0a94a, 0xf2e05a, 0x6fc46a, 0x5aa8e0, 0x9a7ad6];
          // No meio do jardim PROJETADO. Com as coordenadas cruas do mundo o
          // arco nascia fora do losango, como acontecia com a noite.
          const cx = isoX(options.worldWidth / 2, options.worldHeight / 2);
          const cy = isoY(options.worldWidth * 0.72, options.worldHeight * 0.72);
          // Círculo achatado: desenhamos meia circunferência e esprememos o Y.
          rainbowG.scale.set(1, RAINBOW_SQUASH);
          rainbowG.position.set(0, cy * (1 - RAINBOW_SQUASH));
          for (let i = 0; i < colors.length; i++) {
            rainbowG
              .arc(cx, cy, 380 - i * 13, Math.PI, Math.PI * 2)
              .stroke({ width: 13, color: colors[i]!, alpha: input.rainbow * daylight * 0.32 });
          }
        }
      }

      // Bichinhos de ambiente: borboletas, abelhas, pássaros, bichinhos.
      if (ambientLayer && ambientTextures.length > 0) {
        for (let i = 0; i < input.ambient.length; i++) {
          const being = input.ambient[i]!;
          let sprite = ambientSprites[i];
          if (!sprite) {
            sprite = new Sprite();
            sprite.anchor.set(0.5, being.kind > FIREFLY_KIND ? 0.95 : 0.5);
            // O vaga-lume é a própria luz: fica por cima da escuridão.
            (being.kind === FIREFLY_KIND ? (glowLayer ?? ambientLayer) : ambientLayer).addChild(
              sprite,
            );
            ambientSprites[i] = sprite;
          }
          const frames = ambientTextures[being.kind] ?? ambientTextures[0]!;
          // Pousado = asas fechadas; voando = bate asas.
          const frame = being.resting > 0 ? 1 : Math.sin(being.phase) > 0 ? 0 : 1;
          sprite.texture = frames[frame]!;
          sprite.position.set(
            isoX(being.x, being.y),
            isoY(being.x, being.y) - (being.resting > 0 ? 0 : 3),
          );
          sprite.visible = true;
          // Na chuva os insetos se recolhem; vaga-lumes só aparecem à noite,
          // pulsando devagar.
          if (being.kind === FIREFLY_KIND) {
            // Pisca devagar, cada um no seu ritmo, e só existe quando escurece.
            const pulse = 0.68 + Math.sin(being.phase * 0.7) * 0.32;
            sprite.alpha = Math.max(0, (input.darkness - 0.25) / 0.75) * pulse;
            sprite.scale.set(1 + pulse * 0.5);
          } else {
            sprite.alpha = being.kind <= 1 ? 1 - input.rain : 1;
            // Olha para onde vai. Os desenhos novos têm o pixel do mundo; os
            // antigos são miúdos e crescem um pouco para não sumir na grama.
            const across = being.vx - being.vy;
            const size = being.kind > FIREFLY_KIND ? FLORA_PIXEL : 1.5;
            const side =
              Math.abs(across) < 0.5 ? Math.sign(sprite.scale.x) || 1 : Math.sign(across);
            sprite.scale.set(side * size, size);
          }
        }
        for (let i = input.ambient.length; i < ambientSprites.length; i++) {
          ambientSprites[i]!.visible = false;
        }
      }

      // Poças no chão depois da chuva.
      if (puddleG) {
        puddleG.clear();
        for (const puddle of input.puddles) {
          puddleG
            .ellipse(puddle.x, puddle.y, 8 * puddle.life, 8 * puddle.life)
            .fill({ color: 0x5b90bd, alpha: 0.4 * puddle.life });
        }
      }

      // Chuva: gotas caindo na frente da câmera, não num quadrado do mapa.
      if (rainLayer && rainTextures.length > 0) {
        const wanted = Math.round(input.rain * 170);
        while (rainDrops.length < wanted) {
          const sprite = new Sprite(rainTextures[rainDrops.length % rainTextures.length]!);
          sprite.alpha = 0.65;
          rainLayer.addChild(sprite);
          rainDrops.push({
            sprite,
            x: viewLeft + Math.random() * viewWidth,
            y: viewTop + Math.random() * viewHeight,
            speed: 420 + Math.random() * 260,
          });
        }
        while (rainDrops.length > wanted) {
          const drop = rainDrops.pop()!;
          rainLayer.removeChild(drop.sprite);
          drop.sprite.destroy();
        }
        for (const drop of rainDrops) {
          drop.y += drop.speed * dt;
          drop.x += 40 * dt;
          // Saiu da vista — caiu embaixo, ou a câmera andou e deixou a gota
          // para trás: volta pelo topo. Chuva é o que se vê chovendo.
          const out =
            drop.y > viewTop + viewHeight ||
            drop.x > viewLeft + viewWidth ||
            drop.x < viewLeft ||
            drop.y < viewTop - viewHeight;
          if (out) {
            drop.y = viewTop - 10;
            drop.x = viewLeft + Math.random() * viewWidth;
          }
          drop.sprite.position.set(drop.x, drop.y);
        }
      }

      // A NOITE. Escurece a tela inteira, junto com a chuva, pela mesma camada.
      //
      // Fica fora do bloco da chuva de propósito: antes a escuridão só era
      // desenhada quando havia textura de gota carregada, então um tropeço no
      // carregamento das gotas levava junto o dia e a noite do jogo.
      // OS PODERES: o que está solto no jardim, e o anel do que está na sua mão.
      if (fx && powerG) {
        powerG.clear();
        const aim = powerAim();
        if (aim && handWorld.inside && aim.radius > 0) {
          fx.aim(handWorld.x, handWorld.y, aim.radius, aim.color, elapsed);
        }
        fx.update(dt, elapsed, input.forces, heightAt);
        for (let i = 0; i < sceneryEntries.length; i++) {
          const piece = sceneryList[i];
          if (!piece) continue;
          const burning = input.forces.fires.some(
            (fire) => fire.col === piece.col && fire.row === piece.row,
          );
          sceneryEntries[i]!.sprite.tint = burning ? CHARRED : 0xffffff;
        }
      }

      if (weatherTint) {
        weatherTint.clear();
        const nightAlpha = input.darkness * 0.78;
        const rainAlpha = input.rain * 0.4;
        if (nightAlpha + rainAlpha > 0.01) {
          // Uma margem de folga: a vista é recalculada por quadro, e sem ela um
          // arredondamento deixaria um fio de dia na borda da tela.
          weatherTint
            .rect(viewLeft - 8, viewTop - 8, viewWidth + 16, viewHeight + 16)
            .fill({ color: NIGHT_COLOR, alpha: Math.min(0.84, nightAlpha + rainAlpha) });
        }
        const flash = fx?.flashOf(input.forces) ?? 0;
        if (flash > 0.01) {
          weatherTint
            .rect(viewLeft - 8, viewTop - 8, viewWidth + 16, viewHeight + 16)
            .fill({ color: 0xf4f8ff, alpha: flash });
        }
      }

      // Poeirinha dos passos: sobe, desacelera e some.
      dustTimer -= dt;
      if (dustTimer <= 0) dustTimer = DUST_INTERVAL;
      for (let i = dust.length - 1; i >= 0; i--) {
        const particle = dust[i]!;
        particle.life -= dt;
        if (particle.life <= 0) {
          particleLayer.removeChild(particle.sprite);
          dustPool.push(particle.sprite);
          dust.splice(i, 1);
          continue;
        }
        particle.sprite.position.x += particle.vx * dt;
        particle.sprite.position.y += particle.vy * dt;
        particle.vy *= 0.92;
        particle.sprite.alpha = particle.life * 1.1;
      }

      // O QUE ESTÁ NO AR: cai, balança, pousa, descansa um instante e some — e
      // renasce em outro ponto da vista, no que for daquele lugar.
      for (const drift of drifts) {
        drift.phase += dt;
        if (drift.z > 0) {
          drift.z = Math.max(0, drift.z - drift.fall * dt);
        } else {
          drift.rest -= dt;
          if (drift.rest <= 0) scatter(drift, viewLeft, viewTop, viewWidth, viewHeight);
        }
        const wave = Math.sin(drift.phase * 1.3) * drift.sway;
        drift.sprite.position.set(
          isoX(drift.x, drift.y) + (wave * drift.z) / 120,
          isoY(drift.x, drift.y) - drift.z,
        );
        drift.sprite.alpha = drift.z > 0 ? 0.92 : clamp(drift.rest / 1.6, 0, 1) * 0.9;
      }

      // As luzes de noite: cristal e cogumelo azul acendem com a escuridão.
      for (const lamp of lamps) {
        const pulse = 0.82 + Math.sin(elapsed * 1.4 + lamp.phase) * 0.18;
        lamp.sprite.alpha = clamp((input.darkness - 0.15) / 0.6, 0, 1) * pulse;
      }
    },

    destroy(): void {
      destroyed = true;
      creatureSlots.clear();
      resourceSprites.length = 0;
      drifts.length = 0;
      clouds.length = 0;
      lamps.length = 0;
      dust.length = 0;
      dustPool.length = 0;
      ambientSprites.length = 0;
      rainDrops.length = 0;
      tallProps.length = 0;
      graveSprites.length = 0;
      treeSprites.length = 0;
      reflections.length = 0;
      ripples.length = 0;
      clips = new Map();
      wardrobe.dispose();
      if (app) {
        app.destroy(true, { children: true });
        app = null;
        worldLayer = null;
        bedLayer = null;
        landLayer = null;
        foamSprite = null;
        skySprite = null;
        cloudLayer = null;
        sceneryShadowG = null;
        groundCanvas = null;
        decorationLayer = null;
        resourceLayer = null;
        shadowG = null;
        selectionG = null;
        creatureLayer = null;
        particleLayer = null;
        bubbles = null;
        tieMarks = null;
        ambientLayer = null;
        glowLayer = null;
        rainLayer = null;
        puddleG = null;
        weatherTint = null;
        groundPropLayer = null;
        fx = null;
        standing = null;
        mist = null;
        powerG = null;
        groundPainter = null;
        groundTextures = null;
        rippleG = null;
        rainbowG = null;
        itemLayer = null;
        hiddenItemLayer = null;
        reflectionLayer = null;
      }
    },
  };
}
