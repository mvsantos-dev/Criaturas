// Sistemas (use cases) que aplicam as regras a cada tick + projeções e comandos.

export { movementSystem } from './systems/movementSystem';
export { emotionSystem } from './systems/emotionSystem';
export { decisionSystem } from './systems/decisionSystem';
export { actionSystem } from './systems/actionSystem';
export { metabolismSystem } from './systems/metabolismSystem';
export { reproductionSystem } from './systems/reproductionSystem';
export { foodIndexSystem, FoodIndexResource } from './foodIndex';
export { creatureIndexSystem, CreatureIndexResource } from './creatureIndex';
export { BrainResource } from './brainResource';
export { PlayerResource } from './player';
export type { PlayerPresence } from './player';
export { spawnCreatures } from './spawnCreatures';
export { writeCreatureBuffer } from './creatureRender';
export { readCreatureSnapshot } from './creatureSnapshot';
export type { CreatureSnapshot } from './creatureSnapshot';
export { handReactionSystem } from './systems/handReactionSystem';
export { carrySystem } from './systems/carrySystem';
export { fearLearningSystem } from './systems/fearLearningSystem';
export { observationSystem } from './systems/observationSystem';
export { goalSystem, Goal, goalSpot, goalText, hasGoal } from './systems/goalSystem';
export { sagaSystem, SagaResource, createSaga } from './systems/sagaSystem';
export { searchSystem, DiscoveryResource } from './systems/searchSystem';
export { rewardSystem } from './systems/rewardSystem';
export { idleSystem } from './systems/idleSystem';
export { confinementSystem } from './systems/confinementSystem';
export { planSystem, Plan } from './systems/planSystem';
export { socialSystem, DeathsResource } from './systems/socialSystem';
export type { Death } from './systems/socialSystem';
export {
  Order,
  ORDER,
  orderSystem,
  issueOrder,
  clearOrder,
  orderOf,
  reluctance,
  willingness,
  RELUCTANCE_TEXT,
  ORDER_TEXT,
} from './orders';
export type { Reluctance } from './orders';
export { Faith, faithOf, aweOf, behold, witness, wonderSystem, DEVOUT } from './faith';
export {
  bringLife,
  shapeLand,
  castBolt,
  castSky,
  bless,
  speakFromAbove,
  grasps,
  congregation,
  VOICE_WORDS,
} from './powerActions';
export type { BlessReply, Hearing } from './powerActions';
export { judge, lastDeed, DEED_TEXT } from './training';
export { MAX_STONES, WALL_STEP, cage, crumble, dropStone, stoneAt, stoneSystem } from './stones';
export type { StoneReply } from './stones';
export { Captive, captiveFor, captivitySystem, inTheCage, isCaptive, openedBy } from './captivity';
export { Touch, passedToYou, rallyNear } from './ballPlay';
export { Company, companyOf } from './company';
export { companySystem } from './scenes';
export { Ties, readMarks, readTies, readWeb, tieWith, tiesOf, tiesSystem } from './ties';
export type { TieView, TiesView, Web } from './ties';
export {
  Machine,
  Visit,
  countMachines,
  dropMachine,
  fireAt,
  grabMachine,
  isRunning,
  letGoOfMachines,
  machineAt,
  moveMachine,
  placeMachine,
  pressMachine,
  putAway,
  readMachines,
} from './machines';
export type { MachineCard, MachineReply, Press } from './machines';
export { machineSystem } from './systems/machineSystem';
export {
  RegionsResource,
  createRegions,
  isOpen,
  misty,
  readRegions,
  regionSystem,
} from './regions';
export type { RegionCard, Regions } from './regions';
export { COWED, Dread, dreadCard, dreadOf, dreadSystem, onlookers, terrify } from './dread';
export { roar, slap, tickle } from './terror';
export type { SlapReply } from './terror';
export {
  LairResource,
  beastOf,
  beastSystem,
  createLair,
  dismissBeast,
  looseBeast,
  slapBeast,
} from './beast';
export type { Beast } from './beast';
export {
  PLEA,
  Plea,
  PleasResource,
  comeThank,
  createPleas,
  pleaOf,
  pleaSystem,
  readPleas,
} from './pleas';
export type { PleaKind, PleaView } from './pleas';
export {
  CRAFT,
  CRAFT_TEXT,
  Crafts,
  KNOWS,
  craftOf,
  craftSystem,
  craftsOf,
  knowOf,
  knows,
  learn,
  readCrafts,
  showHow,
} from './crafts';
export type { Craft, CraftView } from './crafts';
export type { Lesson } from './training';
export {
  eggSystem,
  warmEgg,
  hatchNow,
  isEgg,
  hatchProgress,
  forEachEgg,
} from './systems/eggSystem';
export {
  shakeFruitFrom,
  feedCreature,
  placeBall,
  placeGift,
  placeEgg,
  scrub,
  nameThing,
  wordForSpot,
} from './toolActions';
export { stockOf } from './stock';
export type { BallReply, EggReply, FeedReply, ScrubReply } from './toolActions';
export {
  Chatter,
  SpeechResource,
  teachingSystem,
  teachWord,
  showAndTell,
  findComputer,
} from './systems/teachingSystem';
export type { Utterance, LessonReply } from './systems/teachingSystem';
export { computerSystem, computerView, pressKey, theMachine, toggleAuto } from './computer';
export type { ComputerView, Key, PupilView } from './computer';
export {
  AT_DESK,
  ClassroomResource,
  WORD_LENGTH,
  createClassroom,
  renameWord,
  wordText,
} from './vocabulary';
export { announceRare, giftSystem } from './gifts';
export { rarityOf } from './rarity';
export { broodOf, broods } from './brood';
export type { Brood } from './brood';
export { STRONG, feltBy } from './felt';
export type { Felt } from './felt';
export { MomentsResource, moment } from './moments';
export type { Moment, MomentKind } from './moments';
export {
  BeginningResource,
  STEPS,
  beginningOf,
  createBeginning,
  did,
  endBeginning,
} from './beginning';
export type { BeginningView, Step } from './beginning';
export { parse, speakTo, vocabularyOf } from './commands';
export type { Answer, Heard, Reply } from './commands';
export { tongueSystem, tongueOf, sayingFor, utter } from './systems/tongueSystem';
export { SpeechwaysResource, createSpeechways } from './speechways';
export type { Speechways } from './speechways';
export {
  DictionaryResource,
  createDictionary,
  hearWord,
  guessWord,
  meaningOf,
  hasWordFor,
  formsFor,
  CRACK,
} from './dictionary';
export type { Dictionary, HeardWord, HeardReply } from './dictionary';
export { SpeciesResource, Budding, PHASE, buddingSystem, isBuddingPhase } from './species';
export type { SpeciesState } from './species';
export { WatchedResource, createWatched } from './watched';
export type { Watched } from './watched';
export { ChronicleResource, createChronicle, chronicle, recentEntries } from './chronicle';
export type { Chronicle, ChronicleEntry } from './chronicle';
export type { OrderKind, OrderReply } from './orders';
export { ROUTINE, ROUTINE_NAMES, carriedBy, dropCarried } from './routines';
export { solids } from './solids';
export {
  grabItem,
  moveHeldItem,
  releaseItem,
  petCreature,
  rememberPetting,
  roughGesture,
  liftCreature,
  moveCarried,
  dropCreature,
  CARRY_PATIENCE,
  callAttention,
  observeCreature,
  offerItem,
  setHandPresence,
} from './handActions';
export type { DropResult } from './handActions';
export { writeItemBuffer } from './itemRender';
export {
  shakeTree,
  turnRock,
  pokeProps,
  touchWater,
  rememberPleasantPlace,
  attractBirds,
} from './worldActions';
export type { PokeResult } from './worldActions';
export { canPlantAt, dropScenery, plantSeed, removeScenery } from './sceneryActions';
export type { SceneryDrop, SceneryDropKind } from './sceneryActions';
export {
  LAST_WHILE,
  Parting,
  agePace,
  isBaby,
  isElder,
  isParting,
  lifeStage,
  growthScale,
} from './age';
export { partingSystem } from './parting';
export { climateSystem, chillOf, chillAt, refugeFrom, TOO_HARSH } from './climate';
export {
  registrySystem,
  RegistryResource,
  createRegistry,
  personOf,
  renameCreature,
  readFamily,
  originOf,
  describeLook,
} from './registry';
export type { Registry, Person, Grave, Kin, Family, LifeLine } from './registry';
export { biographySystem, readLife, readPeople, readGenePool } from './biography';
export type { Life, PersonLine, GeneLine } from './biography';
export {
  CATALOG,
  DiscoveriesResource,
  createDiscoveries,
  discover,
  discoverySystem,
  freshFinds,
  markFindsRead,
  readDiscoveries,
} from './discoveries';
export type { Discoveries, Find, FindCard, FindEntry, FindGroup } from './discoveries';
export {
  lineageSystem,
  LineagesResource,
  createLineages,
  lineageOf,
  likeness,
  nameLineage,
} from './lineages';
export type { Lineages, LineageRecord } from './lineages';
export { innerVoice } from './innerVoice';
export type { InnerVoice } from './innerVoice';
export { fondestOf, livedAlone, noteBefore, readNews, spareEveryone } from './absence';
export type { Before, News, NewsIcon } from './absence';
export { Blood, ILL, bloodOf, bloodPace, dose, eagerness, illnessOf } from './bloodCard';
export type { Illness } from './bloodCard';
export { bloodSystem, helps, infect, readBlood, swallow } from './blood';
export type { BloodView } from './blood';
export {
  Herb,
  HerbTrip,
  POUCH_HOLDS,
  PouchResource,
  REGROWS,
  createPouch,
  pickHerb,
  readHerbs,
} from './herbs';
export type { HerbView, PickReply } from './herbs';
export { giveRemedy, herbSystem } from './systems/herbSystem';
export type { GiveReply } from './systems/herbSystem';
export { HOME_MOST, findCode, openPassport, writePassport } from './passport';
export type { Passport } from './passport';
export {
  MailResource,
  createMail,
  gardenName,
  issuePassport,
  keepHair,
  nameGarden,
  passportOf,
  readMail,
  readPassport,
  sendAway,
  welcome,
} from './mail';
export type {
  LeaveReply,
  LetterView,
  Mail,
  MailView,
  PassportView,
  Standing,
  WelcomeReply,
} from './mail';
export {
  LabResource,
  MOST_CHOICES,
  MOST_SAMPLES,
  createLab,
  dropSample,
  mixSamples,
  readLab,
  readMixture,
  takeSample,
} from './lab';
export type {
  Donor,
  GeneKey,
  Lab,
  LabLine,
  LabView,
  MixReply,
  Mixture,
  RareOdds,
  Recipe,
  Sample,
  SampleReply,
  SampleView,
} from './lab';
export {
  BurrowResource,
  FRESH,
  MOST_TRASGOS,
  Trasgo,
  VICE,
  VICE_NAME,
  burrowOf,
  createBurrow,
  dropTrasgo,
  feedTrasgo,
  grabTrasgo,
  letGoOfTrasgos,
  moveTrasgo,
  petTrasgo,
  readTrasgo,
  readTrasgos,
  slapTrasgo,
  spawnTrasgo,
  startleTrasgos,
  trasgoAt,
  trasgoSystem,
  trasgosOf,
} from './trasgos';
export type { Burrow, TrasgoCard, TrasgoDoing, TrasgoView } from './trasgos';
export { washGarden } from './wash';

export {
  PACKS_MOST,
  addMod,
  feedsOf,
  modPictures,
  placeModThing,
  readMods,
  removeMod,
  setMod,
  tasteOf,
} from './mods';
export type { AddReply, ModView, PlaceReply } from './mods';
