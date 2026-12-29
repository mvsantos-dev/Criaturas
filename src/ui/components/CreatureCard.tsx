import { useEffect, useRef } from 'react';
import { useUiStore } from '../store/simulationStore';
import { cardAnchor } from '../cardAnchor';

/**
 * A plaquinha com o nome, em cima da cabeça dela.
 *
 * O que ela é e o que ela sente mora no painel ao lado; aqui fica só o que liga
 * um ao outro — qual daqueles bichinhos ali no meio é a do retrato.
 */
export function CreatureCard() {
  const name = useUiStore((state) => state.selected?.name);
  const ref = useRef<HTMLDivElement>(null);

  // Acompanha a criatura sem passar pelo React: só mexe no transform.
  useEffect(() => {
    let raf = 0;
    const follow = (): void => {
      const element = ref.current;
      if (element) {
        element.style.transform = `translate(-50%, -100%) translate(${Math.round(cardAnchor.x)}px, ${Math.round(cardAnchor.y)}px)`;
        element.style.opacity = cardAnchor.visible ? '1' : '0';
      }
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!name) return null;
  return (
    <div className="nametag" ref={ref}>
      {name}
    </div>
  );
}
