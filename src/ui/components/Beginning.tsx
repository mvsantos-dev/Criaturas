import { useState, type FormEvent, type ReactNode } from 'react';
import { TOOL } from '@core';
import { useUiStore, type BeginningCard } from '../store/simulationStore';
import { PixelIcon } from './PixelIcon';

/**
 * OS PRIMEIROS PASSOS.
 *
 * Um cartão só, embaixo, com UMA coisa para fazer. Some quando você faz — no jardim, e
 * não aqui. O primeiro é o nome: antes de saber o que se faz com ela, você já sabe
 * quem ela é.
 */
export function Beginning({ beside = false }: { beside?: boolean }) {
  const card = useUiStore((state) => state.beginning);
  const busy = useUiStore((state) => state.bookOpen || state.speech.open);
  // Na frente da máquina, no computador, ele vai para o lado dela: embaixo está a aluna.
  const seated = useUiStore((state) => state.computer !== null) && window.innerWidth > 640;
  if (!card || busy || beside !== seated) return null;
  return card.step === 'name' ? (
    <Christening key={card.who} card={card} />
  ) : (
    <Next key={card.step} card={card} />
  );
}

function Christening({ card }: { card: BeginningCard }) {
  const actions = useUiStore((state) => state.actions);
  const [draft, setDraft] = useState(card.name);
  const [refused, setRefused] = useState(false);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setRefused(!actions.christen(card.who, draft));
  };
  return (
    <form className="first first--name" onSubmit={submit}>
      <b>{card.egg ? 'Tem alguém dentro desse ovo.' : 'Ela acabou de chegar.'}</b>
      <label htmlFor="christening">Como ela vai se chamar?</label>
      <input
        id="christening"
        value={draft}
        maxLength={16}
        autoComplete="off"
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          setRefused(false);
        }}
      />
      {refused && <span className="first__refused">escreva um nome que ninguém tenha</span>}
      <button type="submit" className="pixbtn pixbtn--word">
        {card.egg ? 'dar o nome e chamar para fora' : 'dar o nome'}
      </button>
    </form>
  );
}

function Next({ card }: { card: BeginningCard }) {
  const actions = useUiStore((state) => state.actions);
  const setTool = useUiStore((state) => state.setTool);
  const tool = useUiStore((state) => state.tool);
  const seated = useUiStore((state) => state.computer !== null);
  const { name } = card;

  const steps: Record<
    Exclude<BeginningCard['step'], 'name'>,
    { text: ReactNode; act: ReactNode }
  > = {
    feed: {
      text:
        tool === TOOL.food ? (
          <>
            Agora encoste a comida em <b>{name}</b>.
          </>
        ) : (
          <>
            Dê alguma coisa para <b>{name}</b> comer. É o começo de toda amizade.
          </>
        ),
      act: tool !== TOOL.food && <Act onClick={() => setTool(TOOL.food)}>pegar comida</Act>,
    },
    teach: {
      text: seated ? (
        <>
          Aperte <b>repetir</b>. {name} vem pelo barulho, tenta dizer, e sai torto. Insista até sair
          certo.
        </>
      ) : (
        <>
          Ensine a primeira palavra a <b>{name}</b>. Tem um computador velho no jardim para isso.
        </>
      ),
      act: !seated && <Act onClick={() => actions.openComputer()}>ir ao computador</Act>,
    },
    talk: {
      text: (
        <>{name} já entende uma palavra. Escreva o nome dela e a palavra, e veja se ela topa.</>
      ),
      act: (
        <Act
          onClick={() => {
            actions.leaveComputer();
            actions.select(card.who);
            actions.openSpeech(true);
          }}
        >
          falar com ela
        </Act>
      ),
    },
    praise: {
      text: (
        <>
          Quando ela fizer uma coisa de que você gosta, faça carinho <b>logo depois</b>. Ela repete.
          Tapa ensina o contrário.
        </>
      ),
      act: tool !== TOOL.heart && <Act onClick={() => setTool(TOOL.heart)}>pegar o carinho</Act>,
    },
  };
  const step = steps[card.step as Exclude<BeginningCard['step'], 'name'>];
  return (
    <aside className="first" role="status">
      <div className="first__dots" aria-label={`Passo ${card.at + 1} de ${card.of}`}>
        {Array.from({ length: card.of }, (_, i) => (
          <i key={i} className={i < card.at ? 'done' : i === card.at ? 'here' : ''} />
        ))}
      </div>
      <p>{step.text}</p>
      <div className="first__acts">
        {step.act}
        <button type="button" className="first__skip" onClick={() => actions.skipBeginning()}>
          já sei jogar
        </button>
      </div>
    </aside>
  );
}

const Act = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" className="pixbtn pixbtn--word" onClick={onClick}>
    <PixelIcon name="next" size={14} /> {children}
  </button>
);
