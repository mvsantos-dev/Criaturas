import { useEffect, useState, type CSSProperties } from 'react';
import {
  DEED,
  TOOL,
  TOOL_COUNT,
  TOOL_HINTS,
  TOOL_NAMES,
  deedForKey,
  deedInfo,
  isDeed,
  isMachine,
  isPower,
  isRemedy,
  machineInfo,
  remedyInfo,
} from '@core';
import { useUiStore } from '../store/simulationStore';
import iconsUrl from '../../assets/ui/icons.png';
import { letterIcon } from './letterIcon';
import { PouchSlot } from './Pouch';
import { PixelIcon } from './PixelIcon';

/**
 * O CINTO.
 *
 * O CURSOR DA FERRAMENTA NÃO MORA AQUI. Ele é desenhado DENTRO do jardim, pelo
 * renderer, junto com a mão — porque é lá que a maçã encosta na criatura.
 *
 * Eram oito botões iguais em duas colunas, sem nome nenhum: para saber qual era o
 * banho era preciso parar em cima e ler embaixo. Com mais quatro coisas para pendurar,
 * virava um tabuleiro. Agora é uma tábua com quatro prateleiras, e cada prateleira é
 * uma INTENÇÃO — cuidar, dar, mexer, assustar. Você sabe o que quer fazer antes de saber
 * com o quê; o cinto passou a ser arrumado do mesmo jeito.
 *
 * O nome fica escrito, a tecla também, e as coisas que acabam (três bolas, seis
 * presentes) dizem quantas já estão lá fora. Parar em cima abre um cartão ao lado, com
 * o que se faz com a mão; o que está nela agora fica dito embaixo.
 *
 * A prateleira de assustar é de outro material. Não é castigo de quem escolhe: é para
 * ninguém dar um tapa achando que era um afago.
 */
const SHELVES: ReadonlyArray<{ name: string; tools: readonly number[]; dark?: boolean }> = [
  { name: 'mexer', tools: [TOOL.hand, DEED.stone] },
  { name: 'cuidar', tools: [TOOL.food, TOOL.bath, TOOL.heart, TOOL.book] },
  { name: 'dar', tools: [TOOL.ball, TOOL.gift, TOOL.egg] },
  { name: 'assustar', tools: [DEED.slap, DEED.roar, DEED.beast], dark: true },
];

const nameOf = (tool: number): string =>
  isRemedy(tool)
    ? remedyInfo(tool).name
    : isMachine(tool)
      ? machineInfo(tool).name
      : isDeed(tool)
        ? deedInfo(tool).name
        : TOOL_NAMES[tool]!;
const hintOf = (tool: number): string =>
  isRemedy(tool)
    ? `toque uma criatura para dar: é para ${remedyInfo(tool).heals}`
    : isMachine(tool)
      ? machineInfo(tool).hint
      : isDeed(tool)
        ? deedInfo(tool).hint
        : TOOL_HINTS[tool]!;
const keyOf = (tool: number): string =>
  isDeed(tool) ? deedInfo(tool).key.toUpperCase() : String(tool + 1);

/** Pedra o jardim já tem de nascença: só se conta quando está acabando o lugar. */
const quietUntil = (tool: number): number => (tool === DEED.stone ? 85 : 0);

/** O atlas de ícones tem oito por linha, e as ferramentas são a primeira linha. */
const iconStyle = (tool: number): CSSProperties =>
  isDeed(tool)
    ? { backgroundImage: `url(${letterIcon(tool)})`, backgroundSize: '100% 100%' }
    : {
        backgroundImage: `url(${iconsUrl})`,
        backgroundSize: '800% 200%',
        backgroundPosition: `${(tool / 7) * 100}% 0`,
      };

/** A caixa não é uma ferramenta: é onde moram sete. Por isso ela abre em vez de ir para a mão. */
function CrateSlot() {
  const open = useUiStore((state) => state.crateOpen);
  const setOpen = useUiStore((state) => state.setCrateOpen);
  const arrived = useUiStore((state) => state.crate.open.length);
  const holding = useUiStore((state) => isMachine(state.tool));
  return (
    <button
      type="button"
      className={open || holding ? 'belt__slot belt__slot--on' : 'belt__slot'}
      onClick={() => setOpen(!open)}
      aria-label="Caixa de máquinas"
      aria-expanded={open}
    >
      <span className="belt__icon belt__icon--crate">
        <PixelIcon name="crate" size={27} />
      </span>
      <span className="belt__label">caixa</span>
      <kbd>B</kbd>
      {arrived > 0 && <b className="belt__count">{arrived}</b>}
    </button>
  );
}

export function ToolBelt() {
  const tool = useUiStore((state) => state.tool);
  const setTool = useUiStore((state) => state.setTool);
  const page = useUiStore((state) => state.page);
  const setPage = useUiStore((state) => state.setPage);
  const stock = useUiStore((state) => state.stock);
  const [hover, setHover] = useState(-1);

  // Os números e a fileira de baixo do teclado escolhem sem tirar a mão do mouse. E o
  // ESC larga o que está na mão: sem isto, escolher a esponja era ficar com a esponja
  // para sempre. Largar volta para a mão vazia, que é a que pega, arrasta e manda.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Quem está escrevendo um nome não está trocando de ferramenta.
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'Escape') {
        setTool(TOOL.hand);
        return;
      }
      const digit = Number(event.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= TOOL_COUNT) {
        setTool(digit - 1);
        return;
      }
      const deed = deedForKey(event.key);
      if (deed >= 0) setTool(useUiStore.getState().tool === deed ? TOOL.hand : deed);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setTool]);

  const slot = (id: number) => {
    const count = stock[id];
    const full = count !== undefined && count.have >= count.most;
    const held = tool === id;
    const classes = ['belt__slot'];
    if (held) classes.push('belt__slot--on');
    if (full) classes.push('belt__slot--full');
    return (
      <button
        key={id}
        type="button"
        className={classes.join(' ')}
        onMouseEnter={() => setHover(id)}
        onMouseLeave={() => setHover((was) => (was === id ? -1 : was))}
        onFocus={() => setHover(id)}
        onBlur={() => setHover((was) => (was === id ? -1 : was))}
        // Clicar no que já está na mão devolve ao cinto: é o mesmo gesto de guardar.
        onClick={() => setTool(held ? TOOL.hand : id)}
        aria-label={`${nameOf(id)}: ${hintOf(id)}`}
        aria-pressed={held}
      >
        <i className="belt__icon" style={iconStyle(id)} />
        <span className="belt__label">{nameOf(id)}</span>
        <kbd>{keyOf(id)}</kbd>
        {count !== undefined && count.have > quietUntil(id) && (
          <b className="belt__count">{count.have}</b>
        )}
        {hover === id && (
          <span className="belt__card" role="tooltip">
            <b>{nameOf(id)}</b>
            <em>tecla {keyOf(id)}</em>
            <span>{hintOf(id)}</span>
            {full && <strong>já há {count.have} no jardim: por ora não cabe mais</strong>}
          </span>
        )}
      </button>
    );
  };

  // Um poder na mão não é do cinto: quem o explica é a barra dele.
  return (
    <div className={page === 'powers' ? 'belt belt--powers' : 'belt'}>
      <button
        type="button"
        className="belt__page"
        onClick={() => setPage(page === 'powers' ? 'tools' : 'powers')}
      >
        {page === 'powers' ? 'objetos' : 'poderes'}
      </button>
      <div className="belt__board">
        {SHELVES.map((shelf) => (
          <section
            key={shelf.name}
            className={shelf.dark ? 'belt__shelf belt__shelf--dark' : 'belt__shelf'}
            aria-label={shelf.name}
          >
            <h2>{shelf.name}</h2>
            <div className="belt__slots">
              {shelf.tools.map(slot)}
              {shelf.name === 'cuidar' && <PouchSlot />}
              {shelf.name === 'dar' && <CrateSlot />}
            </div>
          </section>
        ))}
      </div>
      {!isPower(tool) && tool !== TOOL.hand && hover < 0 && (
        <div
          className={
            isDeed(tool) && tool !== DEED.stone ? 'belt__hand belt__hand--dark' : 'belt__hand'
          }
        >
          <b>{nameOf(tool)}</b> {hintOf(tool)}
          <span> · esc larga</span>
        </div>
      )}
    </div>
  );
}
