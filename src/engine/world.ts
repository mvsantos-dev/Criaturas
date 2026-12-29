import type { Rng } from '@core';
import { ComponentStore } from './componentStore';
import type { ComponentType } from './component';
import { EntityManager, type Entity, type EntityRecord } from './entity';
import type { ResourceKey } from './resource';

export interface WorldConfig {
  readonly width: number;
  readonly height: number;
}

/**
 * O MUNDO INTEIRO, em dados.
 *
 * Os valores são os do mundo vivo, não cópias: quem recebe um registro tem de
 * copiá-lo (o banco do navegador já copia) antes do próximo passo.
 */
export interface WorldRecord {
  config: WorldConfig;
  seed: number;
  /** Onde o gerador de acaso parou. É o que faz a história continuar a MESMA. */
  chance: number;
  tick: number;
  entities: EntityRecord;
  stores: Array<{ name: string; entities: Entity[]; values: unknown[] }>;
  resources: Array<{ name: string; value: unknown }>;
}

/**
 * Raiz do estado da simulação — vive fora do React. Reúne o gerenciador de
 * entidades, os `ComponentStore`s, o RNG semeado e a configuração do mundo.
 */
export class World {
  readonly entities = new EntityManager();
  readonly rng: Rng;
  readonly config: WorldConfig;
  tick = 0;

  private readonly stores = new Map<string, ComponentStore<unknown>>();
  private readonly resources = new Map<string, unknown>();

  constructor(config: WorldConfig, rng: Rng) {
    this.config = config;
    this.rng = rng;
  }

  setResource<T>(key: ResourceKey<T>, value: T): void {
    this.resources.set(key.name, value);
  }

  getResource<T>(key: ResourceKey<T>): T {
    const value = this.resources.get(key.name);
    if (value === undefined) {
      throw new Error(`Recurso não encontrado: ${key.name}`);
    }
    return value as T;
  }

  hasResource<T>(key: ResourceKey<T>): boolean {
    return this.resources.has(key.name);
  }

  register<T>(type: ComponentType<T>): ComponentStore<T> {
    let store = this.stores.get(type.name);
    if (!store) {
      store = new ComponentStore<T>() as ComponentStore<unknown>;
      this.stores.set(type.name, store);
    }
    return store as ComponentStore<T>;
  }

  /**
   * O componente chegou a ser registrado neste mundo?
   *
   * Um mundo recém-gerado tem terreno, plantas e cenário, mas ainda não tem
   * criaturas — elas entram depois, com `spawnCreatures`. Comandos que só
   * querem AVISAR as criaturas (uma pedra caindo, uma muda nascendo) precisam
   * poder perguntar antes, em vez de estourar num mundo legítimo.
   */
  hasComponent<T>(type: ComponentType<T>): boolean {
    return this.stores.has(type.name);
  }

  store<T>(type: ComponentType<T>): ComponentStore<T> {
    const store = this.stores.get(type.name);
    if (!store) {
      throw new Error(`Componente não registrado: ${type.name}`);
    }
    return store as ComponentStore<T>;
  }

  /** Tudo o que existe, menos os recursos citados em `except`. */
  capture(except: ReadonlyArray<{ readonly name: string }> = []): WorldRecord {
    const skipped = new Set(except.map((key) => key.name));
    return {
      config: this.config,
      seed: this.rng.seed,
      chance: this.rng.getState(),
      tick: this.tick,
      entities: this.entities.capture(),
      stores: [...this.stores].map(([name, store]) => ({ name, ...store.capture() })),
      resources: [...this.resources]
        .filter(([name]) => !skipped.has(name))
        .map(([name, value]) => ({ name, value })),
    };
  }

  /**
   * Põe um registro no lugar do que há aqui.
   *
   * Os recursos que o registro não conhece ficam como estavam: é o que permite
   * abrir, numa versão nova do jogo, um jardim guardado antes de ela existir.
   */
  restore(record: WorldRecord): void {
    if (record.config.width !== this.config.width || record.config.height !== this.config.height) {
      throw new Error('O jardim guardado tem outro tamanho.');
    }
    this.tick = record.tick;
    this.rng.setState(record.chance);
    this.entities.restore(record.entities);
    for (const store of this.stores.values()) store.clear();
    for (const { name, entities, values } of record.stores) {
      const store = this.register({ name });
      entities.forEach((entity, i) => store.set(entity, values[i]));
    }
    for (const { name, value } of record.resources) this.resources.set(name, value);
  }

  createEntity(): Entity {
    return this.entities.create();
  }

  destroyEntity(entity: Entity): void {
    for (const store of this.stores.values()) {
      store.remove(entity);
    }
    this.entities.destroy(entity);
  }
}
