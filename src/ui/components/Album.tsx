import { useMemo, useState } from 'react';
import type { FindCard, FindGroup, GeneLine, Kin, Life, PersonLine } from '@simulation';
import { useUiStore } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';
import { PixelIcon } from './PixelIcon';
import { whenOf } from './when';

// --- AS FAMÍLIAS ----------------------------------------------------------------

/**
 * O ÁLBUM DE FAMÍLIA.
 *
 * Primeiro, todo mundo que o jardim lembra. Tocar em alguém abre a VIDA dela: os
 * avós em cima, os filhotes embaixo, e no meio o que ela viveu, contado por ela.
 * Dali se passeia de parente em parente — e quem já morreu continua contando.
 */
export function Families() {
  const life = useUiStore((state) => state.life);
  const reading = useUiStore((state) => state.reading);
  return reading !== null && life ? <OneLife life={life} /> : <Everyone />;
}

const PAGE = 48;
type Show = 'alive' | 'named' | 'gone' | 'all';
const SHOWS: ReadonlyArray<{ key: Show; label: string; keep(one: PersonLine): boolean }> = [
  { key: 'alive', label: 'aqui', keep: (one) => one.alive },
  { key: 'named', label: 'que você batizou', keep: (one) => one.named },
  { key: 'gone', label: 'que já se foram', keep: (one) => one.died !== null },
  { key: 'all', label: 'todas', keep: () => true },
];

function Everyone() {
  const people = useUiStore((state) => state.people);
  const actions = useUiStore((state) => state.actions);
  const [show, setShow] = useState<Show>('alive');
  const [pages, setPages] = useState(1);
  const kept = useMemo(
    () => people.filter(SHOWS.find((one) => one.key === show)?.keep ?? (() => true)),
    [people, show],
  );
  return (
    <>
      <div className="book__picks">
        {SHOWS.map((one) => (
          <button
            key={one.key}
            type="button"
            className={show === one.key ? 'chip chip--on' : 'chip'}
            onClick={() => {
              setShow(one.key);
              setPages(1);
            }}
          >
            {one.label}
          </button>
        ))}
      </div>
      {kept.length === 0 && <p className="note">Ninguém, por enquanto.</p>}
      <div className="kin kin--album">
        {kept.slice(0, pages * PAGE).map((one) => (
          <Face key={one.serial} one={one} onOpen={actions.readLife} />
        ))}
      </div>
      {kept.length > pages * PAGE && (
        <button
          type="button"
          className="pixbtn pixbtn--word"
          onClick={() => setPages((was) => was + 1)}
        >
          mais {Math.min(PAGE, kept.length - pages * PAGE)}
        </button>
      )}
    </>
  );
}

function Face({ one, onOpen }: { one: Kin; onOpen(serial: number): void }) {
  return (
    <button
      type="button"
      className={one.alive || one.away ? 'kin__one' : 'kin__one kin__one--gone'}
      onClick={() => onOpen(one.serial)}
      title={`A vida de ${one.name}`}
    >
      <StillPortrait look={one.look} gone={!one.alive && !one.away} />
      <span>{one.name}</span>
    </button>
  );
}

function Row({ title, kin }: { title: string; kin: Kin[] }) {
  const actions = useUiStore((state) => state.actions);
  const [all, setAll] = useState(false);
  if (kin.length === 0) return null;
  const shown = all ? kin : kin.slice(0, 10);
  return (
    <div className="pedigree__row">
      <h4>{title}</h4>
      <div className="kin">
        {shown.map((one) => (
          <Face key={one.serial} one={one} onOpen={actions.readLife} />
        ))}
        {!all && kin.length > shown.length && (
          <button type="button" className="chip" onClick={() => setAll(true)}>
            mais {kin.length - shown.length}
          </button>
        )}
      </div>
    </div>
  );
}

const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;

/** Segundos vividos, do jeito que se diz a idade de alguém. */
const agedText = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'menos de um minuto';
  return minutes < 60
    ? many(minutes, 'minuto', 'minutos')
    : `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;
};

const sentence = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

function OneLife({ life }: { life: Life }) {
  const actions = useUiStore((state) => state.actions);
  const setOpen = useUiStore((state) => state.setBookOpen);
  const gone = life.died !== null;
  const facts = [
    life.traits.length > 0 && life.traits.join(', '),
    life.words > 0 && `${gone ? 'sabia' : 'sabe'} ${many(life.words, 'palavra', 'palavras')}`,
    life.friend && `melhor amiga: ${life.friend}`,
    life.children.length > 0 && many(life.children.length, 'filhote', 'filhotes'),
    life.grandchildren > 0 && many(life.grandchildren, 'neto', 'netos'),
  ].filter((one): one is string => !!one);

  return (
    <article className="life">
      <button type="button" className="chip" onClick={() => actions.readLife(null)}>
        ‹ todas
      </button>

      <div className="pedigree">
        <Row title="avós" kin={life.grandparents} />
        <Row title={life.parents.length === 1 ? 'brotou de' : 'pais'} kin={life.parents} />
      </div>

      <header className="life__who">
        <StillPortrait look={life.look} gone={gone} />
        <div>
          <h3>{life.name}</h3>
          <span>
            {life.generation}ª geração{life.people && ` · ${life.people}`}
            {life.named && ' · você deu este nome'}
          </span>
          <span>
            {gone
              ? `viveu ${agedText(life.lived)} · partiu aos ${whenOf(life.died ?? 0)}`
              : `${agedText(life.lived)} de vida`}
          </span>
          {life.alive && (
            <button
              type="button"
              className="pixbtn pixbtn--word"
              onClick={() => {
                actions.select(life.entity);
                setOpen(false);
              }}
            >
              ir até ela
            </button>
          )}
        </div>
      </header>
      <p className="life__facts">
        {life.origin}
        {life.stamps.length > 1 && ` Já passou por ${life.stamps.slice(1).join(', ')}.`} Tem{' '}
        {life.body}.{facts.length > 0 && ` ${sentence(facts.join(' · '))}`}
      </p>

      <ol className="story life__story">
        {life.story.map((line) => (
          <li key={`${line.tick}-${line.text}`} className={line.sad ? 'mark mark--sad' : 'mark'}>
            <time>{whenOf(line.tick)}</time>
            <span>
              {line.text}
              {(line.times ?? 1) > 1 && <em> · {line.times} vezes</em>}
            </span>
          </li>
        ))}
        {life.ending && (
          <li className="mark mark--end">
            {gone && <time>{whenOf(life.died ?? 0)}</time>}
            <span>{life.ending}</span>
          </li>
        )}
      </ol>
      {life.story.length === 0 && (
        <p className="note">O livro ainda não anotava a vida de cada uma quando ela viveu.</p>
      )}

      <div className="pedigree">
        <Row title="irmãs e irmãos" kin={life.siblings} />
        <Row title="filhotes" kin={life.children} />
      </div>
    </article>
  );
}

// --- A ENCICLOPÉDIA -------------------------------------------------------------

const GROUPS: ReadonlyArray<{ key: FindGroup | 'genes'; label: string; about: string }> = [
  { key: 'act', label: 'o que elas fazem', about: 'Quem fez primeiro, e quando.' },
  { key: 'form', label: 'corpos', about: 'Formas que nasceram neste jardim.' },
  { key: 'rare', label: 'raras', about: 'Mutações que mudam a pele inteira.' },
  { key: 'species', label: 'jeitos', about: 'O jeito de ser que passa de mãe para filha.' },
  { key: 'wild', label: 'bichos', about: 'Quem mais mora aqui. Alguém precisa chegar perto.' },
  { key: 'genes', label: 'genes', about: 'Onde a espécie está agora, gene por gene.' },
];

/**
 * A ENCICLOPÉDIA.
 *
 * O que ninguém viu é uma sombra com uma pista. Ela se escreve jogando.
 */
export function Findings() {
  const finds = useUiStore((state) => state.finds);
  const [group, setGroup] = useState<FindGroup | 'genes'>('act');
  const count = (key: string): string => {
    const all = finds.filter((one) => one.group === key);
    return `${all.filter((one) => one.found).length}/${all.length}`;
  };
  return (
    <>
      <div className="book__picks">
        {GROUPS.map((one) => (
          <button
            key={one.key}
            type="button"
            className={group === one.key ? 'chip chip--on' : 'chip'}
            onClick={() => setGroup(one.key)}
          >
            {one.label} {one.key !== 'genes' && <small>{count(one.key)}</small>}
          </button>
        ))}
      </div>
      <p className="note">{GROUPS.find((one) => one.key === group)?.about}</p>
      {group === 'genes' ? (
        <GenePool />
      ) : (
        <ul className="finds">
          {finds
            .filter((one) => one.group === group)
            .map((one) => (
              <Finding key={one.key} one={one} />
            ))}
        </ul>
      )}
    </>
  );
}

function Finding({ one }: { one: FindCard }) {
  const actions = useUiStore((state) => state.actions);
  const { found } = one;
  if (!found) {
    return (
      <li className="finds__one finds__one--dark">
        {one.look ? <StillPortrait look={one.look} /> : <b className="finds__what">?</b>}
        <div>
          <b>???</b>
          <span>{one.hint}</span>
        </div>
      </li>
    );
  }
  return (
    <li className="finds__one">
      {one.look ? (
        <StillPortrait look={one.look} />
      ) : (
        <span className="finds__what">
          <PixelIcon name="star" size={26} />
        </span>
      )}
      <div>
        <b>{one.name}</b>
        <span>{one.text}</span>
        {found.by === '' ? (
          <span className="finds__by">já estava aqui</span>
        ) : (
          <button
            type="button"
            className="finds__by"
            onClick={() => actions.readLife(found.serial)}
            title={`A vida de ${found.by}`}
          >
            {found.by}, aos {whenOf(found.tick)}
          </button>
        )}
      </div>
    </li>
  );
}

/** Uma régua por gene. O risco do meio é onde o ancestral estava. */
function GenePool() {
  const genes = useUiStore((state) => state.genes);
  if (genes.length === 0) return <p className="note">Não há ninguém para medir.</p>;
  return (
    <ul className="genes">
      {genes.map((one: GeneLine) => (
        <li key={one.key}>
          <b>{one.name}</b>
          <div
            className="genes__rule"
            title={`de ${Math.round(one.from * 100)} a ${Math.round(one.to * 100)}, média ${Math.round(one.mean * 100)}`}
          >
            <i style={{ left: `${one.from * 100}%`, width: `${(one.to - one.from) * 100}%` }} />
            <u style={{ left: `${one.mean * 100}%` }} />
          </div>
          <span>{one.low}</span>
          <span>{one.high}</span>
        </li>
      ))}
    </ul>
  );
}
