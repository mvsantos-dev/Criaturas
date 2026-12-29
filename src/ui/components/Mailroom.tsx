import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { findInPng, hideInPng, isPng } from '@core';
import { HOME_MOST, findCode } from '@simulation';
import type { LetterView, PassportView, SampleReply, Standing, WelcomeReply } from '@simulation';
import { useUiStore } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';
import { CARD_H, CARD_W, drawPostcard } from '../portrait/postcard';
import { PixelIcon } from './PixelIcon';
import { whenOf } from './when';

/**
 * O CORREIO, na tecla K.
 *
 * Mandar: escolhe-se alguém, e ela vira um cartão. O link e a figura levam a mesma coisa.
 * Receber: cola-se o link, ou abre-se a figura; antes de entrar no jardim, ela se
 * apresenta. Nada passa por servidor nenhum — o que está no link é ela.
 */
type Desk = 'send' | 'take' | 'away';

/** Dentro de outra página o endereço não é o do jogo, e um link levaria a lugar nenhum. */
const framed = window.self !== window.top;
const linkOf = (code: string): string =>
  framed ? code : `${window.location.origin}${window.location.pathname}#visita=${code}`;
const THE_LINK = framed ? 'o código' : 'o link';

export function MailButton() {
  const open = useUiStore((state) => state.mail !== null);
  const actions = useUiStore((state) => state.actions);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'k' || event.key === 'K') actions.openMail(!open);
      if (event.key === 'Escape' && open) actions.openMail(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions, open]);
  return (
    <button
      type="button"
      className="maildoor pixbtn"
      onClick={() => actions.openMail(true)}
      title="O correio: mandar e receber criaturas (K)"
      aria-label="Abrir o correio"
    >
      <PixelIcon name="mail" size={27} />
    </button>
  );
}

export function Mailroom() {
  const mail = useUiStore((state) => state.mail);
  const actions = useUiStore((state) => state.actions);
  const [desk, setDesk] = useState<Desk>('send');
  const arriving = mail?.arriving ?? null;
  const focus = mail?.focus ?? null;
  // Um link que chegou abre direto na mesa de receber.
  useEffect(() => {
    if (arriving !== null) setDesk('take');
    else if (focus !== null) setDesk('send');
  }, [arriving, focus]);
  if (!mail) return null;
  const tabs: ReadonlyArray<[Desk, string]> = [
    ['send', 'mandar'],
    ['take', 'receber'],
    ['away', `viajando${mail.sent.length > 0 ? ` (${mail.sent.length})` : ''}`],
  ];
  return (
    <div className="book" onClick={() => actions.openMail(false)}>
      <div className="book__pages mail" onClick={(event) => event.stopPropagation()}>
        <header className="book__top">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={desk === key ? 'book__tab book__tab--on mail__tab' : 'book__tab mail__tab'}
              onClick={() => setDesk(key)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="pixbtn book__close"
            onClick={() => actions.openMail(false)}
            aria-label="Fechar o correio"
          >
            <PixelIcon name="close" />
          </button>
        </header>
        <div className="book__body">
          {desk === 'send' && <Send key={focus} focus={focus} garden={mail.garden} />}
          {desk === 'take' && <Take arriving={arriving} />}
          {desk === 'away' && <Away sent={mail.sent} />}
        </div>
      </div>
    </div>
  );
}

function Send({ focus, garden }: { focus: number | null; garden: string }) {
  const actions = useUiStore((state) => state.actions);
  const people = useUiStore((state) => state.people);
  const [who, setWho] = useState(focus);
  /** Depois que ela foi, o cartão continua na mesa: é o único lugar em que ela está. */
  const [left, setLeft] = useState<{ code: string; view: PassportView } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const issued = useMemo(
    () => (who === null ? null : actions.issuePassport(who)),
    // O carimbo leva o nome do jardim.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actions, who, garden],
  );
  const card = left ?? issued;

  if (!card) {
    const living = people.filter((one) => one.alive && one.hatched);
    return (
      <>
        <p className="mail__lead">
          Escolha alguém. Ela vira um link ou um cartão, com o corpo, o jeito, as palavras e o
          sotaque, e pode visitar o jardim de outra pessoa.
        </p>
        <GardenName garden={garden} />
        <div className="lab__slots lab__slots--wide">
          {living.map((one) => (
            <button
              key={one.serial}
              type="button"
              className="lab__slot"
              onClick={() => setWho(one.entity)}
            >
              <StillPortrait look={one.look} />
              <span>{one.name}</span>
            </button>
          ))}
        </div>
      </>
    );
  }

  const go = (): void => {
    if (who === null) return;
    const { reply, code } = actions.sendAway(who);
    setLeaving(false);
    if (reply === 'left') setLeft({ code, view: card.view });
    else {
      setSaid(
        reply === 'only'
          ? 'Ela é a única que mora aqui. Sem ela não há jardim.'
          : 'Ela não está mais aqui.',
      );
    }
  };

  return (
    <div className="mail__desk">
      <Postcard view={card.view} code={card.code}>
        {left ? (
          <p>
            <b>{card.view.name} foi.</b> Ela está neste link: mande para quem vai recebê-la. Se
            ninguém abrir, dá para chamá-la de volta em “viajando”.
          </p>
        ) : (
          <p>Vai uma cópia. {card.view.name} continua aqui.</p>
        )}
      </Postcard>
      <div className="mail__foot">
        <button
          type="button"
          className="chip"
          onClick={() => {
            setWho(null);
            setLeft(null);
            setSaid(null);
          }}
        >
          ‹ escolher outra
        </button>
        {!left && !leaving && (
          <button type="button" className="mail__go" onClick={() => setLeaving(true)}>
            deixar ela ir de verdade
          </button>
        )}
      </div>
      {leaving && (
        <div className="mail__sure" role="alertdialog" aria-label="Deixar ela ir?">
          <p>
            Ela sai deste jardim e passa a existir só no link. Quem gosta dela vai sentir falta. O
            lugar dela fica guardado: se voltar, a casa a reconhece.
          </p>
          <div>
            <button type="button" className="pixbtn pixbtn--word" onClick={go}>
              deixar {card.view.name} ir
            </button>
            <button type="button" className="pixbtn pixbtn--word" onClick={() => setLeaving(false)}>
              ela fica
            </button>
          </div>
        </div>
      )}
      {said && <p className="lab__said">{said}</p>}
    </div>
  );
}

function GardenName({ garden }: { garden: string }) {
  const actions = useUiStore((state) => state.actions);
  const [draft, setDraft] = useState(garden);
  useEffect(() => setDraft(garden), [garden]);
  return (
    <label className="mail__garden">
      Carimbo do seu jardim
      <input
        value={draft}
        maxLength={HOME_MOST}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => actions.nameGarden(draft)}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </label>
  );
}

/** O cartão e os jeitos de levá-lo embora. */
function Postcard({
  view,
  code,
  children,
}: {
  view: PassportView;
  code: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState<'copied' | 'saved' | 'failed' | null>(null);
  const link = linkOf(code);
  useEffect(() => {
    if (ref.current) drawPostcard(ref.current, view);
  }, [view]);
  useEffect(() => setDone(null), [code]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(link);
      setDone('copied');
    } catch {
      setDone('failed');
    }
  };
  const save = (): void => {
    // `toBlob` espera o navegador ficar à toa, e com o jardim rodando ele nunca fica.
    const encoded = ref.current?.toDataURL('image/png').split(',')[1];
    if (!encoded) return setDone('failed');
    const png = Uint8Array.from(atob(encoded), (letter) => letter.charCodeAt(0));
    const card = hideInPng(png, code) as Uint8Array<ArrayBuffer>;
    const url = URL.createObjectURL(new Blob([card], { type: 'image/png' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    // Sem acento: há navegador que, na dúvida, salva como “download”.
    const plain = view.name.normalize('NFD').replace(/[^\w -]/g, '');
    anchor.download = `${plain || 'criatura'}.criatura.png`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setDone('saved');
  };
  const share = (): void =>
    void navigator
      .share({ title: view.name, text: `${view.name} quer conhecer o seu jardim.`, url: link })
      .catch(() => {});

  return (
    <>
      <canvas
        ref={ref}
        className="postcard"
        width={CARD_W}
        height={CARD_H}
        role="img"
        aria-label={`Cartão de ${view.name}`}
      />
      <div className="mail__ways">
        <button type="button" className="pixbtn pixbtn--word lab__go" onClick={() => void copy()}>
          {done === 'copied' ? 'copiado' : `copiar ${THE_LINK}`}
        </button>
        <button type="button" className="pixbtn pixbtn--word" onClick={save}>
          {done === 'saved' ? 'cartão baixado' : 'baixar o cartão'}
        </button>
        {'share' in navigator && (
          <button type="button" className="pixbtn pixbtn--word" onClick={share}>
            compartilhar
          </button>
        )}
      </div>
      {done === 'failed' && (
        <input className="mail__link" readOnly value={link} onFocus={(e) => e.target.select()} />
      )}
      {done === 'saved' && (
        <p className="note">
          Mande como arquivo ou documento: alguns aplicativos encolhem a foto, e ela se perde.
        </p>
      )}
      {children}
    </>
  );
}

const STANDING: Readonly<Record<Standing, string>> = {
  new: 'quer conhecer o seu jardim.',
  back: 'está voltando para casa.',
  here: 'já está aqui no jardim.',
  dead: 'já viveu aqui, e morreu aqui. Ela não volta; um fio de pelo, sim.',
};
const TURNED: Readonly<Record<Exclude<WelcomeReply, 'welcome'>, string>> = {
  crowded: 'O jardim está cheio. Não cabe mais ninguém.',
  nowhere: 'Não achei um lugar seco para ela. Leve a câmera para outro canto.',
  here: 'Ela já está aqui.',
  dead: 'Ela já viveu e morreu neste jardim.',
  broken: 'Este código está estragado.',
};
const HAIR: Readonly<Record<SampleReply, string>> = {
  taken: 'O fio de pelo dela está na geladeira do laboratório.',
  have: 'O fio dela já está na geladeira.',
  full: 'A geladeira do laboratório está cheia.',
  gone: 'Este código está estragado.',
};
/** Um cartão de verdade tem uns 60 KB. */
const FILE_MOST = 6_000_000;

function Take({ arriving }: { arriving: string | null }) {
  const actions = useUiStore((state) => state.actions);
  const [code, setCode] = useState<string | null>(arriving);
  const [text, setText] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (arriving !== null) setCode(arriving);
  }, [arriving]);
  const view = useMemo(() => (code === null ? null : actions.readPassport(code)), [actions, code]);

  const read = (pasted: string): void => {
    setText(pasted);
    setSaid(null);
    const found = findCode(pasted);
    if (found) setCode(found);
    else if (pasted.trim().length > 20) setSaid('Não achei nenhuma criatura nisso.');
  };
  const openFile = async (one: File | undefined): Promise<void> => {
    if (!one) return;
    setSaid(null);
    if (one.size > FILE_MOST) return setSaid('Esse arquivo é grande demais para ser um cartão.');
    const bytes = new Uint8Array(await one.arrayBuffer());
    const found = isPng(bytes) ? findInPng(bytes) : findCode(new TextDecoder().decode(bytes));
    if (found) setCode(found);
    else {
      setSaid(
        'Não há ninguém nesta imagem. Se veio por aplicativo de mensagem, peça que mandem como documento.',
      );
    }
  };
  const drop = (event: DragEvent): void => {
    event.preventDefault();
    setOver(false);
    const [one] = event.dataTransfer.files;
    if (one) void openFile(one);
    else read(event.dataTransfer.getData('text'));
  };

  if (view && code) {
    const open = view.standing === 'new' || view.standing === 'back';
    return (
      <div className="mail__desk">
        <Card view={view} />
        <p className="mail__knock">
          <b>{view.name}</b> {STANDING[view.standing]}
        </p>
        <div className="mail__ways">
          {open && (
            <button
              type="button"
              className="pixbtn pixbtn--word lab__go"
              onClick={() => {
                const reply = actions.welcome(code);
                if (reply !== 'welcome') setSaid(TURNED[reply]);
              }}
            >
              {view.standing === 'back' ? 'receber de volta' : 'deixar entrar'}
            </button>
          )}
          <button
            type="button"
            className="pixbtn pixbtn--word"
            onClick={() => setSaid(HAIR[actions.keepHair(code)])}
          >
            guardar só um fio de pelo
          </button>
          <button
            type="button"
            className="pixbtn pixbtn--word"
            onClick={() => {
              setCode(null);
              setText('');
              setSaid(null);
            }}
          >
            agora não
          </button>
        </div>
        {said && <p className="lab__said">{said}</p>}
      </div>
    );
  }

  return (
    <div
      className={over ? 'mail__box mail__box--over' : 'mail__box'}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <PixelIcon name="mail" size={45} />
      <p>Cole o link que mandaram para você, ou abra o cartão.</p>
      <input
        className="mail__link"
        value={text}
        placeholder="link ou código"
        aria-label="Link ou código de uma criatura"
        onChange={(event) => read(event.target.value)}
      />
      <button type="button" className="pixbtn pixbtn--word" onClick={() => file.current?.click()}>
        abrir um cartão
      </button>
      <input
        ref={file}
        type="file"
        accept="image/png,text/plain"
        hidden
        onChange={(event) => {
          void openFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {code !== null && !view && <p className="lab__said">{TURNED.broken}</p>}
      {said && <p className="lab__said">{said}</p>}
    </div>
  );
}

function Card({ view }: { view: PassportView }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawPostcard(ref.current, view);
  }, [view]);
  return (
    <canvas
      ref={ref}
      className="postcard"
      width={CARD_W}
      height={CARD_H}
      role="img"
      aria-label={`Cartão de ${view.name}, de ${view.from}`}
    />
  );
}

function Away({ sent }: { sent: readonly LetterView[] }) {
  const actions = useUiStore((state) => state.actions);
  const [copied, setCopied] = useState<number | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  if (sent.length === 0) {
    return (
      <p className="note">
        Ninguém está viajando. Quem você deixar ir de verdade aparece aqui, com o link dela.
      </p>
    );
  }
  return (
    <>
      <p className="mail__lead">
        Estas foram de verdade. O lugar delas está guardado, e o link também.
      </p>
      <ul className="mail__away">
        {sent.map((one) => (
          <li key={one.uid}>
            {one.look && <StillPortrait look={one.look} />}
            <span>
              <b>{one.name}</b>
              <small>partiu aos {whenOf(one.tick)}</small>
            </span>
            <button
              type="button"
              className="pixbtn pixbtn--word"
              onClick={() =>
                void navigator.clipboard
                  .writeText(linkOf(one.code))
                  .then(() => setCopied(one.uid))
                  .catch(() => setSaid(linkOf(one.code)))
              }
            >
              {copied === one.uid ? 'copiado' : `copiar ${THE_LINK}`}
            </button>
            <button
              type="button"
              className="pixbtn pixbtn--word"
              onClick={() => {
                const reply = actions.welcome(one.code);
                if (reply !== 'welcome') setSaid(TURNED[reply]);
              }}
            >
              chamar de volta
            </button>
          </li>
        ))}
      </ul>
      {said && <p className="lab__said mail__long">{said}</p>}
    </>
  );
}
