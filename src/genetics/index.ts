// Genoma, mapeamento genótipo -> fenótipo, cruzamento e mutação.

export { GENE, GENE_COUNT, ancestralGenome, randomGenome, strangerGenome } from './genome';
export type { Genome } from './genome';
export { express, expressLook, describePersonality } from './express';
export type { Phenotype, PersonalityTraits } from './express';
export { breed, mutate, vigorOf } from './breed';
export { rareOdds, splice } from './splice';
export type { Donor, GeneKey, RareOdds, Recipe } from './splice';
export { hiddenRareOf, rareAlleles, rareOf, setRarity } from './rarity';
export { SPECIES, SPECIES_COUNT, speciesAt } from './species';
export type { Species } from './species';
