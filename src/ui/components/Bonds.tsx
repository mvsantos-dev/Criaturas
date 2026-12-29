import { useMemo, useRef, useState } from 'react';
import { TIE_ART, TIE_INK, TIE_WORD, type TieSign } from '@core';
import type { Kin, TieView, TiesView, Web } from '@simulation';
import { useUiStore } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';

export function TieIcon({ sign, size = 18 }: { sign: TieSign; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      aria-hidden
    >
      {TIE_ART[sign].flatMap((row, y) =>
        [...row].map((letter, x) => {
          const ink = TIE_INK[letter];
          if (ink === undefined) return null;
          const fill = `#${ink.toString(16).padStart(6, '0')}`;
          return <rect key={y * 9 + x} x={x} y={y} width={1} height={1} fill={fill} />;
        }),
      )}
    </svg>
  );
}

const signOf = ({ stage }: TieView): TieSign | null =>
  stage === 2 ? 'best' : stage === 1 ? 'friend' : stage === -1 ? 'rival' : null;

/**
 * OS LAÇOS DELA.
 *
 * Cada linha tem dois lados, porque gostar tem dois lados: o que ela sente pela outra, e o
 * que a outra sente por ela. Quase nunca é igual, e é ali que mora a história.
 */
export function Bonds({ ties, she }: { ties: TiesView; she: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? ties.list : ties.list.slice(0, 5);
  return (
    <>
      {ties.idol && (
        <Admired one={ties.idol} sign="idol">
          {she} imita <b>{ties.idol.name}</b>
          {ties.learned > 0 &&
            `, e já aprendeu ${ties.learned} ${ties.learned === 1 ? 'coisa' : 'coisas'} assim`}
        </Admired>
      )}
      {ties.fans.length > 0 && (
        <Admired one={ties.fans[0]!} sign="fan">
          {fansText(ties.fans)}
        </Admired>
      )}
      {shown.map((one) => (
        <TieRow key={one.serial} one={one} she={she} />
      ))}
      {ties.list.length === 0 && (
        <p className="note">Ainda não conhece ninguém bem o bastante para gostar ou não.</p>
      )}
      {ties.list.length > 5 && (
        <button type="button" className="chip" onClick={() => setAll(!all)}>
          {all ? 'menos' : `mais ${ties.list.length - 5}`}
        </button>
      )}
    </>
  );
}

function Admired({ one, sign, children }: { one: Kin; sign: TieSign; children: React.ReactNode }) {
  const actions = useUiStore((state) => state.actions);
  return (
    <button type="button" className="admired" onClick={() => actions.select(one.entity)}>
      <TieIcon sign={sign} size={22} />
      <span>{children}</span>
    </button>
  );
}

const fansText = (fans: Kin[]): string =>
  fans.length === 1
    ? `${fans[0]!.name} imita tudo o que ela faz`
    : `${fans
        .slice(0, 2)
        .map((one) => one.name)
        .join(fans.length === 2 ? ' e ' : ', ')}${
        fans.length > 2 ? ` e mais ${fans.length - 2}` : ''
      } imitam ela`;

function TieRow({ one, she }: { one: TieView; she: string }) {
  const actions = useUiStore((state) => state.actions);
  const sign = signOf(one);
  const said = [one.kin, sign && TIE_WORD[sign]].filter(Boolean).join(' · ') || vague(one);
  return (
    <button
      type="button"
      className="tie"
      onClick={() => actions.select(one.entity)}
      title={`Ir até ${one.name}`}
    >
      <StillPortrait look={one.look} />
      <span className="tie__who">
        <b>
          {one.name} {sign && <TieIcon sign={sign} size={16} />}
        </b>
        <small>
          {said}
          {sign && one.for > 45 && `, há ${since(one.for)}`}
        </small>
        <Feeling level={one.mine} label={`o que ${she} sente por ${one.name}`} arrow="→" />
        <Feeling level={one.theirs} label={`o que ${one.name} sente por ${she}`} arrow="←" />
        {one.duels > 0 && (
          <small>
            encararam-se {one.duels === 1 ? 'uma vez' : `${one.duels} vezes`}, {she} venceu{' '}
            {one.wins === 0 ? 'nenhuma' : one.wins}
          </small>
        )}
        {one.how && <em>“{one.how}”</em>}
      </span>
    </button>
  );
}

/** Ainda não tem nome, mas já se sente. */
const vague = ({ mine, theirs }: TieView): string =>
  Math.min(mine, theirs) > 0.35
    ? 'quase amigas'
    : mine > 0.35
      ? 'gosta dela'
      : mine < -0.16
        ? 'não vai com a cara dela'
        : 'conhecida';

/** Do meio para a direita, gosta; para a esquerda, não gosta. */
function Feeling({ level, label, arrow }: { level: number; label: string; arrow: string }) {
  const half = Math.min(1, Math.abs(level)) * 50;
  return (
    <span className="feeling" title={`${label}: ${Math.round(level * 100)}`}>
      <i>{arrow}</i>
      <span className="feeling__tube">
        <b
          className={level < 0 ? 'feeling__bad' : 'feeling__good'}
          style={{ width: `${half}%`, left: level < 0 ? `${50 - half}%` : '50%' }}
        />
      </span>
    </span>
  );
}

const since = (seconds: number): string =>
  seconds < 100
    ? 'um minuto'
    : seconds < 420
      ? `${Math.round(seconds / 60)} minutos`
      : days(seconds);
const days = (seconds: number): string => {
  const count = Math.round(seconds / 420);
  return count === 1 ? 'um dia' : `${count} dias`;
};

// --- A TEIA ------------------------------------------------------------------------------

const W = 900;
const H = 540;
const LINE: Readonly<Record<Web['links'][number]['kind'], { ink: string; wide: number }>> = {
  best: { ink: '#d9405a', wide: 4 },
  friend: { ink: '#f0a3ae', wide: 2.5 },
  rival: { ink: '#e07b22', wide: 3 },
  idol: { ink: '#8a7ad8', wide: 2.5 },
};

type Spot = { x: number; y: number };

/**
 * A TEIA: o jardim inteiro, e quem é de quem.
 *
 * Quem se gosta se puxa, e quem ninguém liga se empurra. Não há grupo desenhado: os grupos
 * aparecem. Tocar em alguém apaga o resto e deixa só a vida social dela.
 */
export function WebOfTies() {
  const web = useUiStore((state) => state.web);
  const actions = useUiStore((state) => state.actions);
  const [picked, setPicked] = useState<number | null>(null);
  const kept = useRef(new Map<number, Spot>());
  const key = web.nodes.map((node) => node.id).join() + web.links.length;
  const { spots, lonely } = useMemo(() => {
    kept.current = arrange(web, kept.current);
    return {
      spots: kept.current,
      lonely: web.nodes.filter((node) => !kept.current.has(node.id)).length,
    };
    // Só quando alguém chega, sai ou muda de lado: refazer a cada segundo faria tremer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const near = new Set<number>();
  if (picked !== null) {
    near.add(picked);
    for (const { a, b } of web.links) {
      if (a === picked) near.add(b);
      if (b === picked) near.add(a);
    }
  }
  const chosen = web.nodes.find((node) => node.id === picked);
  if (spots.size === 0) {
    return <p className="note">Ninguém é de ninguém ainda. Amizade leva tempo.</p>;
  }
  return (
    <>
      <div className="web__legend">
        {(['best', 'friend', 'rival', 'idol'] as const).map((sign) => (
          <span key={sign}>
            <TieIcon sign={sign} size={16} />
            {sign === 'idol' ? 'imita' : TIE_WORD[sign]}
          </span>
        ))}
      </div>
      <div className="web" onClick={() => setPicked(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          {web.links.map(({ a, b, kind }) => {
            const [from, to] = [spots.get(a), spots.get(b)];
            if (!from || !to) return null;
            const lit = picked === null || a === picked || b === picked;
            return (
              <line
                key={`${a}-${b}-${kind}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={LINE[kind].ink}
                strokeWidth={LINE[kind].wide}
                strokeDasharray={kind === 'rival' ? '9 6' : kind === 'idol' ? '2 6' : undefined}
                opacity={lit ? 1 : 0.08}
              />
            );
          })}
        </svg>
        {web.nodes.map((node) => {
          const spot = spots.get(node.id);
          if (!spot) return null;
          const lit = picked === null || near.has(node.id);
          return (
            <button
              key={node.id}
              type="button"
              className={lit ? 'web__one' : 'web__one web__one--dim'}
              style={{ left: `${(spot.x / W) * 100}%`, top: `${(spot.y / H) * 100}%` }}
              title={node.name}
              onClick={(event) => {
                event.stopPropagation();
                setPicked(node.id);
              }}
            >
              <StillPortrait look={node.look} stage={node.baby ? 0 : 1} />
              {picked !== null && lit && <span>{node.name}</span>}
            </button>
          );
        })}
      </div>
      <p className="note">
        {chosen ? (
          <button
            type="button"
            className="pixbtn pixbtn--word"
            onClick={() => {
              useUiStore.getState().setBookOpen(false);
              actions.select(chosen.id);
            }}
          >
            ir até {chosen.name}
          </button>
        ) : lonely > 0 ? (
          `${lonely === 1 ? 'Uma ainda não tem' : `${lonely} ainda não têm`} laço com ninguém.`
        ) : (
          'Todo mundo tem alguém.'
        )}
      </p>
    </>
  );
}

/**
 * Molas e empurrões, umas trezentas vezes. Só se empurra quem está perto — senão a
 * multidão toda acaba espremida na moldura — e o meio puxa todo mundo um pouco. Parte de
 * onde estava: a teia não pula quando alguém nasce.
 */
function arrange(web: Web, before: Map<number, Spot>): Map<number, Spot> {
  const tied = new Set(web.links.flatMap(({ a, b }) => [a, b]));
  const ids = web.nodes.map((node) => node.id).filter((id) => tied.has(id));
  const spots = ids.map((id, i): Spot => {
    const old = before.get(id);
    if (old) return { ...old };
    const r = Math.sqrt((i + 0.5) / ids.length);
    return {
      x: W / 2 + Math.cos(i * 2.39996) * r * W * 0.42,
      y: H / 2 + Math.sin(i * 2.39996) * r * H * 0.42,
    };
  });
  const at = new Map(ids.map((id, i) => [id, i]));
  const room = Math.sqrt((W * H) / Math.max(1, ids.length)) * 0.8;
  const reach = room * 1.7;
  const rounds = 300;
  for (let round = 0; round < rounds; round++) {
    const heat = 16 * (1 - round / rounds) + 0.3;
    const push = spots.map((spot): Spot => ({
      x: (W / 2 - spot.x) * 0.18,
      y: (H / 2 - spot.y) * 0.3,
    }));
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const dx = spots[i]!.x - spots[j]!.x || 0.1;
        const dy = spots[i]!.y - spots[j]!.y || 0.1;
        const away = Math.hypot(dx, dy);
        if (away > reach) continue;
        const force = ((room * room) / Math.max(12, away)) * (1 - away / reach) * 2.2;
        push[i]!.x += (dx / away) * force;
        push[i]!.y += (dy / away) * force;
        push[j]!.x -= (dx / away) * force;
        push[j]!.y -= (dy / away) * force;
      }
    }
    for (const { a, b, kind } of web.links) {
      const [i, j] = [at.get(a)!, at.get(b)!];
      const dx = spots[j]!.x - spots[i]!.x;
      const dy = spots[j]!.y - spots[i]!.y;
      const pull = kind === 'best' ? 0.5 : kind === 'rival' ? 0.03 : 0.2;
      push[i]!.x += dx * pull;
      push[i]!.y += dy * pull;
      push[j]!.x -= dx * pull;
      push[j]!.y -= dy * pull;
    }
    spots.forEach((spot, i) => {
      const { x, y } = push[i]!;
      const far = Math.hypot(x, y) || 1;
      spot.x = Math.min(W - 34, Math.max(34, spot.x + (x / far) * Math.min(far, heat)));
      spot.y = Math.min(H - 34, Math.max(34, spot.y + (y / far) * Math.min(far, heat)));
    });
  }
  return new Map(ids.map((id, i) => [id, spots[i]!]));
}
