/** Identificador de uma entidade. É apenas um número (índice reciclável). */
export type Entity = number;

/** O estado do gerenciador, para guardar e reabrir. */
export interface EntityRecord {
  next: Entity;
  free: Entity[];
}

/**
 * Cria e destrói entidades, reciclando ids liberados para manter os números
 * baixos e densos (bom para os arrays esparsos dos `ComponentStore`).
 */
export class EntityManager {
  private next: Entity = 0;
  private liveCount = 0;
  private readonly freeList: Entity[] = [];
  private readonly alive: boolean[] = [];

  create(): Entity {
    const recycled = this.freeList.pop();
    const entity = recycled ?? this.next++;
    this.alive[entity] = true;
    this.liveCount += 1;
    return entity;
  }

  destroy(entity: Entity): boolean {
    if (this.alive[entity] !== true) return false;
    this.alive[entity] = false;
    this.freeList.push(entity);
    this.liveCount -= 1;
    return true;
  }

  isAlive(entity: Entity): boolean {
    return this.alive[entity] === true;
  }

  get count(): number {
    return this.liveCount;
  }

  /**
   * A fila de ids livres vai junto, NA ORDEM. Sem ela o jardim reaberto daria à
   * próxima criatura um id diferente do que daria se nunca tivesse fechado — e
   * daí em diante seria outra história.
   */
  capture(): EntityRecord {
    return { next: this.next, free: [...this.freeList] };
  }

  restore(record: EntityRecord): void {
    this.next = record.next;
    this.freeList.length = 0;
    this.freeList.push(...record.free);
    this.alive.length = 0;
    for (let id = 0; id < record.next; id++) this.alive.push(true);
    for (const id of record.free) this.alive[id] = false;
    this.liveCount = record.next - record.free.length;
  }
}
