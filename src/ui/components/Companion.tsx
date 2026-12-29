import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BIOME_NAME, RARE_FIRST, RARE_NAME, type Feel } from '@core';
import {
  DEED_TEXT,
  KNOWS,
  ORDER_TEXT,
  type CreatureSnapshot,
  type Kin,
  type OrderKind,
} from '@simulation';
import { useUiStore } from '../store/simulationStore';
import { LivePortrait, StillPortrait } from '../portrait/LivePortrait';
import { Candle } from '../portrait/Candle';
import { Bonds } from './Bonds';
import { Inside } from './Inside';
import { wait } from './Nest';
import { FeelIcon, PixelIcon, type IconName } from './PixelIcon';

/**
 * A COMPANHEIRA.
 *
 * O cartão antigo aparecia em cima do bicho e sumia em sete segundos — tempo de
 * ler, não de conhecer. Este painel fica. Escolheu uma, ela te acompanha: o
 * rosto dela na tela, o que ela quer dizer, de quem é filha, o que lembra.
 *
 * Alimentar, brincar e dar banho são coisas que se fazem no jardim, com a mão, em
 * cima dela. As ordens daqui são as que não apontam para nada: "vem", "dorme",
 * "fica". E são ordens, não botões — ela pode dizer que não, e diz por quê.
 */

const TABS = [
  { key: 'now', icon: 'heart', label: 'agora' },
  { key: 'body', icon: 'leaf', label: 'corpo' },
  { key: 'inside', icon: 'flask', label: 'por dentro' },
  { key: 'family', icon: 'home', label: 'laços' },
  { key: 'diary', icon: 'book', label: 'diário' },
] as const satisfies ReadonlyArray<{ key: string; icon: IconName; label: string }>;
type Tab = (typeof TABS)[number]['key'];

export function Companion() {
  const creature = useUiStore((state) => state.selected);
  const stats = useUiStore((state) => state.stats);
  const followId = useUiStore((state) => state.followId);
  const actions = useUiStore((state) => state.actions);
  const [tab, setTab] = useState<Tab>('now');
  const [small, setSmall] = useState(() => window.innerWidth < 640);

  if (!creature) return null;
  const egg = creature.egg >= 0;
  const following = followId === creature.id;
  // Mandar é do "agora". Nas outras páginas se lê, e o rosto cede a altura.
  const reading = tab !== 'now' && !egg;

  return (
    <aside
      className={
        small
          ? 'companion companion--small'
          : reading
            ? 'companion companion--reading'
            : 'companion'
      }
    >
      <div className="companion__head">
        <div className="companion__frame">
          <LivePortrait
            look={creature.look}
            stage={creature.stage}
            place={creature.place}
            darkness={stats.darkness}
            rain={stats.rain}
            egg={creature.egg}
            onTouch={() => actions.call(creature.id)}
            feeling={{
              mood: creature.mood,
              intent: creature.intent,
              happiness: creature.emotions.happiness,
              fear: creature.emotions.fear,
              pain: creature.emotions.pain,
              sleepiness: creature.emotions.sleepiness,
              energy: creature.needs.energy,
              health: creature.needs.health,
              affection: egg ? creature.warmth : creature.affection,
              bond: creature.bond,
              scar: creature.scar,
              dirt: creature.dirt,
            }}
          />
        </div>
        <div className="companion__who">
          <Name key={creature.id} creature={creature} />
          <div className="companion__kind">{kindOf(creature)}</div>
          {creature.people && <div className="companion__people">{creature.people}</div>}
          {!egg && <Hearts bond={creature.bond} />}
        </div>
        <div className="companion__buttons">
          <button
            type="button"
            className="pixbtn"
            onClick={() => actions.release()}
            title="Deixar ela em paz"
            aria-label="Fechar"
          >
            <PixelIcon name="close" />
          </button>
          <button
            type="button"
            className={following ? 'pixbtn pixbtn--on' : 'pixbtn'}
            onClick={() => actions.follow(following ? null : creature.id)}
            title={following ? 'Parar de seguir' : 'Seguir com a câmera (F)'}
            aria-label="Seguir com a câmera"
          >
            <PixelIcon name="eye" />
          </button>
          <button
            type="button"
            className="pixbtn companion__fold"
            onClick={() => setSmall((was) => !was)}
            title={small ? 'Mostrar mais' : 'Mostrar menos'}
            aria-label={small ? 'Mostrar mais' : 'Mostrar menos'}
          >
            {small ? '▴' : '▾'}
          </button>
        </div>
      </div>

      {!egg && (
        <p className={creature.felt.strength > 0.75 ? 'felt felt--strong' : 'felt'}>
          <FeelIcon feel={creature.felt.feel} size={22} />
          {creature.felt.text}
        </p>
      )}

      <p className={`bubble bubble--${creature.voice.how}`}>
        {creature.voice.how === 'body' ? creature.voice.text : `“${creature.voice.text}”`}
      </p>

      {egg && <Waiting creature={creature} />}

      {creature.captive > 0 && (
        <p className="caged">
          <b>presa entre as pedras {howLong(creature.captive)}</b>
          {creature.needs.thirst > 0.75
            ? 'sem água, ela não dura muito'
            : creature.needs.hunger > 0.75
              ? 'a barriga está vazia'
              : 'jogue comida por cima, ou tire uma pedra'}
        </p>
      )}

      {!egg && (small || !reading) && <Commands creature={creature} />}

      {!small && !egg && (
        <>
          <nav className="tabs">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={tab === item.key ? 'tabs__tab tabs__tab--on' : 'tabs__tab'}
                onClick={() => setTab(item.key)}
              >
                <PixelIcon name={item.icon} size={18} />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
          <div className="companion__page">
            {tab === 'now' && <Now creature={creature} />}
            {tab === 'body' && <Body creature={creature} />}
            {tab === 'inside' && <Inside blood={creature.blood} she={creature.name} />}
            {tab === 'family' && <Kinfolk creature={creature} />}
            {tab === 'diary' && <Diary creature={creature} />}
          </div>
        </>
      )}
      {egg && !small && <p className="note">{creature.origin}</p>}
    </aside>
  );
}

/**
 * O NOME, que é seu para dar.
 *
 * Um clique e vira um campo; sair ou apertar Enter guarda. Batizar é o gesto
 * mais antigo que existe para dizer "esta aqui é minha amiga" — e o jogo leva a
 * sério: o nome vale para trás na família e fica na pedra quando ela se for.
 */
function Name({ creature }: { creature: CreatureSnapshot }) {
  const actions = useUiStore((state) => state.actions);
  const [draft, setDraft] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (draft !== null) field.current?.select();
    // Só ao abrir: a cada tecla, selecionaria tudo de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft === null]);

  const keep = (): void => {
    if (draft === null) return;
    const name = draft.trim();
    if (name === '' || name === creature.name || actions.rename(creature.id, name)) {
      setDraft(null);
      setRefused(false);
    } else {
      setRefused(true);
    }
  };

  if (draft === null) {
    return (
      <button
        type="button"
        className="companion__name"
        onClick={() => setDraft(creature.name)}
        title="Dar um nome a ela"
      >
        {creature.name}
        <PixelIcon name="pencil" size={14} />
      </button>
    );
  }
  return (
    <>
      <input
        ref={field}
        className="companion__input"
        value={draft}
        maxLength={16}
        aria-label="Nome dela"
        onChange={(event) => {
          setDraft(event.target.value);
          setRefused(false);
        }}
        onBlur={keep}
        onKeyDown={(event: KeyboardEvent) => {
          event.stopPropagation();
          if (event.key === 'Enter') keep();
          if (event.key === 'Escape') {
            setDraft(null);
            setRefused(false);
          }
        }}
      />
      {refused && <div className="companion__refused">já existe alguém com esse nome</div>}
    </>
  );
}

/** Mandar nela. A resposta sai da boca dela, no jardim, e não daqui. */
function Commands({ creature }: { creature: CreatureSnapshot }) {
  const orders = useUiStore((state) => state.orders);
  const actions = useUiStore((state) => state.actions);
  return (
    <div className="orders" role="group" aria-label={`Mandar ${creature.name}`}>
      {orders.map((order) => (
        <button
          key={order.key}
          type="button"
          className={creature.order === order.kind ? 'orders__one orders__one--on' : 'orders__one'}
          onClick={() => actions.order(order.key)}
        >
          {order.text}
        </button>
      ))}
      <button
        type="button"
        className="orders__one orders__talk"
        onClick={() => actions.openSpeech(true)}
      >
        falar com ela…
      </button>
    </div>
  );
}

/** Quem está na casca: o que se vê contra a luz, e quanto falta. */
function Waiting({ creature }: { creature: CreatureSnapshot }) {
  const brood = useUiStore((state) => state.broods.find((one) => one.id === creature.id));
  if (!brood) return null;
  return (
    <div className="waiting">
      <Candle look={brood.look} clarity={brood.clarity} progress={brood.progress} />
      <div>
        <p>{brood.hint}</p>
        <div className="hatch" title="Quanto falta para sair da casca">
          <div className="hatch__fill" style={{ width: `${Math.round(brood.progress * 100)}%` }} />
        </div>
        <p className="note">
          <b>{wait(brood.left)}</b> ·{' '}
          {brood.warmth > 0.15 ? 'quentinho com a sua mão' : 'com a mão em cima, vem antes'}
        </p>
      </div>
    </div>
  );
}

function kindOf(creature: CreatureSnapshot): string {
  const generation = `${creature.generation}ª geração`;
  if (creature.egg >= 0) return `ovo · ${generation}`;
  const sex = creature.sex === 'F' ? '♀ ' : creature.sex === 'M' ? '♂ ' : '';
  const years = Math.max(1, Math.floor((creature.age / creature.lifespan) * 10));
  const age = creature.isBaby
    ? 'filhote'
    : creature.isElder
      ? `de idade, ${years} anos`
      : `${years} ${years === 1 ? 'ano' : 'anos'}`;
  return `${sex}${age} · ${generation}`;
}

/** Cinco corações. Quem tem medo de você mostra os quebrados. */
function Hearts({ bond }: { bond: number }) {
  const icons: IconName[] = [];
  for (let i = 0; i < 5; i++) {
    if (bond < 0) icons.push(-bond * 5 > i + 0.25 ? 'heartBroken' : 'heartOff');
    else icons.push(bond * 5 > i + 0.7 ? 'heart' : bond * 5 > i + 0.2 ? 'heartHalf' : 'heartOff');
  }
  return (
    <div className="hearts" title={bondText(bond)}>
      {icons.map((name, i) => (
        <PixelIcon key={i} name={name} size={18} />
      ))}
    </div>
  );
}

function bondText(bond: number): string {
  if (bond < -0.5) return 'tem pavor de você';
  if (bond < -0.12) return 'não confia em você';
  if (bond < 0.12) return 'ainda não sabe quem você é';
  if (bond < 0.4) return 'está começando a gostar de você';
  if (bond < 0.75) return 'gosta de você';
  return 'te ama';
}

// --- AS PÁGINAS ----------------------------------------------------------------

function Now({ creature }: { creature: CreatureSnapshot }) {
  const { needs, emotions } = creature;
  return (
    <>
      <div className="meters">
        <Meter icon="fruit" label="barriga" value={1 - needs.hunger} />
        <Meter icon="drop" label="água" value={1 - needs.thirst} />
        <Meter icon="moon" label="energia" value={needs.energy} />
        <Meter icon="sprout" label="saúde" value={needs.health} />
      </div>
      <div className="aches" role="group" aria-label="O que incomoda">
        <Ache feel="afraid" label="medo" value={emotions.fear} />
        <Ache feel="hurt" label="dor" value={emotions.pain} />
        <Ache feel="lonely" label="solidão" value={emotions.loneliness} />
        <Ache feel="bored" label="tédio" value={needs.play} />
        <Ache feel="sleepy" label="sono" value={emotions.sleepiness} />
      </div>
      <p className="note">
        <b>{bondText(creature.bond)}</b>
        {creature.friend && <> · de quem mais gosta: {creature.friend}</>}
      </p>
      {creature.order > 0 ? (
        <p className="note">agora: {ORDER_TEXT[creature.order as OrderKind]}</p>
      ) : (
        creature.story && <p className="note">agora: {creature.story}</p>
      )}
      <p className="note">{aweText(creature)}</p>
      {creature.dread > 0.1 && <p className="note note--sad">{dreadText(creature.dread)}</p>}
      {creature.goal && <p className="note">na vida, anda {creature.goal}</p>}
      {creature.scar > 0.08 && <p className="note note--sad">{scarText(creature.scar)}</p>}
      <h4>sabe dizer</h4>
      {creature.verbs.length + creature.nouns.length === 0 ? (
        <p className="note">
          nenhuma palavra ainda. Os verbos, ela aprende no computador do jardim; os nomes das
          coisas, com você: mostre uma fruta de perto, ou use o livro do cinto.
        </p>
      ) : (
        <div className="chips">
          {creature.verbs.map((word) => (
            <span key={word} className="chip chip--verb">
              {word}
            </span>
          ))}
          {creature.nouns.map((word) => (
            <span key={word} className="chip">
              {word}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

const howLong = (seconds: number): string =>
  seconds < 60 ? `há ${Math.round(seconds)} s` : `há ${Math.floor(seconds / 60)} min`;

/** E o quanto ela tem medo de você. Passa — devagar, e só em paz. */
function dreadText(dread: number): string {
  if (dread > 0.7) return 'tem pavor de você: obedece tudo, e foge do que pode';
  if (dread > 0.45) return 'tem medo da sua mão, e obedece por medo';
  if (dread > 0.22) return 'fica atenta quando você chega perto';
  return 'levou um susto com você faz pouco';
}

/** O que ela acha que VOCÊ é. Muda com o que você faz no céu dela. */
function aweText({ awe, bond }: CreatureSnapshot): string {
  if (awe < 0.06) return 'para ela, você é só a mão que aparece às vezes';
  if (awe < 0.25) return 'desconfia que as coisas estranhas são você';
  if (awe < 0.6) return 'sabe que o céu obedece a você';
  return bond < -0.12 ? 'acha que você é um deus bravo' : 'acha que você é um deus';
}

function Meter({ icon, label, value }: { icon: IconName; label: string; value: number }) {
  const full = Math.round(value * 6);
  return (
    <div className="meter" title={`${label}: ${Math.round(value * 100)}%`}>
      <PixelIcon name={icon} />
      <span className="meter__label">{label}</span>
      <span className="meter__cells">
        {Array.from({ length: 6 }, (_, i) => (
          <i key={i} className={i < full ? (full <= 2 ? 'low' : 'on') : ''} />
        ))}
      </span>
    </div>
  );
}

/**
 * UM INCÔMODO. O contrário das barras de cima: aqui, quanto mais cheio, pior.
 *
 * Por isso não são barras iguais — duas leituras opostas com o mesmo desenho é
 * como se erra. O desenho aparece apagado e vai acendendo.
 */
function Ache({ feel, label, value }: { feel: Feel; label: string; value: number }) {
  const level = value > 0.7 ? 'bad' : value > 0.4 ? 'some' : 'none';
  return (
    <div className={`ache ache--${level}`} title={`${label}: ${Math.round(value * 100)}%`}>
      <FeelIcon feel={feel} size={22} />
      <span>{label}</span>
      <i>
        <b style={{ width: `${Math.round(value * 100)}%` }} />
      </i>
    </div>
  );
}

function scarText(scar: number): string {
  if (scar > 0.5) return 'vive com medo. Algo aconteceu com ela.';
  if (scar > 0.25) return 'ficou desconfiada desde que se machucou.';
  return 'é assustadiça.';
}

function Body({ creature }: { creature: CreatureSnapshot }) {
  return (
    <>
      <p className="note">{creature.origin}</p>
      <p className="note">
        <b>Tem {creature.body}.</b>
      </p>
      {creature.look.rare ? (
        <p className="rare">
          <b>{RARE_NAME[creature.look.rare]}</b> {RARE_FIRST[creature.look.rare]}
        </p>
      ) : (
        creature.secret && (
          <p className="note">
            Carrega um segredo no sangue: não aparece nela, mas pode aparecer num filhote.
          </p>
        )
      )}
      <h4>pelagem e clima</h4>
      <div className="coat">
        <span>pele nua</span>
        <div className="coat__bar">
          <i style={{ left: `${((creature.insulation + 1) / 2) * 100}%` }} />
        </div>
        <span>lã</span>
      </div>
      <p className="note">{climateText(creature)}</p>
      <Knowhow creature={creature} />
      <Lessons creature={creature} />
      <h4>jeito de ser</h4>
      <div className="chips">
        {creature.personality.map((trait) => (
          <span key={trait} className="chip chip--trait">
            {trait}
          </span>
        ))}
      </div>
      <h4>genes</h4>
      <p className="dna">{creature.dna.replace(/(.{13})/g, '$1 ')}</p>
      <button
        type="button"
        className="pixbtn pixbtn--word"
        onClick={() => useUiStore.getState().actions.openLab(true, creature.id)}
        title="Tira um fio de pelo e abre o laboratório"
      >
        <PixelIcon name="scope" />
        levar um fio ao laboratório
      </button>
      <button
        type="button"
        className="pixbtn pixbtn--word"
        onClick={() => useUiStore.getState().actions.openMail(true, creature.id)}
        title="Vira um link ou um cartão, para o jardim de outra pessoa"
      >
        <PixelIcon name="mail" />
        mandar para alguém
      </button>
    </>
  );
}

/** O que ela sabe fazer com as coisas. O que ainda não sabe aparece como um quase. */
function Knowhow({ creature }: { creature: CreatureSnapshot }) {
  return (
    <>
      <h4>sabe fazer</h4>
      {creature.crafts.length === 0 ? (
        <p className="note">
          nada ainda. Deixe um graveto ou uma semente por perto, ou faça você na frente dela.
        </p>
      ) : (
        <ul className="crafts">
          {creature.crafts.map((one) => (
            <li key={one.craft} className={one.know >= KNOWS ? 'craft' : 'craft craft--almost'}>
              <span>{one.know >= KNOWS ? one.text : `quase: ${one.text}`}</span>
              <i style={{ width: `${Math.round(one.know * 100)}%` }} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** O que a vida e a sua mão ensinaram: o que ela gosta e o que evita. */
function Lessons({ creature }: { creature: CreatureSnapshot }) {
  const learned = creature.habits
    .filter((one) => DEED_TEXT[one.intent] && one.tries > 2 && Math.abs(one.value - 0.5) > 0.12)
    .sort((a, b) => Math.abs(b.value - 0.5) - Math.abs(a.value - 0.5))
    .slice(0, 6);
  return (
    <>
      <h4>o que aprendeu</h4>
      {learned.length === 0 ? (
        <p className="note">nada ainda. Faça carinho logo depois de uma coisa boa e ela repete.</p>
      ) : (
        <div className="chips">
          {learned.map((one) => (
            <span key={one.intent} className={one.value > 0.5 ? 'chip' : 'chip chip--no'}>
              {one.value > 0.5 ? 'gosta de ' : 'evita '}
              {DEED_TEXT[one.intent]}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function climateText(creature: CreatureSnapshot): string {
  const place = BIOME_NAME[creature.place] ?? 'este lugar';
  if (creature.chill < -0.35) return `${place}: frio demais para o corpo dela. Ela não vai ficar.`;
  if (creature.chill < -0.05) return `${place}: um pouco frio para ela.`;
  if (creature.chill > 0.35) return `${place}: calor demais debaixo desse pelo.`;
  if (creature.chill > 0.05) return `${place}: um pouco quente para ela.`;
  return `${place}: o corpo dela combina com este lugar.`;
}

function Kinfolk({ creature }: { creature: CreatureSnapshot }) {
  const { family } = creature;
  const actions = useUiStore((state) => state.actions);
  const empty = family.parents.length + family.siblings.length + family.children.length === 0;
  return (
    <>
      <Bonds ties={creature.ties} she={creature.name} />
      <h4>família</h4>
      <p className="note">{creature.origin}</p>
      {creature.serial > 0 && (
        <button
          type="button"
          className="pixbtn pixbtn--word"
          onClick={() => actions.readLife(creature.serial)}
        >
          <PixelIcon name="book" /> a vida dela
        </button>
      )}
      {empty && <p className="note">Por enquanto, ela é a família inteira.</p>}
      <Relatives
        title={family.parents.length === 1 ? 'de quem brotou' : 'pais'}
        kin={family.parents}
      />
      <Relatives title={`filhotes (${family.children.length})`} kin={family.children} />
      <Relatives title={`irmãs e irmãos (${family.siblings.length})`} kin={family.siblings} />
      {family.descent.length > 1 && (
        <>
          <h4>desde o começo</h4>
          <p className="note">
            {[...family.descent.map((kin) => kin.name), creature.name].join(' → ')}
          </p>
        </>
      )}
    </>
  );
}

function Relatives({ title, kin }: { title: string; kin: Kin[] }) {
  const actions = useUiStore((state) => state.actions);
  if (kin.length === 0) return null;
  // As vivas na frente: são as que dá para ir visitar.
  const sorted = [...kin].sort((a, b) => Number(b.alive) - Number(a.alive) || b.serial - a.serial);
  return (
    <>
      <h4>{title}</h4>
      <div className="kin">
        {sorted.slice(0, 12).map((one) => (
          <button
            key={one.serial}
            type="button"
            className={one.alive || one.away ? 'kin__one' : 'kin__one kin__one--gone'}
            onClick={() => (one.alive ? actions.select(one.entity) : actions.readLife(one.serial))}
            title={
              one.alive
                ? `Ir até ${one.name}`
                : `A vida de ${one.name}, que ${one.away ? 'está viajando' : 'já se foi'}`
            }
          >
            <StillPortrait look={one.look} gone={!one.alive && !one.away} />
            <span>{one.name}</span>
          </button>
        ))}
      </div>
      {sorted.length > 12 && <p className="note">e mais {sorted.length - 12}</p>}
    </>
  );
}

function Diary({ creature }: { creature: CreatureSnapshot }) {
  if (creature.memories.length === 0) {
    return <p className="note">A primeira página ainda está em branco.</p>;
  }
  return (
    <ul className="diary">
      {creature.memories.map((memory, i) => (
        <li key={`${memory.tick}-${i}`} className={memory.valence >= 0 ? 'good' : 'bad'}>
          <PixelIcon name={memory.valence >= 0 ? 'heart' : 'heartBroken'} size={14} />
          <span>
            {memory.text}
            <em>{agoText(memory.age)}</em>
          </span>
        </li>
      ))}
    </ul>
  );
}

function agoText(seconds: number): string {
  if (seconds < 45) return 'agora há pouco';
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `há ${minutes} min` : `há ${Math.round(minutes / 60)} h`;
}
