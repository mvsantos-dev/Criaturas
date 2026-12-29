import { Appearance, Creature, Egg } from '@creatures';
import { LineagesResource } from '@simulation';
import { RECORD_VERSION, openShelf, type GardenCover, type Shelf } from '@save';
import type { World } from '@engine';
import { createApp, type AppInstance, type Archive } from './composition-root';
import { WORLD_SEED, createGarden, packGarden, reopenGarden, type Garden } from './garden';

/** Quanto se espera a outra aba soltar o jardim. Recarregar a página leva um instante. */
const LOCK_WAIT = 1500;

/**
 * ABRIR O JOGO É VOLTAR.
 *
 * O jardim que abre é o último em que você esteve, no instante em que saiu.
 * Enquanto você está fora ele não anda: ninguém morre de fome porque você foi
 * dormir.
 *
 * `?seed=42` abre um jardim de visita, com aquela semente, que não toca na
 * estante e some quando se fecha.
 */
export async function startApp(rootElement: HTMLElement): Promise<AppInstance> {
  const wanted = new URLSearchParams(window.location.search).get('seed');
  if (wanted !== null) {
    return createApp(rootElement, {
      garden: createGarden(Number(wanted) >>> 0),
      archive: null,
      away: null,
    });
  }

  // A tranca ANTES da estante. Numa página recarregada, a anterior ainda pode
  // estar gravando; quem lesse sem esperar por ela acharia a estante de antes — e
  // na primeira visita isso queria dizer um jardim novo no lugar do seu.
  const mine = await claim();
  const shelf = await openShelf();
  const last = shelf ? await latest(shelf) : null;
  const garden = last?.garden ?? createGarden(WORLD_SEED);
  return createApp(rootElement, {
    garden,
    archive: shelf && createArchive(shelf, garden.world, last?.id ?? newId(), !mine),
    away: last ? (Date.now() - last.touched) / 1000 : null,
  });
}

/**
 * DUAS ABAS, UM JARDIM.
 *
 * Se as duas guardassem, a que ficou esquecida no fundo escreveria por cima da
 * que você está jogando. Quem chegou primeiro guarda; a outra, que recebe
 * `false`, fica de visita e avisa.
 */
function claim(): Promise<boolean> {
  // Sem a tranca (navegador antigo) não há como saber: assume que é a única.
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((settle) => {
    navigator.locks
      .request('criaturas', { signal: AbortSignal.timeout(LOCK_WAIT) }, () => {
        settle(true);
        // Uma promessa que não termina: a tranca é da aba até ela fechar.
        return new Promise(() => {});
      })
      .catch(() => settle(false));
  });
}

/**
 * O último jardim que ainda abre.
 *
 * Um registro que não abre — de outra versão, ou estragado — fica onde está. O
 * jogo segue com o próximo, e não escreve por cima do que não entendeu.
 */
async function latest(
  shelf: Shelf,
): Promise<{ id: string; touched: number; garden: Garden } | null> {
  for (const cover of await readable(shelf)) {
    try {
      const record = await shelf.open(cover.id);
      if (record) return { id: cover.id, touched: cover.touched, garden: reopenGarden(record) };
    } catch (error) {
      console.warn('Não consegui abrir um jardim guardado; ele continua na estante.', error);
    }
  }
  return null;
}

const readable = async (shelf: Shelf): Promise<GardenCover[]> => {
  try {
    return (await shelf.covers()).filter((cover) => cover.version === RECORD_VERSION);
  } catch {
    return [];
  }
};

const newId = (): string => `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`;

function coverOf(world: World, id: string): GardenCover {
  let look: GardenCover['look'] = null;
  world.store(Appearance).forEach((appearance) => {
    look ??= appearance.look;
  });
  return {
    id,
    version: RECORD_VERSION,
    touched: Date.now(),
    tick: world.tick,
    population: world.store(Creature).size,
    eggs: world.store(Egg).size,
    lineages: world.getResource(LineagesResource).list.filter((one) => one.alive > 0).length,
    look,
  };
}

function createArchive(shelf: Shelf, world: World, id: string, visiting: boolean): Archive {
  let closing = false;
  const keep = async (): Promise<void> => {
    if (visiting || closing) return;
    try {
      await shelf.keep(coverOf(world, id), packGarden(world));
    } catch (error) {
      console.warn('Não consegui guardar o jardim.', error);
    }
  };
  /** Troca de jardim recarregando a página: nada do anterior fica para trás. */
  const leaveTo = async (prepare: () => Promise<void>): Promise<void> => {
    await keep();
    closing = true;
    await prepare();
    window.location.reload();
  };

  return {
    current: id,
    visiting,
    keep,
    list: () => readable(shelf),
    open: (other) => leaveTo(() => shelf.touch(other, Date.now() + 1)),
    plant: () =>
      leaveTo(async () => {
        const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
        const { world: fresh } = createGarden(seed);
        const cover = coverOf(fresh, newId());
        await shelf.keep({ ...cover, touched: cover.touched + 1 }, packGarden(fresh));
      }),
    forget: (other) => (other === id ? Promise.resolve() : shelf.forget(other)),
  };
}
