import { useEffect, useMemo, useRef, useState } from 'react';
import { RARE_FIRST, RARE_NAME } from '@core';
import type {
  Donor,
  GeneKey,
  LabLine,
  MixReply,
  Mixture,
  Recipe,
  SampleReply,
  SampleView,
} from '@simulation';
import { useUiStore } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';
import { PixelIcon } from './PixelIcon';

/**
 * O LABORATÓRIO, na tecla L.
 *
 * Da esquerda para a direita, na ordem em que se pensa: o que há na geladeira, os dois
 * fios escolhidos com os genes de um contra os do outro, e quem pode nascer disso.
 *
 * Mostra o que o jardim esconde — quem carrega uma cor rara sem mostrar —, e é por isso
 * que vale a visita mesmo de quem não quer fazer ovo nenhum.
 */
const REFUSED: Readonly<Record<Exclude<MixReply, 'placed'>, string>> = {
  crowded: 'O jardim está cheio. Não cabe mais ninguém.',
  busy: 'A máquina ainda está esfriando.',
  nowhere: 'Não achei um lugar seco para o ovo. Leve a câmera para outro canto.',
  gone: 'Esse fio não está mais na geladeira.',
};
const NO_HAIR: Readonly<Record<Exclude<SampleReply, 'taken'>, string>> = {
  have: 'O fio dela já está aqui.',
  full: 'A geladeira está cheia. Jogue um fora para caber outro.',
  gone: 'Ela não está mais aqui.',
};

export function LabButton() {
  const open = useUiStore((state) => state.lab !== null);
  const actions = useUiStore((state) => state.actions);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'l' || event.key === 'L') actions.openLab(!open);
      if (event.key === 'Escape' && open) actions.openLab(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions, open]);
  return (
    <button
      type="button"
      className="labdoor pixbtn"
      onClick={() => actions.openLab(true)}
      title="O laboratório (L)"
      aria-label="Abrir o laboratório"
    >
      <PixelIcon name="scope" size={27} />
    </button>
  );
}

export function Laboratory() {
  const open = useUiStore((state) => state.lab !== null);
  const actions = useUiStore((state) => state.actions);
  if (!open) return null;
  return (
    <div className="book" onClick={() => actions.openLab(false)}>
      <div className="book__pages lab" onClick={(event) => event.stopPropagation()}>
        <Bench />
      </div>
    </div>
  );
}

function Bench() {
  const lab = useUiStore((state) => state.lab)!;
  const actions = useUiStore((state) => state.actions);
  const [a, setA] = useState<number | null>(lab.focus);
  const [b, setB] = useState<number | null>(null);
  const [recipe, setRecipe] = useState<Recipe>({});
  const [picking, setPicking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const samples = lab.samples;
  const one = samples.find((sample) => sample.id === a) ?? null;
  const two = samples.find((sample) => sample.id === b) ?? null;
  const [idA, idB] = [one?.id ?? null, two?.id ?? null];
  const mixture = useMemo(
    () => (idA === null ? null : actions.readMixture(idA, idB, recipe)),
    // `made` muda a sorte da máquina, e com ela o que pode nascer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actions, idA, idB, recipe, lab.made],
  );

  const load = (id: number): void => {
    setSaid(null);
    if (id === a) return (setA(b), setB(null), setRecipe({}));
    if (id === b) return (setB(null), setRecipe({}));
    if (one === null) setA(id);
    else setB(id);
    setRecipe({});
  };
  const pick = (key: GeneKey, donor: Donor | null): void => {
    const next: Partial<Record<GeneKey, Donor>> = { ...recipe };
    if (donor === null) delete next[key];
    else next[key] = donor;
    if (Object.keys(next).length > lab.choices) {
      setSaid(`Dá para escolher ${lab.choices} genes por ovo. O resto é sorte.`);
      return;
    }
    setSaid(null);
    setRecipe(next);
  };
  const take = (id: number): void => {
    const reply = actions.takeSample(id);
    setPicking(false);
    setSaid(reply === 'taken' ? null : NO_HAIR[reply]);
    if (reply !== 'taken') return;
    const fresh = useUiStore.getState().lab?.samples.at(-1);
    if (fresh) load(fresh.id);
  };
  const make = (): void => {
    if (idA === null) return;
    const reply = actions.mix(idA, idB, recipe);
    if (reply !== 'placed') setSaid(REFUSED[reply]);
  };

  return (
    <>
      <header className="lab__top">
        <PixelIcon name="scope" size={27} />
        <h3>laboratório</h3>
        <button
          type="button"
          className="pixbtn"
          onClick={() => actions.openLab(false)}
          aria-label="Fechar o laboratório"
        >
          <PixelIcon name="close" />
        </button>
      </header>
      <div className="lab__bench">
        <section className="lab__shelf" aria-label="Geladeira">
          <h4>
            geladeira{' '}
            <small>
              {samples.length}/{lab.most}
            </small>
          </h4>
          <div className="lab__slots">
            <button
              type="button"
              className="lab__slot lab__slot--new"
              disabled={samples.length >= lab.most}
              onClick={() => setPicking(!picking)}
              aria-expanded={picking}
            >
              <b>+</b>
              <span>fio de pelo</span>
            </button>
            {samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                className={
                  sample === one
                    ? 'lab__slot lab__slot--a'
                    : sample === two
                      ? 'lab__slot lab__slot--b'
                      : 'lab__slot'
                }
                onClick={() => load(sample.id)}
                title={whose(sample)}
              >
                <StillPortrait look={sample.look} gone={sample.entity < 0 && !sample.home} />
                <span>{sample.name}</span>
              </button>
            ))}
          </div>
        </section>
        {picking ? (
          <People onPick={take} have={new Set(samples.map((sample) => sample.serial))} />
        ) : one && mixture ? (
          <>
            <section className="lab__table">
              <div className="lab__pair">
                <Strand sample={one} side="a" onDrop={() => actions.dropSample(one.id)} />
                {two ? (
                  <Strand sample={two} side="b" onDrop={() => actions.dropSample(two.id)} />
                ) : (
                  <p className="lab__hole">
                    Escolha outro fio para juntar os dois. Ou siga só com este: sai alguém com o
                    mesmo corpo, que não se lembra de nada.
                  </p>
                )}
              </div>
              <ul className="splice">
                {mixture.lines.map((line) => (
                  <GeneRow
                    key={line.key}
                    line={line}
                    pair={two !== null}
                    donor={recipe[line.key] ?? null}
                    onPick={pick}
                  />
                ))}
              </ul>
            </section>
            <Outcome
              mixture={mixture}
              alone={two === null}
              rest={lab.rest}
              said={said}
              onMake={make}
            />
          </>
        ) : (
          <div className="lab__empty">
            <Helix strand={EXAMPLE} />
            <p>
              Um fio de pelo guarda tudo o que ela é: o que se vê, o que não se vê, e a cor rara que
              ela carrega sem mostrar.
            </p>
            <p>
              {samples.length === 0
                ? 'Comece tirando o fio de alguém. Ela só leva um sustinho.'
                : 'Toque num fio para olhar de perto. Com dois, dá para fazer um ovo.'}
            </p>
            {said && <p className="lab__said">{said}</p>}
          </div>
        )}
      </div>
    </>
  );
}

const whose = (sample: SampleView): string =>
  sample.home
    ? `${sample.name}, de ${sample.home}`
    : sample.entity < 0
      ? `${sample.name}, que já se foi`
      : `${sample.name}, ${sample.generation}ª geração`;

/** Um fio na bancada: a cara, a fita, e o que ela esconde. */
function Strand({ sample, side, onDrop }: { sample: SampleView; side: Donor; onDrop: () => void }) {
  // Jogar fora o fio de quem já morreu não tem volta: pergunta uma vez.
  const [sure, setSure] = useState(false);
  return (
    <div className={`strand strand--${side}`}>
      <StillPortrait look={sample.look} gone={sample.entity < 0 && !sample.home} />
      <div className="strand__who">
        <b>{sample.name}</b>
        <small>
          {sample.home
            ? `de ${sample.home}`
            : `${sample.generation}ª geração${sample.entity < 0 ? ' · já se foi' : ''}`}
        </small>
        <Helix strand={sample.strand} />
      </div>
      <p className="strand__secret">
        {sample.rare > 0 && (
          <span title={RARE_FIRST[sample.rare]}>
            É <b>{RARE_NAME[sample.rare]}</b>.{' '}
          </span>
        )}
        {sample.secret > 0 ? (
          <span>
            Carrega sem mostrar: <b>{RARE_NAME[sample.secret]}</b>.
          </span>
        ) : (
          sample.rare === 0 && <span>Nenhuma cor rara escondida.</span>
        )}
      </p>
      <button
        type="button"
        className="strand__drop"
        onClick={() => (sure ? onDrop() : setSure(true))}
        onBlur={() => setSure(false)}
      >
        {sure ? 'jogar fora mesmo?' : 'jogar fora'}
      </button>
    </div>
  );
}

function GeneRow({
  line,
  pair,
  donor,
  onPick,
}: {
  line: LabLine;
  pair: boolean;
  donor: Donor | null;
  onPick: (key: GeneKey, donor: Donor | null) => void;
}) {
  const same = Math.abs(line.a - line.b) < 0.03;
  return (
    <li className={pair ? 'splice__row' : 'splice__row splice__row--one'}>
      <b>{line.name}</b>
      <span className="splice__rule">
        {pair && (
          <u
            style={{
              left: `${Math.min(line.a, line.b) * 100}%`,
              width: `${Math.abs(line.a - line.b) * 100}%`,
            }}
          />
        )}
        <i className="splice__at splice__at--a" style={{ left: `${line.a * 100}%` }} />
        {pair && <i className="splice__at splice__at--b" style={{ left: `${line.b * 100}%` }} />}
      </span>
      <small>{line.low}</small>
      <small>{line.high}</small>
      {pair && (
        <span className="splice__pick" role="group" aria-label={`De quem vem: ${line.name}`}>
          {same ? (
            <em>igual</em>
          ) : (
            (['a', null, 'b'] as const).map((side) => (
              <button
                key={side ?? 'luck'}
                type="button"
                className={`splice__side splice__side--${side ?? 'luck'}${donor === side ? ' splice__side--on' : ''}`}
                aria-pressed={donor === side}
                aria-label={side === null ? 'sorte' : side === 'a' ? 'da primeira' : 'da segunda'}
                onClick={() => onPick(line.key, side)}
              >
                {side === null ? '?' : ''}
              </button>
            ))
          )}
        </span>
      )}
    </li>
  );
}

const BLOOD = {
  [-1]: 'Parentes demais: quem nascer vive menos e adoece mais.',
  0: 'Nem parentes, nem estranhas.',
  1: 'Sangue distante: quem nascer sai mais forte.',
} as const;

function Outcome({
  mixture,
  alone,
  rest,
  said,
  onMake,
}: {
  mixture: Mixture;
  alone: boolean;
  rest: number;
  said: string | null;
  onMake: () => void;
}) {
  return (
    <section className="lab__out">
      <h4>{alone ? 'sai alguém assim' : 'pode nascer assim'}</h4>
      <div className="lab__litter">
        {mixture.litter.map((look, i) => (
          <StillPortrait key={i} look={look} stage={0.35} />
        ))}
      </div>
      <p className={mixture.blood < 0 ? 'lab__blood lab__blood--bad' : 'lab__blood'}>
        {alone ? 'Cópia de uma só: vive menos e adoece mais.' : BLOOD[mixture.blood]}
      </p>
      {mixture.odds.length > 0 && (
        <ul className="lab__odds">
          {mixture.odds.map((one) => (
            <li key={one.rare}>
              <b>{RARE_NAME[one.rare]}</b>
              <span>
                {[
                  one.shown > 0 && `${one.shown * 4} em 4 nasce assim`,
                  one.hidden > 0 && `${one.hidden * 4} em 4 carrega sem mostrar`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="lab__make">
        {said && <p className="lab__said">{said}</p>}
        <button
          type="button"
          className="pixbtn pixbtn--word lab__go"
          disabled={rest > 0}
          onClick={onMake}
        >
          <PixelIcon name="scope" />
          {rest > 0 ? `esfriando: ${rest}s` : alone ? 'fazer uma cópia' : 'fazer o ovo'}
        </button>
        {mixture.extra > 0 && (
          <small>Você escolheu genes: o ovo demora {mixture.extra}s a mais.</small>
        )}
      </div>
    </section>
  );
}

/** De quem tirar o fio. */
function People({ onPick, have }: { onPick: (id: number) => void; have: ReadonlySet<number> }) {
  const people = useUiStore((state) => state.people);
  const living = people.filter((one) => one.alive && one.hatched && one.entity >= 0);
  if (living.length === 0) return <p className="lab__empty">Não há ninguém no jardim ainda.</p>;
  return (
    <div className="lab__people">
      <p>De quem?</p>
      <div className="lab__slots lab__slots--wide">
        {living.map((one) => (
          <button
            key={one.serial}
            type="button"
            className="lab__slot"
            disabled={have.has(one.serial)}
            onClick={() => onPick(one.entity)}
          >
            <StillPortrait look={one.look} />
            <span>{one.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// --- A FITA ------------------------------------------------------------------------------

const BASES = ['#5fb0e0', '#6faa4c', '#f5c842', '#e0566a'] as const;
const EXAMPLE = Array.from({ length: 22 }, (_, i) => ((i * 37) % 22) / 22);
const STEP = 5;
const HIGH = 25;

/** Cada degrau é um gene, e a cor diz para que lado ele puxa. Gira devagar. */
function Helix({ strand }: { strand: readonly number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const width = strand.length * STEP + 2;
  const signature = strand.map((gene) => Math.min(3, Math.floor(gene * 4))).join('');
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    let turn = 0;
    const draw = (): void => {
      ctx.clearRect(0, 0, width, HIGH);
      for (let i = 0; i < signature.length; i++) {
        const x = i * STEP + 1;
        const angle = i * 0.42 + turn;
        const reach = Math.round(Math.sin(angle) * 9);
        const mid = Math.floor(HIGH / 2);
        const near = Math.cos(angle) > 0;
        ctx.fillStyle = BASES[Number(signature[i])]!;
        const [top, bottom] = [mid - Math.abs(reach), mid + Math.abs(reach)];
        ctx.fillRect(x + 1, top, 2, bottom - top + 1);
        ctx.fillStyle = near ? '#4a2c22' : '#c9a26a';
        ctx.fillRect(x, mid + reach - 1, 4, 3);
        ctx.fillStyle = near ? '#c9a26a' : '#4a2c22';
        ctx.fillRect(x, mid - reach - 1, 4, 3);
      }
    };
    draw();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      turn += 0.16;
      draw();
    }, 110);
    return () => window.clearInterval(timer);
  }, [signature, width]);
  return <canvas ref={ref} className="helix" width={width} height={HIGH} aria-hidden />;
}
