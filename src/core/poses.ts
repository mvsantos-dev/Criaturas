/**
 * Microcomportamentos: o que a criatura faz quando não está fazendo nada.
 *
 * Nenhum destes tem função mecânica. Não matam fome, não rendem pontos, não
 * mudam atributo nenhum. Existem porque um bicho que só anda em linha reta até
 * a comida parece um NPC esperando ordens, e um que para no meio do caminho
 * para cheirar uma flor parece vivo.
 *
 * O vocabulário mora aqui, no kernel, porque é a única coisa que a **simulação**
 * (que escolhe a pose) e o **renderer** (que a anima) precisam combinar entre
 * si — e nenhum dos dois pode importar do outro.
 */

export const POSE = {
  none: 0,
  /** Coça a cabeça. */
  scratch: 1,
  /** Espreguiça, alongando o corpo. */
  stretch: 2,
  /** Senta por alguns segundos. */
  sit: 3,
  /** Deita — de preferência na sombra. */
  lie: 4,
  /** Olha para o céu. */
  lookUp: 5,
  /** Abaixa e cheira uma flor. */
  sniff: 6,
  /** Congela, orelhas em pé, ouvindo alguma coisa. */
  listen: 7,
  /** Debruça para olhar a água (ou a própria sombra). */
  lookDown: 8,
  /** Se sacode inteira. */
  shake: 9,
  /** Rola no chão. */
  roll: 10,
  /** Se cata, se limpa. */
  groom: 11,
  /** Cava o chão. */
  dig: 12,
  /** Escorrega na beira da água e se recupera. */
  slip: 13,
  /** Fica parada olhando o nada. */
  ponder: 14,
  /** Brinca com uma folha. */
  play: 15,
  /** Se anima de repente, sem motivo. */
  perk: 16,
  /** Suspira. */
  sigh: 17,
  /** Encolhida de dor, depois de apanhar. */
  hurt: 18,
  /**
   * Sendo esfregada pelo jogador. Diferente de `groom`: aquilo é ela se
   * catando sozinha, isto é a esponja na mão de alguém.
   */
  bathe: 19,
  /** Comendo: a boca abre e fecha na fruta. */
  eat: 20,
  /**
   * RECUSANDO A COMIDA — vira a cara para a fruta que está na frente dela.
   *
   * O momento que faltava no jogo inteiro. A criatura comia ou não comia, e a
   * diferença entre "não estou com fome" e "isso me fez mal da última vez" era
   * invisível: nos dois casos ela simplesmente ia embora. Sem este instante, o
   * artista tinha duas tiras — recusar comida e negar comida — sem lugar nenhum
   * onde caber, porque não existia recusa no mundo para elas desenharem.
   */
  refuse: 21,
  // --- Falando COM VOCÊ -------------------------------------------------
  // Da `ask` em diante, todas são de um pedido em curso (`simulation/pleas`).
  /** Estende as mãos para você. */
  ask: 22,
  askFood: 23,
  askWater: 24,
  /** Aflita: é por outra pessoa, ou é grave. */
  askHelp: 25,
  /** Acena de longe: vem cá, vem ver. */
  beckon: 26,
  /** Põe uma coisa diante de você. */
  offer: 27,
  /** Olha para o céu e fala com ele. */
  pray: 28,
  thank: 29,
  // --- Fazendo coisas com as coisas -------------------------------------
  /** Enterra uma semente. */
  plant: 30,
  /** Puxa o galho com um graveto. */
  pull: 31,
  /** Vira e revira uma coisa nova. */
  examine: 32,
  /** Mostra o que conseguiu, de peito cheio. */
  proud: 33,
  // --- Com a bola --------------------------------------------------------
  /** Arma o pé e chuta. */
  kick: 34,
  /** Pula e cabeceia. */
  header: 35,
  /** Segura a bola que chegou, antes de devolver. */
  trap: 36,
  /** Comemora. */
  cheer: 37,
  // --- O que a sua mão faz com ela ---------------------------------------
  /** Ri de cócegas. */
  laugh: 38,
  /** Levou um tapa. */
  slapped: 39,
  // --- Com medo ----------------------------------------------------------
  /** Congela no lugar. */
  freeze: 40,
  /** Esconde o rosto quando a sua mão chega perto. */
  cower: 41,
  /** Desmaia de susto. */
  faint: 42,
  /** Grita por alguém. */
  scream: 43,
  /** Chora de medo. */
  weep: 44,
  /** Desistiu: se encolhe num canto. */
  huddle: 45,
  /** Implora, de olho em você. */
  beg: 46,
  /** Se põe na frente, de peito aberto. */
  brave: 47,
  // --- E com as pedras ---------------------------------------------------
  /** Empurra uma pedra maior que ela. */
  push: 48,
  /** Os braços em volta de alguém que precisa. */
  hug: 49,
} as const;

export type PoseId = (typeof POSE)[keyof typeof POSE];

export const POSE_COUNT = 49;

/** Quanto tempo cada pose dura, em segundos. */
export const POSE_DURATION: readonly number[] = [
  0, // none
  1.6, // scratch
  1.8, // stretch
  4.5, // sit
  7, // lie
  2.4, // lookUp
  2.2, // sniff
  2, // listen
  2.6, // lookDown
  1.1, // shake
  1.8, // roll
  3.2, // groom
  2.4, // dig
  1.2, // slip
  5, // ponder
  3, // play
  1, // perk
  1.6, // sigh
  3, // hurt
  0.5, // bathe — enquanto a esponja passa, e nem um segundo a mais
  0.8, // eat
  1.4, // refuse — vira a cara e mantém, tempo de o jogador entender
  2, // ask
  2, // askFood
  2, // askWater
  2, // askHelp
  2, // beckon
  2, // offer
  2, // pray
  2, // thank
  2.6, // plant
  1.8, // pull
  2.4, // examine
  1.8, // proud
  0.7, // kick
  0.6, // header
  0.6, // trap
  1.5, // cheer
  1.3, // laugh
  1.5, // slapped
  0.9, // freeze
  1.8, // cower
  4.5, // faint
  1.6, // scream
  3, // weep
  5, // huddle
  2.4, // beg
  1.8, // brave
  2, // push
];

/** Nome legível — usado nos relatórios de observação, não na tela. */
export const POSE_NAMES: readonly string[] = [
  'nada',
  'se coça',
  'espreguiça',
  'senta',
  'deita',
  'olha o céu',
  'cheira uma flor',
  'para e escuta',
  'olha a água',
  'se sacode',
  'rola no chão',
  'se limpa',
  'cava',
  'escorrega',
  'fica pensando',
  'brinca com uma folha',
  'se anima',
  'suspira',
  'encolhida de dor',
  'tomando banho',
  'comendo',
  'recusando a comida',
  'pedindo alguma coisa',
  'pedindo comida',
  'pedindo água',
  'pedindo ajuda',
  'chamando você',
  'oferecendo um presente',
  'olhando para o céu e falando',
  'agradecendo',
  'plantando',
  'puxando um galho',
  'examinando uma coisa',
  'orgulhosa',
  'chutando a bola',
  'cabeceando a bola',
  'segurando a bola',
  'comemorando',
  'rindo de cócegas',
  'levou um tapa',
  'congelada de susto',
  'escondendo o rosto de você',
  'desmaiada',
  'gritando por alguém',
  'chorando de medo',
  'encolhida num canto',
  'implorando',
  'enfrentando',
  'empurrando uma pedra',
];

/**
 * As poses que NÃO nascem do ócio.
 *
 * As outras são microcomportamento: a criatura escolhe, e o sistema de ócio as
 * sorteia quando não há nada acontecendo. Estas vêm do mundo ou de uma decisão — a
 * esponja na mão do jogador, a fruta na boca, um pedido a você — e por isso o ócio
 * não pode sorteá-las nem interrompê-las.
 */
export const FORCED_POSES: readonly number[] = [
  POSE.bathe,
  POSE.eat,
  POSE.refuse,
  POSE.ask,
  POSE.askFood,
  POSE.askWater,
  POSE.askHelp,
  POSE.beckon,
  POSE.offer,
  POSE.pray,
  POSE.thank,
  POSE.plant,
  POSE.pull,
  POSE.examine,
  POSE.proud,
  POSE.kick,
  POSE.header,
  POSE.trap,
  POSE.cheer,
  POSE.laugh,
  POSE.slapped,
  POSE.freeze,
  POSE.cower,
  POSE.faint,
  POSE.scream,
  POSE.weep,
  POSE.huddle,
  POSE.beg,
  POSE.brave,
  POSE.push,
  POSE.hug,
];
