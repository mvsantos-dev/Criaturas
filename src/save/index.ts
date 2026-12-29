// Persistência do mundo em IndexedDB (via idb) + serialização.

export { pack, unpack, RECORD_VERSION } from './record';
export type { GardenRecord } from './record';
export { openShelf } from './shelf';
export type { Shelf, GardenCover } from './shelf';
