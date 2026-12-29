import { useEffect, useRef, useState, type DragEvent } from 'react';
import { MOD_BYTES_MOST, MOD_RULES, WORD_TEXT, readMod, writeMod } from '@core';
import type { ModPack, ModPicture, ModReading, ModThing } from '@core';
import type { AddReply, ModView, PlaceReply } from '@simulation';
import doceria from '../../assets/mods/doceria.json?raw';
import { useUiStore } from '../store/simulationStore';
import { PixelIcon } from './PixelIcon';

/**
 * OS MODS, na tecla J.
 *
 * Um mod é um arquivo de texto com coisas, nomes, palavras e regras. Aqui se abre um, se
 * vê o que ele traz ANTES de ele entrar, e se liga, desliga ou tira. Quem está escrevendo
 * um lê aqui mesmo o que o jogo não entendeu, linha por linha.
 */
export function ModsButton() {
  const open = useUiStore((state) => state.mods !== null);
  const actions = useUiStore((state) => state.actions);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'j' || event.key === 'J') actions.openMods(!open);
      if (event.key === 'Escape' && open) actions.openMods(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions, open]);
  return (
    <button
      type="button"
      className="moddoor pixbtn"
      onClick={() => actions.openMods(true)}
      title="Mods: comidas, presentes e regras de fora (J)"
      aria-label="Abrir os mods"
    >
      <PixelIcon name="puzzle" size={27} />
    </button>
  );
}

const ADDED: Readonly<Record<AddReply, string>> = {
  added: 'Entrou no jardim.',
  updated: 'Atualizado. O que elas já gostavam, continuam gostando.',
  full: 'Não cabe mais nenhum mod. Tire um primeiro.',
};
const PLACED: Readonly<Record<PlaceReply, string>> = {
  placed: 'Pronto, está no meio da tela.',
  full: 'Já há bastante disso no jardim.',
  nowhere: 'Não achei um lugar seco aí. Leve a câmera para outro canto.',
};

function save(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  const plain = name.normalize('NFD').replace(/[^\w -]/g, '');
  anchor.download = `${plain || 'mod'}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function Mods() {
  const mods = useUiStore((state) => state.mods);
  const actions = useUiStore((state) => state.actions);
  const [reading, setReading] = useState<ModReading | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const open = mods !== null;
  useEffect(() => {
    if (open) return;
    setReading(null);
    setSaid(null);
  }, [open]);
  if (!mods) return null;

  const read = (text: string): void => {
    setSaid(null);
    setReading(readMod(text));
  };
  const openFile = async (one: File | undefined): Promise<void> => {
    if (!one) return;
    if (one.size > MOD_BYTES_MOST) {
      return setReading({ pack: null, problems: ['O arquivo é grande demais para ser um mod.'] });
    }
    read(await one.text());
  };
  const drop = (event: DragEvent): void => {
    event.preventDefault();
    setOver(false);
    const [one] = event.dataTransfer.files;
    if (one) void openFile(one);
  };

  return (
    <div className="book" onClick={() => actions.openMods(false)}>
      <div
        className={over ? 'book__pages mods mods--over' : 'book__pages mods'}
        onClick={(event) => event.stopPropagation()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <header className="book__top lab__top">
          <h3>mods</h3>
          <button
            type="button"
            className="pixbtn book__close"
            onClick={() => actions.openMods(false)}
            aria-label="Fechar os mods"
          >
            <PixelIcon name="close" />
          </button>
        </header>
        <div className="book__body">
          {reading ? (
            <Opened
              reading={reading}
              known={mods.some((one) => one.pack.id === reading.pack?.id)}
              onClose={() => setReading(null)}
              onAdd={(pack) => {
                setSaid(ADDED[actions.addMod(pack)]);
                setReading(null);
              }}
            />
          ) : (
            <>
              <p className="mail__lead">
                Um mod é um arquivo com comidas, presentes, nomes, palavras e regras para este
                jardim. São só dados: nada dele roda no seu computador.
              </p>
              <div className="mail__ways mods__ways">
                <button
                  type="button"
                  className="pixbtn pixbtn--word lab__go"
                  onClick={() => file.current?.click()}
                >
                  abrir um mod
                </button>
                <button type="button" className="pixbtn pixbtn--word" onClick={() => read(doceria)}>
                  ver o de exemplo
                </button>
                <button
                  type="button"
                  className="pixbtn pixbtn--word"
                  onClick={() => save('doceria', doceria)}
                >
                  baixar o exemplo para mexer
                </button>
              </div>
              <input
                ref={file}
                type="file"
                accept=".json,application/json,text/plain"
                hidden
                onChange={(event) => {
                  void openFile(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              {said && <p className="lab__said">{said}</p>}
              {mods.map((one) => (
                <Installed key={one.pack.id} mod={one} onSay={setSaid} />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** O que está no arquivo, antes de entrar. */
function Opened({
  reading,
  known,
  onClose,
  onAdd,
}: {
  reading: ModReading;
  known: boolean;
  onClose: () => void;
  onAdd: (pack: ModPack) => void;
}) {
  const { pack, problems } = reading;
  return (
    <>
      {pack && (
        <section className="mod">
          <Title pack={pack} />
          <ul className="mod__things">
            {pack.things.map((thing) => (
              <li key={thing.name}>
                <Thing thing={thing} />
              </li>
            ))}
          </ul>
          <Rest pack={pack} />
        </section>
      )}
      {problems.length > 0 && (
        <section className="mods__problems">
          <h4>{pack ? 'O resto eu não entendi' : 'Não deu para abrir'}</h4>
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="mail__ways">
        {pack && (
          <button type="button" className="pixbtn pixbtn--word lab__go" onClick={() => onAdd(pack)}>
            {known ? 'atualizar no jardim' : 'pôr no jardim'}
          </button>
        )}
        <button type="button" className="pixbtn pixbtn--word" onClick={onClose}>
          voltar
        </button>
      </div>
    </>
  );
}

function Installed({ mod, onSay }: { mod: ModView; onSay: (text: string) => void }) {
  const actions = useUiStore((state) => state.actions);
  const [sure, setSure] = useState(false);
  const { pack, on, things } = mod;
  return (
    <section className={on ? 'mod' : 'mod mod--off'}>
      <div className="mod__top">
        <Title pack={pack} />
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`${pack.name}: ${on ? 'ligado' : 'desligado'}`}
          className={
            on ? 'pixbtn pixbtn--word mod__switch lab__go' : 'pixbtn pixbtn--word mod__switch'
          }
          onClick={() => actions.setMod(pack.id, !on)}
        >
          {on ? 'ligado' : 'desligado'}
        </button>
      </div>
      <ul className="mod__things">
        {things.map(({ thing, variant, fans }) => (
          <li key={variant}>
            <button
              type="button"
              disabled={!on}
              title={`Pôr ${thing.one} no jardim`}
              onClick={() => onSay(PLACED[actions.placeModThing(variant)])}
            >
              <Thing thing={thing} />
              {fans > 0 && <em>{fans === 1 ? '1 gosta' : `${fans} gostam`}</em>}
            </button>
          </li>
        ))}
      </ul>
      <Rest pack={pack} />
      <Guests pack={pack} />
      <footer>
        <button type="button" className="chip" onClick={() => save(pack.name, writeMod(pack))}>
          guardar o arquivo
        </button>
        {sure ? (
          <span>
            O que é dele some do jardim.{' '}
            <button type="button" className="mail__go" onClick={() => actions.removeMod(pack.id)}>
              tirar mesmo
            </button>
          </span>
        ) : (
          <button type="button" className="mail__go" onClick={() => setSure(true)}>
            tirar
          </button>
        )}
      </footer>
    </section>
  );
}

const Title = ({ pack }: { pack: ModPack }) => (
  <div className="mod__title">
    <h4>{pack.name}</h4>
    {pack.author && <small>de {pack.author}</small>}
    {pack.about && <p>{pack.about}</p>}
  </div>
);

function Thing({ thing }: { thing: ModThing }) {
  return (
    <>
      <ThingPicture picture={thing.picture} />
      <span>
        <b>{thing.name}</b>
        <small>{thing.about || (thing.kind === 'food' ? 'comida' : 'presente')}</small>
      </span>
    </>
  );
}

function ThingPicture({ picture }: { picture: ModPicture }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height, pixels } = picture;
  useEffect(() => {
    const pen = ref.current?.getContext('2d');
    if (!pen) return;
    pen.clearRect(0, 0, 16, 16);
    pixels.forEach((color, i) => {
      if (color < 0) return;
      pen.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      const left = Math.floor((16 - width) / 2) + (i % width);
      pen.fillRect(left, Math.floor((16 - height) / 2) + Math.floor(i / width), 1, 1);
    });
  }, [width, height, pixels]);
  return <canvas ref={ref} width={16} height={16} aria-hidden />;
}

const RULE_SAYS: Readonly<Record<string, readonly [string, string]>> = {
  fome: ['a fome vem mais devagar', 'a fome vem mais depressa'],
  sede: ['a sede vem mais devagar', 'a sede vem mais depressa'],
  idade: ['elas envelhecem mais devagar', 'elas envelhecem mais depressa'],
  ovo: ['os ovos demoram mais', 'os ovos abrem mais cedo'],
  mutacao: ['os filhotes mutam menos', 'os filhotes mutam mais'],
};

/** O que não é coisa: nomes, palavras e regras, em frases. */
function Rest({ pack }: { pack: ModPack }) {
  const lines: string[] = [];
  if (pack.names.length > 0) {
    const shown = pack.names.slice(0, 6).join(', ');
    const more = pack.names.length > 6 ? ` e mais ${pack.names.length - 6}` : '';
    lines.push(`Nomes para quem nascer: ${shown}${more}.`);
  }
  if (pack.words.length > 0) {
    const shown = pack.words.slice(0, 4).map(([word, text]) => `${WORD_TEXT[word]} vira “${text}”`);
    const more = pack.words.length > 4 ? `, e mais ${pack.words.length - 4}` : '';
    lines.push(`Palavras: ${shown.join(', ')}${more}. Quem já sabia vai reaprender.`);
  }
  for (const [key, rule] of Object.entries(MOD_RULES)) {
    const rate = pack.rules[rule];
    if (rate === 1) continue;
    const text = RULE_SAYS[key]?.[rate < 1 ? 0 : 1] ?? key;
    lines.push(
      `${text.charAt(0).toUpperCase()}${text.slice(1)} (×${String(rate).replace('.', ',')}).`,
    );
  }
  if (pack.guests.length > 0) {
    lines.push(
      pack.guests.length === 1 ? 'Traz uma criatura.' : `Traz ${pack.guests.length} criaturas.`,
    );
  }
  if (lines.length === 0) return null;
  return (
    <ul className="mod__rest">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** Quem veio junto bate à porta do correio, como qualquer visita. */
function Guests({ pack }: { pack: ModPack }) {
  const actions = useUiStore((state) => state.actions);
  if (pack.guests.length === 0) return null;
  return (
    <div className="mail__ways mods__ways">
      {pack.guests.map((code) => {
        const guest = actions.readPassport(code);
        if (!guest) return null;
        return (
          <button
            key={code}
            type="button"
            className="pixbtn pixbtn--word"
            onClick={() => {
              actions.openMods(false);
              actions.knock(code);
            }}
          >
            conhecer {guest.name}
          </button>
        );
      })}
    </div>
  );
}
