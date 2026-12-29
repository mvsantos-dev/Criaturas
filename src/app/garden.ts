import { SystemScheduler, type World } from '@engine';
import { createUtilityBrain } from '@ai';
import { pack, unpack, type GardenRecord } from '@save';
import {
  createWorld,
  ambientSystem,
  ballSystem,
  dayNightSystem,
  forcesSystem,
  ForcesResource,
  NoisesResource,
  createForces,
  itemSystem,
  plantGrowthSystem,
  plantSpreadSystem,
  propSystem,
  sceneryGrowthSystem,
  weatherSystem,
  ModsResource,
  createMods,
} from '@world';
import {
  actionSystem,
  buddingSystem,
  carrySystem,
  climateSystem,
  confinementSystem,
  creatureIndexSystem,
  decisionSystem,
  eggSystem,
  emotionSystem,
  fearLearningSystem,
  foodIndexSystem,
  goalSystem,
  handReactionSystem,
  idleSystem,
  lineageSystem,
  metabolismSystem,
  movementSystem,
  observationSystem,
  orderSystem,
  planSystem,
  craftSystem,
  companySystem,
  machineSystem,
  partingSystem,
  Blood,
  Herb,
  HerbTrip,
  bloodSystem,
  herbSystem,
  PouchResource,
  createPouch,
  letGoOfMachines,
  regionSystem,
  RegionsResource,
  createRegions,
  pleaSystem,
  PleasResource,
  createPleas,
  registrySystem,
  biographySystem,
  discoverySystem,
  DiscoveriesResource,
  createDiscoveries,
  reproductionSystem,
  rewardSystem,
  sagaSystem,
  searchSystem,
  socialSystem,
  BeginningResource,
  ClassroomResource,
  MomentsResource,
  createBeginning,
  computerSystem,
  createClassroom,
  teachingSystem,
  tongueSystem,
  wonderSystem,
  giftSystem,
  stoneSystem,
  captivitySystem,
  dreadSystem,
  beastSystem,
  BurrowResource,
  LabResource,
  MailResource,
  Trasgo,
  createBurrow,
  createLab,
  createMail,
  letGoOfTrasgos,
  trasgoSystem,
  Ties,
  tiesSystem,
  washGarden,
  LairResource,
  createLair,
  SpeechwaysResource,
  createSpeechways,
  DictionaryResource,
  createDictionary,
  BrainResource,
  PlayerResource,
  DeathsResource,
  SpeechResource,
  ChronicleResource,
  createChronicle,
  SagaResource,
  createSaga,
  RegistryResource,
  createRegistry,
  LineagesResource,
  createLineages,
  WatchedResource,
  createWatched,
  FoodIndexResource,
  CreatureIndexResource,
  SpeciesResource,
  PHASE,
  chronicle,
  spawnCreatures,
} from '@simulation';

/**
 * O JARDIM INTEIRO, SEM TELA.
 *
 * Mundo, recursos e a ordem dos sistemas viviam dentro do composition root,
 * misturados com clique e cartão. Morar ali queria dizer que ninguém mais podia
 * montar o jogo DE VERDADE: cada teste remontava uma lista parecida, e media um
 * jardim parecido. Aqui há um só — o que o jogador joga é o que se mede, e é o
 * que se guarda e se reabre.
 */
export const WORLD_CONFIG = { width: 1300, height: 1300 } as const;
export const WORLD_SEED = 1337;
/**
 * UMA. O mundo começa com a primeira criatura da espécie — sem sexo, sem par e
 * sem história. Se ela morrer antes de brotar, a espécie acaba ali.
 */
const INITIAL_CREATURES = 1;
/** População a partir da qual a espécie ganha machos e fêmeas. */
const SEXUAL_THRESHOLD = 30;
export const FIXED_DT = 1 / 20;

export interface Garden {
  world: World;
  scheduler: SystemScheduler;
}

export function createGarden(seed: number): Garden {
  const world = createWorld(WORLD_CONFIG, seed, { biomes: true });
  // Sem sexo: a espécie começa assexuada e só ganha machos e fêmeas quando
  // a população cruzar o limiar.
  // E começa DENTRO DE UM OVO. A primeira coisa que o jogador vê não é uma
  // criatura andando: é uma casca parada no chão, com alguém lá dentro.
  spawnCreatures(world, INITIAL_CREATURES, {
    sex: 'none',
    ageFraction: 0.05,
    asEgg: true,
    ancestral: true,
    near: { x: WORLD_CONFIG.width / 2 + 45, y: WORLD_CONFIG.height / 2 + 45, radius: 70 },
  });
  world.setResource(BrainResource, createUtilityBrain());
  // O sangue só existe onde ele corre: num jardim sem o sistema dele, um veneno
  // engolido ficaria para sempre.
  world.register(Blood);
  world.register(Herb);
  world.register(HerbTrip);
  world.register(Trasgo);
  world.register(Ties);
  world.setResource(PlayerResource, { x: 0, y: 0, present: false });
  world.setResource(DeathsResource, []);
  world.setResource(SpeechResource, []);
  world.setResource(ClassroomResource, createClassroom());
  world.setResource(BeginningResource, createBeginning());
  world.setResource(MomentsResource, []);
  world.setResource(SpeechwaysResource, createSpeechways());
  world.setResource(DictionaryResource, createDictionary());
  world.setResource(ForcesResource, createForces());
  world.setResource(PleasResource, createPleas());
  world.setResource(NoisesResource, []);
  world.setResource(LairResource, createLair());
  world.setResource(ChronicleResource, createChronicle());
  // O historiador: olha o jardim de tempos em tempos e repara no que ninguém
  // anunciou — um grupo que se formou, um recorde, um costume.
  world.setResource(SagaResource, createSaga());
  world.setResource(RegistryResource, createRegistry());
  world.setResource(DiscoveriesResource, createDiscoveries());
  world.setResource(RegionsResource, createRegions());
  world.setResource(PouchResource, createPouch());
  world.setResource(BurrowResource, createBurrow());
  world.setResource(LabResource, createLab(seed));
  world.setResource(MailResource, createMail());
  world.setResource(ModsResource, createMods());
  world.setResource(LineagesResource, createLineages());
  world.setResource(WatchedResource, createWatched());
  world.setResource(SpeciesResource, {
    phase: PHASE.budding,
    threshold: SEXUAL_THRESHOLD,
    buds: 0,
  });
  chronicle(world, 'genesis', 'O jardim ganhou seu primeiro ovo', true);

  const scheduler = new SystemScheduler()
    .add(foodIndexSystem)
    .add(creatureIndexSystem)
    .add(eggSystem)
    .add(emotionSystem)
    .add(handReactionSystem)
    // Os milagres são sentidos ANTES de decidir: quem viu o fogo já corre.
    .add(wonderSystem)
    .add(giftSystem)
    .add(dreadSystem)
    .add(stoneSystem)
    .add(carrySystem)
    .add(fearLearningSystem)
    .add(observationSystem)
    .add(goalSystem)
    .add(sagaSystem)
    // O registro vem ANTES do luto: é ele quem lê os mortos do tique, e o luto
    // é quem esvazia a lista.
    .add(registrySystem)
    .add(lineageSystem)
    .add(socialSystem)
    // O que nasce entre duas: amizade, rivalidade, e quem imita quem.
    .add(tiesSystem)
    .add(teachingSystem)
    .add(computerSystem)
    .add(tongueSystem)
    .add(orderSystem)
    // Quem quer falar com você fala antes de se distrair com uma historinha.
    .add(pleaSystem)
    .add(planSystem)
    .add(craftSystem)
    // As cenas de duas: pega-pega, consolo, e o tapa de tédio.
    .add(companySystem)
    // As máquinas: quem está com sede, com frio ou sem nada para fazer.
    .add(machineSystem)
    // Doente, procura a folha que conhece — ou prova uma que não conhece.
    .add(herbSystem)
    // Quem está no fim da vida se deita, e quem gosta dela vem.
    .add(partingSystem)
    // Presa, ou puxando a pedra: isto manda mais que qualquer historinha.
    .add(captivitySystem)
    // E a fera manda mais que tudo.
    .add(beastSystem)
    // E o outro povo, que mora aqui.
    .add(trasgoSystem)
    .add(decisionSystem)
    .add(idleSystem)
    .add(movementSystem)
    .add(actionSystem)
    .add(reproductionSystem)
    .add(buddingSystem)
    // O sangue primeiro: é ele quem cobra, e o corpo é quem paga.
    .add(bloodSystem)
    .add(metabolismSystem)
    .add(climateSystem)
    .add(confinementSystem)
    // Julga DEPOIS de agir e metabolizar: a consequência precisa já ter
    // acontecido para ser creditada na intenção que a causou.
    .add(rewardSystem)
    .add(itemSystem)
    .add(ballSystem)
    .add(searchSystem)
    .add(weatherSystem)
    .add(forcesSystem)
    .add(dayNightSystem)
    .add(ambientSystem)
    .add(propSystem)
    .add(plantGrowthSystem)
    .add(plantSpreadSystem)
    .add(sceneryGrowthSystem)
    // Por último, quem só olha: o que foi este passo na vida de cada uma, e o que
    // nele nunca se tinha visto.
    .add(regionSystem)
    .add(biographySystem)
    .add(discoverySystem);

  return { world, scheduler };
}

/**
 * O que não se guarda: o cérebro é código, os dois índices são refeitos a cada
 * passo, e barulho e cartaz são do instante.
 */
const REMADE = [
  BrainResource,
  FoodIndexResource,
  CreatureIndexResource,
  NoisesResource,
  MomentsResource,
];

/** O jardim em dados. Aponta para o mundo VIVO: entregue ao banco na hora. */
export const packGarden = (world: World): GardenRecord => pack(world, REMADE);

/**
 * Reabre um jardim guardado.
 *
 * Primeiro faz um novo com a mesma semente e depois põe o guardado por cima.
 * Parece trabalho dobrado, e é de propósito: o que esta versão do jogo tem e o
 * registro não tinha já nasce no lugar.
 */
export function reopenGarden(record: GardenRecord): Garden {
  const garden = createGarden(record.world.seed);
  unpack(record, garden.world);
  // A mão de quem jogava da outra vez não está mais ali.
  garden.world.setResource(PlayerResource, { x: 0, y: 0, present: false });
  letGoOfMachines(garden.world);
  letGoOfTrasgos(garden.world);
  washGarden(garden.world);
  return garden;
}
