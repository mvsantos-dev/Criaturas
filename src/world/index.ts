// Mundo: terreno, recursos, plantas e seus processos (crescimento/disseminação).

export * from './components';
export { RESOURCE_NAMES } from './resourceNames';
export {
  Item,
  registerItems,
  spawnFruit,
  spawnToy,
  dropFruitNear,
  itemRadius,
  maxItems,
  loose,
  MAX_STACK,
  STACK_STEP,
  TOXIC_FRUIT_VARIANT,
  VARIANT,
  isRare,
  spawnTrinket,
  spawnBall,
  spawnGift,
  GIFTS,
  spawnBoulder,
  BOULDER_RADIUS,
} from './items';
export type { ItemKind } from './items';
export { BY_HAND, Ball, ballCarry, ballLanding, ballSystem, ballVariant, kickBall } from './ball';
export { Plunge } from './plunge';
export {
  MOD_FIRST,
  MOD_LAST,
  ModsResource,
  createMods,
  forEachModThing,
  modRules,
  modThing,
  modsOf,
} from './mods';
export type { Installed, Mods } from './mods';
export { NoisesResource, makeNoise } from './noises';
export type { Noise, NoiseKind } from './noises';
export {
  SceneryResource,
  generateScenery,
  tileOnLand,
  pieceAtTile,
  tileAt,
  placeOnTile,
  makePiece,
  placeComputer,
  treeVariantFor,
} from './scenery';
export type { SceneryPiece, SceneryKind } from './scenery';
export { itemSystem } from './systems/itemSystem';
export { sceneryGrowthSystem } from './systems/sceneryGrowthSystem';
export {
  FLOWER,
  PROP,
  PropsResource,
  generateProps,
  sproutProp,
  propSystem,
  isTallProp,
  flattenProps,
  swayPropsNear,
} from './props';
export type { Prop, PropKind } from './props';
export { WeatherResource, createWeather, weatherSystem } from './weather';
export { DayNightResource, createDayNight, dayNightSystem, isNight } from './dayNight';
export type { DayNight } from './dayNight';
export type { Weather, WeatherKind } from './weather';
export {
  AmbientResource,
  createAmbient,
  ambientSystem,
  AMBIENT_BUTTERFLY,
  AMBIENT_BEE,
  AMBIENT_BIRD,
  AMBIENT_CRITTER,
  AMBIENT_FISH,
  AMBIENT_DRAGONFLY,
  AMBIENT_FROG,
  AMBIENT_FIREFLY,
} from './ambient';
export type { AmbientBeing } from './ambient';
export { generateTerrain, isWaterAt, findNearestWater, GROUND, WATER } from './terrain';
export type { Terrain } from './terrain';
export { TerrainResource } from './terrainResource';
export { spawnPlant, radiusForBiomass, maxPlants, RESOURCE_VARIANTS } from './plant';
export { areaScale, countFor, countIn } from './density';
export { largestOpenRegion, makeMainlandTest } from './connectivity';
export type { Blocker } from './connectivity';
export { plantGrowthSystem } from './systems/plantGrowthSystem';
export { plantSpreadSystem } from './systems/plantSpreadSystem';
export { createWorld } from './createWorld';
export type { WorldOptions } from './createWorld';
export { BiomeResource, generateBiomes, biomeAt, warmthAt, biomeIn, warmthIn } from './biomes';
export type { BiomeMap } from './biomes';
export {
  ForcesResource,
  createForces,
  forcesSystem,
  conjure,
  letGo,
  blow,
  strike,
  ignite,
  glimmer,
  turnSky,
  CLOUD_REACH,
  BEAM_REACH,
  GUST_REACH,
  FIRE_REACH,
} from './forces';
export type { Forces, Cloud, Beam, Fire, Gust, Strike, Glimmer, StruckKind } from './forces';
export { reshape } from './earthworks';
export type { Reshaped } from './earthworks';
