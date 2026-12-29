import { create } from 'zustand';
import { MEANING, TOOL, isPower, type Look, type ModPack } from '@core';
import type { ScoredOption } from '@ai';
import type {
  Web,
  TrasgoCard,
  BeginningView,
  Brood,
  ChronicleEntry,
  ComputerView,
  CreatureSnapshot,
  FindCard,
  GeneLine,
  LabView,
  AddReply,
  LeaveReply,
  ModView,
  PlaceReply,
  MailView,
  PassportView,
  WelcomeReply,
  MixReply,
  Mixture,
  Recipe,
  SampleReply,
  Grave,
  Key,
  Life,
  LineageRecord,
  Moment,
  News,
  PersonLine,
  RegionCard,
} from '@simulation';

/**
 * Estado EXCLUSIVO de UI. Não guarda dados da simulação em si — apenas
 * controles de interface, seleção e um retrato (snapshot) da criatura
 * selecionada, atualizado pelo composition root a cada poucos quadros.
 */
/**
 * As MARCHAS DO TEMPO.
 *
 * Iam até 4×, que serve para não esperar a criatura atravessar o jardim. Não
 * serve para o que este jogo é: um jardim que se quer deixar rodando e ao qual
 * se volta para ver o que aconteceu. Gerações, tradições e amizades levam
 * horas de tempo de jardim — em 4× isso ainda é uma tarde inteira de tempo de
 * gente.
 *
 * O passo da simulação não muda com a marcha: o que muda é quantos passos
 * cabem num segundo real. O jardim em 32× é o MESMO jardim, só visto depressa.
 */
export type SimulationSpeed = 0 | 1 | 2 | 4 | 8 | 16 | 32;

/** As marchas na ordem em que aparecem no controle. */
export const SPEEDS: readonly SimulationSpeed[] = [1, 2, 4, 8, 16, 32];

export interface SimulationStats {
  tick: number;
  population: number;
  eggs: number;
  plants: number;
  items: number;
  /** 0 = dia claro, 1 = noite fechada. */
  darkness: number;
  /** 0 = tempo bom, 1 = chovendo forte. */
  rain: number;
}

/** O minimapa: a ilha desenhada uma vez e a conta que põe o mundo em cima dela. */
export interface MapView {
  image: HTMLCanvasElement;
  toMap(x: number, y: number): [number, number];
  toWorld(mapX: number, mapY: number): [number, number];
}

export interface MapDot {
  id: number;
  x: number;
  y: number;
  color: number;
  egg: boolean;
}

/** Um jardim na estante. */
export interface GardenCard {
  id: string;
  current: boolean;
  touched: number;
  tick: number;
  population: number;
  eggs: number;
  lineages: number;
  look: Look | null;
}

/** Uma palavra delas, no seu caderno. */
export interface NotebookWord {
  form: string;
  /** Quantas vezes você a ouviu. */
  times: number;
  /** O que quer dizer; `null` enquanto você não sabe. */
  text: string | null;
  /** Onde você a ouviu — a pista. */
  scene: string;
  /** Os palpites que cabem naquela cena, quando ainda não se sabe. */
  guesses: ReadonlyArray<{ meaning: number; text: string }>;
  by: string;
  /** De cada dez criaturas, quantas dizem assim. */
  share: number;
}

export interface Language {
  words: NotebookWord[];
  /** Quantas coisas o jardim já sabe dizer, e de quantas você já sabe o nome. */
  spoken: number;
  known: number;
  /** O nome que deram a você, se já deram e você já ouviu. */
  yourName: string | null;
}

/** A etiqueta que acompanha a mão: o que este clique faria. */
export interface HandHint {
  text: string;
  /** O que o botão direito mandaria quem está escolhida fazer. */
  order?: string;
  tone?: 'harm' | 'idle';
  /** Para que a coisa serve, ou o que ela está pensando. */
  note?: string;
  /** Há um objeto na mão: a etiqueta aparece com o botão apertado. */
  drag?: boolean;
}

/** Alguém falando com você: o que diz, o que mostra, e quanto ainda espera. */
export interface PleaCard {
  id: number;
  name: string;
  look: Look;
  stage: 0 | 1 | 2;
  said: string;
  means: string | null;
  shows: string;
  /** 1 = acabou de chegar, 0 = vai desistir. */
  hope: number;
  thanking: boolean;
}

/** Uma palavra da sua voz: em português, e na língua delas se você já a decifrou. */
export interface VoiceWord {
  meaning: number;
  text: string;
  native: string | null;
}

/** A tela grande do computador: a máquina, e o que cada aluna acabou de dizer. */
export interface ComputerCard extends ComputerView {
  said: Readonly<Record<number, string>>;
}

/** Você falando com elas por escrito. */
export interface SpeechCard {
  open: boolean;
  /** O que aconteceu com a última frase. */
  answers: ReadonlyArray<{ id: number; name: string; text: string; went: boolean }>;
  /** Você disse um nome novo, com uma coisa debaixo da mão. */
  naming: { word: number; was: string; text: string } | null;
  /** As palavras que alguém por aqui entende: um toque e estão na frase. */
  verbs: readonly string[];
  nouns: readonly string[];
}

/** O passo em que se está, de quem acabou de chegar no jogo. */
export interface BeginningCard extends BeginningView {
  of: number;
}

/** Uma coisa que acabou de acontecer e merece um cartaz. */
export interface MomentCard extends Moment {
  key: number;
  look?: Look;
  stage?: 0 | 1 | 2;
}

/** As ordens que se dão pelo painel, sem apontar para nada. */
export interface OrderButton {
  key: string;
  text: string;
  kind: number;
}

/**
 * O QUE A INTERFACE PODE PEDIR AO JARDIM.
 *
 * A interface não conhece o mundo, só esta lista. Quem a preenche é o
 * composition root; até lá, ninguém atende — e nada quebra.
 */
export interface GardenActions {
  /** Leu o que aconteceu na ausência; com um número, vai até aquela. */
  closeReturn(id?: number): void;
  select(id: number): void;
  release(): void;
  rename(id: number, name: string): boolean;
  follow(id: number | null): void;
  call(id: number): void;
  goTo(x: number, y: number): void;
  toggleSound(): void;
  /** Pede a lista da estante; ela chega em `gardens`. */
  listGardens(): void;
  openGarden(id: string): void;
  plantGarden(): void;
  forgetGarden(id: string): void;
  /** Abre o livro na vida de alguém, viva ou não. `null` volta para a lista. */
  readLife(serial: number | null): void;
  /** As descobertas novas foram lidas. */
  readFinds(): void;
  /** Arrisca o que uma palavra delas quer dizer. */
  guessWord(form: string, meaning: number): boolean;
  /** Mandar quem está no painel. A resposta aparece em cima dela. */
  order(key: string): void;
  /** Os botões da máquina. */
  pressKey(key: Key): void;
  toggleScreen(): void;
  openComputer(): void;
  leaveComputer(): void;
  /** Dá outra palavra a uma coisa. `false`: já existe. */
  renameWord(word: number, text: string): boolean;
  /** Você disse isto. */
  speak(text: string): void;
  openSpeech(open: boolean): void;
  /** Era mesmo o nome da coisa? */
  confirmNaming(yes: boolean): void;
  /** O primeiro nome, dado com ela ainda no ovo. */
  christen(id: number, name: string): boolean;
  skipBeginning(): void;
  /** O laboratório. Com `id`, tira um fio dela e já o põe na bancada. */
  openLab(open: boolean, id?: number): void;
  takeSample(id: number): SampleReply;
  dropSample(id: number): void;
  readMixture(a: number, b: number | null, recipe: Recipe): Mixture | null;
  mix(a: number, b: number | null, recipe: Recipe): MixReply;
  /** Os mods deste jardim. */
  openMods(open: boolean): void;
  addMod(pack: ModPack): AddReply;
  setMod(id: string, on: boolean): void;
  removeMod(id: string): void;
  placeModThing(variant: number): PlaceReply;
  /** O correio. Com `id`, já com o cartão dela na mesa. */
  openMail(open: boolean, id?: number): void;
  /** Alguém bate à porta: abre o correio com quem está neste código. */
  knock(code: string): void;
  nameGarden(text: string): void;
  issuePassport(id: number): { code: string; view: PassportView } | null;
  sendAway(id: number): { reply: LeaveReply; code: string };
  readPassport(code: string): PassportView | null;
  welcome(code: string): WelcomeReply;
  keepHair(code: string): SampleReply;
}

const NOBODY: GardenActions = {
  closeReturn: () => {},
  select: () => {},
  release: () => {},
  rename: () => false,
  follow: () => {},
  call: () => {},
  goTo: () => {},
  toggleSound: () => {},
  listGardens: () => {},
  openGarden: () => {},
  plantGarden: () => {},
  forgetGarden: () => {},
  readLife: () => {},
  readFinds: () => {},
  guessWord: () => false,
  order: () => {},
  pressKey: () => {},
  toggleScreen: () => {},
  openComputer: () => {},
  leaveComputer: () => {},
  renameWord: () => false,
  speak: () => {},
  openSpeech: () => {},
  confirmNaming: () => {},
  christen: () => false,
  skipBeginning: () => {},
  openLab: () => {},
  takeSample: () => 'gone',
  dropSample: () => {},
  readMixture: () => null,
  mix: () => 'gone',
  openMods: () => {},
  addMod: () => 'full',
  setMod: () => {},
  removeMod: () => {},
  placeModThing: () => 'nowhere',
  openMail: () => {},
  knock: () => {},
  nameGarden: () => {},
  issuePassport: () => null,
  sendAway: () => ({ reply: 'gone', code: '' }),
  readPassport: () => null,
  welcome: () => 'broken',
  keepHair: () => 'gone',
};

export const SILENT: SpeechCard = { open: false, answers: [], naming: null, verbs: [], nouns: [] };

export interface Stock {
  have: number;
  most: number;
}

export interface CrateCard {
  regions: readonly RegionCard[];
  open: readonly number[];
}

/** A volta: primeiro o tempo passa, depois se conta. */
export type ComebackCard =
  | { phase: 'passing'; gone: string; done: number }
  | {
      phase: 'told';
      gone: string;
      lived: string;
      news: readonly News[];
      /** Quem notou que você voltou. */
      host: string | null;
    };

/** O laboratório, com o fio que já chega na bancada. */
export interface LabCard extends LabView {
  focus: number | null;
}

/** O correio, com quem se quer mandar ou com o código de quem está batendo à porta. */
export interface MailCard extends MailView {
  focus: number | null;
  arriving: string | null;
}

interface UiState {
  isRunning: boolean;
  speed: SimulationSpeed;
  stats: SimulationStats;
  selectedId: number | null;
  /**
   * O GRUPO selecionado pelo retângulo. `selectedId` continua sendo quem
   * aparece na ficha — uma ficha só cabe uma criatura —, mas as ordens valem
   * para todos daqui.
   */
  selectedIds: number[];
  followId: number | null;
  selected: CreatureSnapshot | null;
  /** As últimas coisas que aconteceram, para o sussurro no canto. */
  recent: ChronicleEntry[];
  /** O livro inteiro, da mais recente para a mais antiga. */
  book: ChronicleEntry[];
  /**
   * A ferramenta na mão, índice em `TOOL` de @core.
   *
   * É o único estado de interface que muda o significado de um clique no
   * mundo — e por isso mora aqui, onde o cinto escreve e o jogo lê.
   */
  tool: number;
  /** Do que se acaba, quantas já há no jardim e quantas cabem, por ferramenta. */
  stock: Readonly<Record<number, Stock>>;
  /** A caixa de máquinas: o que já chegou, e que lugares ainda têm névoa. */
  crate: CrateCard;
  crateOpen: boolean;
  /** As folhas no bolso, na ordem das ervas. */
  leaves: readonly number[];
  pouchOpen: boolean;
  /** A névoa por cima do mapa pequeno; `null` quando não sobrou nenhuma. */
  veil: HTMLCanvasElement | null;
  /** A última ferramenta e o último poder pedem páginas diferentes no celular. */
  page: 'tools' | 'powers';
  /** O que a sua voz diz quando você fala. */
  voiceWord: number;
  voiceWords: readonly VoiceWord[];
  hint: HandHint | null;
  pleas: PleaCard[];
  orders: readonly OrderButton[];
  /** A máquina, com você na frente dela. `null`: ninguém está olhando. */
  computer: ComputerCard | null;
  speech: SpeechCard;
  beginning: BeginningCard | null;
  moments: readonly MomentCard[];
  comeback: ComebackCard | null;
  /** O trasgo que você está olhando. */
  rival: TrasgoCard | null;
  /** Os ovos, do que falta menos ao que falta mais. */
  broods: readonly Brood[];
  /**
   * O painel de dentro da cabeça dela, ligado ou desligado.
   *
   * Fica desligado por padrão, e é assim que tem de ser: o jogo é olhar o
   * jardim e não entender tudo. Mas quem está construindo o bicho precisa poder
   * abrir a tampa e ver a conta que ele acabou de fazer.
   */
  debug: boolean;
  /** A última conta do cérebro da criatura observada, para o painel. */
  thinking: { options: ScoredOption[]; tick: number } | null;
  /** O laboratório, quando aberto. */
  lab: LabCard | null;
  mail: MailCard | null;
  mods: ModView[] | null;
  /** O livro está aberto? Só então vale a pena copiar linhagens e pedras. */
  bookOpen: boolean;
  lineages: LineageRecord[];
  graves: Grave[];
  /** Todas as que o jardim lembra, e a vida aberta agora. */
  people: PersonLine[];
  /** Quem é de quem. */
  web: Web;
  reading: number | null;
  life: Life | null;
  finds: FindCard[];
  /** Descobertas que ninguém leu ainda. */
  fresh: number;
  genes: GeneLine[];
  language: Language;
  map: MapView | null;
  dots: MapDot[];
  /** O pedaço do mundo que a tela mostra, já em pixels da miniatura. */
  frame: { x: number; y: number; width: number; height: number };
  muted: boolean;
  /** A estante. `null`: este navegador não deixa guardar. */
  gardens: GardenCard[] | null;
  /** Outra aba já cuida deste jardim; esta não guarda nada. */
  visiting: boolean;
  actions: GardenActions;
  setBookOpen: (open: boolean) => void;
  setAncestry: (lineages: LineageRecord[], graves: Grave[]) => void;
  setAlbum: (
    album: Partial<Pick<UiState, 'people' | 'web' | 'reading' | 'life' | 'finds' | 'genes'>>,
  ) => void;
  setFresh: (fresh: number) => void;
  setLanguage: (language: Language) => void;
  setMap: (map: MapView | null) => void;
  setMapState: (dots: MapDot[], frame: UiState['frame']) => void;
  setMuted: (muted: boolean) => void;
  setGardens: (gardens: GardenCard[] | null) => void;
  setVisiting: (visiting: boolean) => void;
  setActions: (actions: GardenActions) => void;
  setRunning: (running: boolean) => void;
  setThinking: (thinking: { options: ScoredOption[]; tick: number } | null) => void;
  toggleDebug: () => void;
  toggleRunning: () => void;
  setSpeed: (speed: SimulationSpeed) => void;
  setStats: (stats: SimulationStats) => void;
  setSelectedId: (id: number | null) => void;
  setSelectedIds: (ids: number[]) => void;
  /** O grupo se desfaz; a companheira do painel fica. */
  dismissGroup: () => void;
  setFollowId: (id: number | null) => void;
  setSelected: (snapshot: CreatureSnapshot | null) => void;
  setChronicle: (recent: ChronicleEntry[], book: ChronicleEntry[]) => void;
  setTool: (tool: number) => void;
  setPage: (page: 'tools' | 'powers') => void;
  setStock: (stock: Readonly<Record<number, Stock>>) => void;
  setCrate: (crate: CrateCard) => void;
  setLeaves: (leaves: readonly number[]) => void;
  setPouchOpen: (open: boolean) => void;
  setCrateOpen: (open: boolean) => void;
  setVeil: (veil: HTMLCanvasElement | null) => void;
  setVoiceWord: (meaning: number) => void;
  setVoiceWords: (words: readonly VoiceWord[]) => void;
  setHint: (hint: HandHint | null) => void;
  setPleas: (pleas: PleaCard[]) => void;
  setOrders: (orders: readonly OrderButton[]) => void;
  setComputer: (computer: ComputerCard | null) => void;
  setSpeech: (speech: Partial<SpeechCard>) => void;
  setBeginning: (beginning: BeginningCard | null) => void;
  addMoments: (moments: readonly MomentCard[]) => void;
  nextMoment: () => void;
  setBroods: (broods: readonly Brood[]) => void;
  setComeback: (comeback: ComebackCard | null) => void;
  setRival: (rival: TrasgoCard | null) => void;
  setLab: (lab: LabCard | null) => void;
  setMail: (mail: MailCard | null) => void;
  setMods: (mods: ModView[] | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  isRunning: true,
  speed: 1,
  stats: { tick: 0, population: 0, eggs: 0, plants: 0, items: 0, darkness: 0, rain: 0 },
  selectedId: null,
  selectedIds: [],
  followId: null,
  selected: null,
  recent: [],
  book: [],
  // A mão aberta é o começo: pegar as coisas é o gesto mais antigo do jogo.
  tool: TOOL.hand,
  page: 'tools',
  stock: {},
  crate: { regions: [], open: [] },
  crateOpen: false,
  leaves: [],
  pouchOpen: false,
  veil: null,
  voiceWord: MEANING.look,
  voiceWords: [],
  hint: null,
  pleas: [],
  orders: [],
  computer: null,
  speech: SILENT,
  beginning: null,
  moments: [],
  broods: [],
  comeback: null,
  rival: null,
  debug: false,
  thinking: null,
  lab: null,
  mail: null,
  mods: null,
  bookOpen: false,
  lineages: [],
  graves: [],
  people: [],
  web: { nodes: [], links: [] },
  reading: null,
  life: null,
  finds: [],
  fresh: 0,
  genes: [],
  language: { words: [], spoken: 0, known: 0, yourName: null },
  map: null,
  dots: [],
  frame: { x: 0, y: 0, width: 0, height: 0 },
  muted: false,
  gardens: [],
  visiting: false,
  actions: NOBODY,
  setBookOpen: (open) => set({ bookOpen: open }),
  setAncestry: (lineages, graves) => set({ lineages, graves }),
  setAlbum: (album) => set(album),
  setFresh: (fresh) => set({ fresh }),
  setLanguage: (language) => set({ language }),
  setMap: (map) => set({ map }),
  setMapState: (dots, frame) => set({ dots, frame }),
  setMuted: (muted) => set({ muted }),
  setGardens: (gardens) => set({ gardens }),
  setVisiting: (visiting) => set({ visiting }),
  setActions: (actions) => set({ actions }),
  toggleRunning: () => set((state) => ({ isRunning: !state.isRunning })),
  toggleDebug: () => set((state) => ({ debug: !state.debug, thinking: null })),
  setThinking: (thinking) => set({ thinking }),
  setRunning: (running) => set({ isRunning: running }),
  setSpeed: (speed) => set({ speed }),
  setStats: (stats) => set({ stats }),
  // Uma ficha por vez: a dela e a do trasgo moram no mesmo canto.
  setSelectedId: (id) =>
    set({
      selectedId: id,
      selectedIds: id === null ? [] : [id],
      ...(id === null ? {} : { rival: null }),
    }),
  dismissGroup: () => set({ selectedIds: [] }),
  setSelectedIds: (ids) => set({ selectedIds: ids, selectedId: ids[0] ?? null }),
  setFollowId: (id) => set({ followId: id }),
  setSelected: (snapshot) => set({ selected: snapshot }),
  setChronicle: (recent, book) => set({ recent, book }),
  setTool: (tool) =>
    set((state) => ({
      tool,
      page: isPower(tool) ? 'powers' : tool === TOOL.hand ? state.page : 'tools',
    })),
  setPage: (page) => set({ page }),
  setStock: (stock) => set({ stock }),
  setCrate: (crate) => set({ crate }),
  // Uma janela de cada vez: as duas moram no mesmo canto.
  setCrateOpen: (crateOpen) => set(crateOpen ? { crateOpen, pouchOpen: false } : { crateOpen }),
  setLeaves: (leaves) => set({ leaves }),
  setPouchOpen: (pouchOpen) => set(pouchOpen ? { pouchOpen, crateOpen: false } : { pouchOpen }),
  setVeil: (veil) => set({ veil }),
  setVoiceWord: (voiceWord) => set({ voiceWord }),
  setVoiceWords: (voiceWords) => set({ voiceWords }),
  setHint: (hint) => set({ hint }),
  setPleas: (pleas) => set({ pleas }),
  setOrders: (orders) => set({ orders }),
  setComputer: (computer) => set({ computer }),
  setBeginning: (beginning) => set({ beginning }),
  // Numa marcha rápida não se acumula uma hora de cartazes.
  addMoments: (moments) =>
    set((state) => ({ moments: [...state.moments, ...moments].slice(0, 5) })),
  setBroods: (broods) => set({ broods }),
  setComeback: (comeback) => set({ comeback }),
  setRival: (rival) => set({ rival }),
  // Uma janela por vez: abrir uma fecha as outras duas.
  setLab: (lab) => set(lab ? { lab, mail: null, mods: null } : { lab }),
  setMail: (mail) => set(mail ? { mail, lab: null, mods: null } : { mail }),
  setMods: (mods) => set(mods ? { mods, lab: null, mail: null } : { mods }),
  nextMoment: () => set((state) => ({ moments: state.moments.slice(1) })),
  setSpeech: (speech) => set((state) => ({ speech: { ...state.speech, ...speech } })),
}));
