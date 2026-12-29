import { useEffect, useRef } from 'react';
import { useUiStore } from '../store/simulationStore';

/**
 * A ETIQUETA DA MÃO.
 *
 * "Pegar a pena." "Mandar Dengo beber aqui." O jogo não tem menu, e por isso
 * precisa dizer — antes, e não depois — o que o seu dedo vai fazer.
 *
 * Só existe com o mouse: num toque a etiqueta estaria embaixo do dedo. E some
 * enquanto o botão está apertado, porque aí você já está fazendo, não perguntando —
 * a não ser que haja um objeto na mão: aí ela diz o que soltar faria.
 */
export function HandHint() {
  const hint = useUiStore((state) => state.hint);
  const ref = useRef<HTMLDivElement>(null);
  // Com um objeto na mão a pergunta é outra — e se eu soltar? —, e ela vale justo
  // enquanto o botão está apertado.
  const holding = useRef(false);
  holding.current = hint?.drag === true;

  // Segue o mouse sem passar pelo React: só mexe no transform.
  useEffect(() => {
    const place = (event: PointerEvent): void => {
      const element = ref.current;
      if (!element) return;
      const over = event.target instanceof HTMLCanvasElement;
      element.dataset.show =
        event.pointerType === 'mouse' && over && (event.buttons === 0 || holding.current)
          ? 'yes'
          : 'no';
      // Perto da borda direita a etiqueta passa para o outro lado da mão.
      const flip =
        event.clientX > Math.max(280, window.innerWidth - 240)
          ? ' translateX(calc(-100% - 44px))'
          : '';
      element.style.transform = `translate(${event.clientX + 22}px, ${event.clientY + 20}px)${flip}`;
    };
    window.addEventListener('pointermove', place);
    window.addEventListener('pointerdown', place);
    window.addEventListener('pointerup', place);
    return () => {
      window.removeEventListener('pointermove', place);
      window.removeEventListener('pointerdown', place);
      window.removeEventListener('pointerup', place);
    };
  }, []);

  return (
    <div className="handhint" ref={ref} aria-hidden>
      {hint?.text && (
        <span className={hint.tone ? `handhint__do handhint__do--${hint.tone}` : 'handhint__do'}>
          {hint.text}
        </span>
      )}
      {hint?.note && <span className="handhint__note">{hint.note}</span>}
      {hint?.order && (
        <span className="handhint__order">
          <i /> {hint.order}
        </span>
      )}
    </div>
  );
}
