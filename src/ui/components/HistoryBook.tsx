import { useEffect, useState, type ReactNode } from 'react';
import { BIOME_IN } from '@core';
import type { ChronicleEntry, Grave, LineageRecord } from '@simulation';
import { useUiStore, type GardenCard } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';
import { PixelIcon, type IconName } from './PixelIcon';
import { Families, Findings } from './Album';
import { WebOfTies } from './Bonds';
import { whenOf } from './when';

/**
 * O LIVRO DO JARDIM.
 *
 * - **O sussurro**: as últimas coisas que aconteceram passam no canto e somem.
 * - **O livro** (o ícone no canto, ou a tecla H), com seis capítulos:
 *   a história; as FAMÍLIAS — a vida de cada uma, os povos e as pedras de quem
 *   já se foi —; os LAÇOS, a teia de quem é de quem; as DESCOBERTAS, que se escrevem jogando; o seu caderno da LÍNGUA
 *   DELAS; e a estante dos seus jardins.
 *
 * Sem isto, uma morte é um desenho a menos e uma espécie nova é uma cor
 * diferente. Com isto, têm nome, data e parentes.
 */
type Chapter = 'story' | 'tree' | 'ties' | 'finds' | 'words' | 'gardens';
const CHAPTERS: ReadonlyArray<{ key: Chapter; icon: IconName; label: string }> = [
  { key: 'story', icon: 'book', label: 'história' },
  { key: 'tree', icon: 'tree', label: 'famílias' },
  { key: 'ties', icon: 'heart', label: 'laços' },
  { key: 'finds', icon: 'star', label: 'descobertas' },
  { key: 'words', icon: 'speech', label: 'língua' },
  { key: 'gardens', icon: 'sprout', label: 'jardins' },
];

export function HistoryBook() {
  const recent = useUiStore((state) => state.recent);
  const open = useUiStore((state) => state.bookOpen);
  const setOpen = useUiStore((state) => state.setBookOpen);
  const [chapter, setChapter] = useState<Chapter>('story');
  const reading = useUiStore((state) => state.reading);
  const fresh = useUiStore((state) => state.fresh);
  const readFinds = useUiStore((state) => state.actions.readFinds);

  // Alguém pediu para ler uma vida, de qualquer lugar da tela: o livro abre nela.
  useEffect(() => {
    if (reading !== null) setChapter('tree');
  }, [reading]);
  // Ler as descobertas é o que faz deixarem de ser novidade.
  useEffect(() => {
    if (open && chapter === 'finds' && fresh > 0) readFinds();
  }, [open, chapter, fresh, readFinds]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'h' || event.key === 'H') setOpen(!useUiStore.getState().bookOpen);
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  return (
    <>
      <button
        type="button"
        className="bookmark pixbtn"
        onClick={() => setOpen(true)}
        title="O livro do jardim (H)"
        aria-label="Abrir o livro do jardim"
      >
        <PixelIcon name="book" size={27} />
        {fresh > 0 && <span className="fresh">{fresh}</span>}
      </button>
      {!open && recent.length > 0 && (
        <div className="whisper">
          {recent.map((entry, i) => (
            <div
              key={`${entry.tick}-${i}`}
              className={entry.landmark ? 'whisper__line whisper__line--mark' : 'whisper__line'}
              style={{ opacity: 1 - i * 0.28 }}
            >
              {entry.text}
            </div>
          ))}
        </div>
      )}
      {open && (
        <div className="book" onClick={() => setOpen(false)}>
          <div className="book__pages" onClick={(event) => event.stopPropagation()}>
            <header className="book__top">
              {CHAPTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={chapter === item.key ? 'book__tab book__tab--on' : 'book__tab'}
                  onClick={() => setChapter(item.key)}
                >
                  <PixelIcon name={item.icon} />
                  <span>{item.label}</span>
                  {item.key === 'finds' && fresh > 0 && <span className="fresh">{fresh}</span>}
                </button>
              ))}
              <button
                type="button"
                className="pixbtn book__close"
                onClick={() => setOpen(false)}
                aria-label="Fechar o livro"
              >
                <PixelIcon name="close" />
              </button>
            </header>
            <div className="book__body">
              {chapter === 'story' && <Story />}
              {chapter === 'tree' && <Ancestry />}
              {chapter === 'ties' && <WebOfTies />}
              {chapter === 'finds' && <Findings />}
              {chapter === 'words' && <Tongues />}
              {chapter === 'gardens' && <Gardens />}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Story() {
  const book = useUiStore((state) => state.book);
  const [onlyMarks, setOnlyMarks] = useState(true);
  const lines = onlyMarks ? book.filter((entry) => entry.landmark) : book;
  return (
    <>
      <label className="book__filter">
        <input
          type="checkbox"
          checked={onlyMarks}
          onChange={(event) => setOnlyMarks(event.target.checked)}
        />
        só os marcos
      </label>
      {lines.length === 0 && <p className="note">Nada aconteceu ainda.</p>}
      <ol className="story">
        {lines.map((entry: ChronicleEntry, i) => (
          <li key={`${entry.tick}-${i}`} className={entry.landmark ? 'mark' : ''}>
            <time>{whenOf(entry.tick)}</time>
            <span>{entry.text}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

type Branch = 'lives' | 'peoples' | 'stones';
const BRANCHES: ReadonlyArray<{ key: Branch; label: string }> = [
  { key: 'lives', label: 'a vida de cada uma' },
  { key: 'peoples', label: 'árvore dos povos' },
  { key: 'stones', label: 'as pedras' },
];

function Ancestry() {
  const [branch, setBranch] = useState<Branch>('lives');
  const reading = useUiStore((state) => state.reading);
  useEffect(() => {
    if (reading !== null) setBranch('lives');
  }, [reading]);
  return (
    <>
      <nav className="tabs book__branches">
        {BRANCHES.map((one) => (
          <button
            key={one.key}
            type="button"
            className={branch === one.key ? 'tabs__tab tabs__tab--on' : 'tabs__tab'}
            onClick={() => setBranch(one.key)}
          >
            <span>{one.label}</span>
          </button>
        ))}
      </nav>
      {branch === 'lives' && <Families />}
      {branch === 'peoples' && <TreeOfLife />}
      {branch === 'stones' && <Stones />}
    </>
  );
}

/**
 * A árvore, desenhada como as árvores se contam: de quem para quem.
 *
 * Cada povo é um galho pendurado no povo de que saiu, com o rosto da fundadora.
 * Galho seco é linhagem extinta — e ela continua na árvore, porque os netos dela
 * talvez ainda estejam aí.
 */
function TreeOfLife() {
  const lineages = useUiStore((state) => state.lineages);
  const alive = lineages.filter((one) => one.alive > 0).length;

  const branch = (parent: number): ReactNode => {
    const children = lineages.filter((one) => one.parent === parent);
    if (children.length === 0) return null;
    return (
      <ul className="lifetree">
        {children.map((one) => (
          <li key={one.id}>
            <Lineage one={one} />
            {branch(one.id)}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <>
      <p className="note">
        {lineages.length <= 1
          ? 'Uma forma só, por enquanto. Quando quatro criaturas vivas tiverem o mesmo corpo novo, elas ganham um nome e um galho aqui.'
          : `${alive} ${alive === 1 ? 'povo vivo' : 'povos vivos'} de ${lineages.length} que já existiram.`}
      </p>
      {branch(-1)}
    </>
  );
}

function Lineage({ one }: { one: LineageRecord }) {
  const gone = one.extinct !== null;
  return (
    <div className={gone ? 'lineage lineage--gone' : 'lineage'}>
      <StillPortrait look={one.look} gone={gone} />
      <div>
        <b>{one.name}</b>
        <span>
          {gone
            ? `extintas aos ${whenOf(one.extinct ?? 0)}`
            : one.alive === 0
              ? 'ainda por nascer'
              : `${one.alive} ${one.alive === 1 ? 'viva' : 'vivas'}`}
          {one.peak > 0 && ` · já foram ${one.peak}`}
        </span>
        <span>
          {one.parent < 0
            ? 'o começo de tudo'
            : `surgiram ${BIOME_IN[one.home] ?? 'no jardim'} aos ${whenOf(one.born)}, com ${one.founder}`}
        </span>
      </div>
    </div>
  );
}

/**
 * O CADERNO DA LÍNGUA.
 *
 * Em cima, o que você já entendeu. Embaixo, o que só ouviu — com a cena em que
 * ouviu e quatro palpites. Quem prefere esperar, espera: ouvindo bastante, a
 * palavra se entrega sozinha.
 */
function Tongues() {
  const { words, spoken, known, yourName } = useUiStore((state) => state.language);
  const actions = useUiStore((state) => state.actions);
  const [wrong, setWrong] = useState<string | null>(null);
  const understood = words.filter((word) => word.text !== null);
  const riddles = words.filter((word) => word.text === null);

  if (words.length === 0) {
    return (
      <p className="note">
        Elas ainda não disseram nada que você tenha ouvido. Ninguém ensinou esta língua: elas a
        inventam quando precisam. Chegue perto com a câmera e escute.
      </p>
    );
  }
  return (
    <>
      <p className="note">
        {spoken === 0
          ? 'As primeiras palavras estão nascendo agora.'
          : `Elas já sabem dizer ${spoken} ${spoken === 1 ? 'coisa' : 'coisas'}; você entende ${known}.`}
        {yourName && (
          <>
            {' '}
            Você, para elas, é <b>“{yourName}”</b>.
          </>
        )}
      </p>
      {understood.length > 0 && (
        <ul className="lexicon">
          {understood.map((word) => (
            <li key={word.form}>
              <b>{word.form}</b>
              <span>{word.text}</span>
              <em title="Quantas criaturas preferem esta palavra">
                {word.share >= 0.02
                  ? `${Math.round(word.share * 100)}% dizem assim`
                  : 'poucas dizem assim'}
              </em>
            </li>
          ))}
        </ul>
      )}
      {riddles.length > 0 && <h4 className="book__sub">ainda sem tradução</h4>}
      <ul className="riddles">
        {riddles.slice(0, 24).map((word) => (
          <li key={word.form}>
            <div>
              <b>“{word.form}”</b>
              <span>
                ouvida {word.times === 1 ? 'uma vez' : `${word.times} vezes`}, {word.scene}. Quem
                disse primeiro: {word.by}
              </span>
            </div>
            {wrong === word.form ? (
              <p className="riddles__wrong">Não era isso. Escute mais um pouco.</p>
            ) : (
              <div className="riddles__guesses">
                {word.guesses.map((guess) => (
                  <button
                    key={guess.meaning}
                    type="button"
                    className="chip chip--guess"
                    onClick={() =>
                      setWrong(actions.guessWord(word.form, guess.meaning) ? null : word.form)
                    }
                  >
                    {guess.text}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Stones() {
  const graves = useUiStore((state) => state.graves);
  const actions = useUiStore((state) => state.actions);
  const setOpen = useUiStore((state) => state.setBookOpen);
  if (graves.length === 0) {
    return (
      <p className="note">
        Nenhuma pedra ainda. Quem deixa marca — a primeira, as que você batizou, as de família
        grande — ganha uma no lugar onde ficou.
      </p>
    );
  }
  return (
    <div className="stones">
      {[...graves].reverse().map((grave: Grave) => (
        <button
          key={grave.serial}
          type="button"
          className="stones__one"
          onClick={() => {
            actions.goTo(grave.x, grave.y);
            setOpen(false);
          }}
          title="Visitar"
        >
          <StillPortrait look={grave.look} gone />
          <div>
            <b>{grave.name}</b>
            <span>
              {grave.generation}ª geração · partiu aos {whenOf(grave.tick)}
            </span>
            <span>{grave.epitaph}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

/**
 * A ESTANTE.
 *
 * Começar de novo não apaga nada: o jardim de agora fica aqui, parado no
 * instante em que você saiu. Só some o que você mandar sumir — e isso se
 * pergunta duas vezes.
 */
function Gardens() {
  const gardens = useUiStore((state) => state.gardens);
  const visiting = useUiStore((state) => state.visiting);
  const actions = useUiStore((state) => state.actions);
  const [doomed, setDoomed] = useState<string | null>(null);

  useEffect(() => actions.listGardens(), [actions]);

  if (gardens === null) {
    return (
      <p className="note">
        Este navegador não deixa guardar nada aqui (acontece em janela anônima). O jardim vive
        enquanto a página estiver aberta.
      </p>
    );
  }
  return (
    <>
      <p className="note">
        {visiting
          ? 'Este jardim já está aberto em outra aba, e é ela quem guarda. O que acontecer nesta aqui se perde.'
          : 'Seu jardim se guarda sozinho, e espera parado quando você sai.'}
      </p>
      <div className="stones">
        {gardens.map((garden) => (
          <div key={garden.id} className="shelf__one">
            {garden.look && (
              <StillPortrait look={garden.look} gone={garden.population + garden.eggs === 0} />
            )}
            <div>
              <b>{residents(garden)}</b>
              <span>
                {whenOf(garden.tick)} de vida
                {garden.lineages > 1 && ` · ${garden.lineages} povos`}
              </span>
              <span>{garden.current ? 'você está aqui' : lastSeen(garden.touched)}</span>
            </div>
            {!garden.current && (
              <div className="shelf__acts">
                <button
                  type="button"
                  className="pixbtn pixbtn--word"
                  onClick={() => actions.openGarden(garden.id)}
                >
                  voltar para cá
                </button>
                <button
                  type="button"
                  className="shelf__forget"
                  onClick={() => {
                    if (doomed === garden.id) actions.forgetGarden(garden.id);
                    setDoomed(doomed === garden.id ? null : garden.id);
                  }}
                  onBlur={() => setDoomed(null)}
                >
                  {doomed === garden.id ? 'apagar para sempre?' : 'apagar'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {!visiting && (
        <button
          type="button"
          className="pixbtn pixbtn--word shelf__plant"
          onClick={() => actions.plantGarden()}
        >
          <PixelIcon name="sprout" /> começar outro jardim
        </button>
      )}
    </>
  );
}

const lastSeen = (touched: number): string =>
  `última visita em ${new Date(touched).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}`;

const residents = ({ population, eggs }: GardenCard): string => {
  if (population === 0) return eggs > 0 ? 'um ovo esperando' : 'silêncio';
  return population === 1 ? 'uma criatura' : `${population} criaturas`;
};
