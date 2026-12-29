import { useEffect, useRef, type PointerEvent } from 'react';
import { cssColor } from '@core';
import { useUiStore } from '../store/simulationStore';

/**
 * O MUNDO INTEIRO NA PALMA DA MÃO.
 *
 * A ilha cresceu: de perto, que é como se gosta de um bicho, não se vê mais o
 * resto. O mapa responde duas perguntas — onde estou, e onde estão elas — e
 * tocar nele leva até lá. Cada pontinho tem a cor de quem é.
 */
export function Minimap() {
  const map = useUiStore((state) => state.map);
  const dots = useUiStore((state) => state.dots);
  const frame = useUiStore((state) => state.frame);
  const veil = useUiStore((state) => state.veil);
  const selectedId = useUiStore((state) => state.selectedId);
  const actions = useUiStore((state) => state.actions);
  const ref = useRef<HTMLCanvasElement>(null);
  const held = useRef(false);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !map) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(map.image, 0, 0);
    if (veil) ctx.drawImage(veil, 0, 0);
    for (const dot of dots) {
      const [x, y] = map.toMap(dot.x, dot.y);
      const mine = dot.id === selectedId;
      const r = mine ? 4 : dot.egg ? 2 : 3;
      ctx.fillStyle = mine ? '#ffffff' : '#2a1c18';
      ctx.fillRect(Math.round(x) - r, Math.round(y) - r, r * 2, r * 2);
      ctx.fillStyle = dot.egg ? '#fff6e4' : cssColor(dot.color);
      ctx.fillRect(Math.round(x) - r + 1, Math.round(y) - r + 1, r * 2 - 2, r * 2 - 2);
    }
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      Math.round(frame.x) + 1,
      Math.round(frame.y) + 1,
      Math.round(frame.width) - 2,
      Math.round(frame.height) - 2,
    );
  }, [map, veil, dots, frame, selectedId]);

  if (!map) return null;

  const go = (event: PointerEvent<HTMLCanvasElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * map.image.width;
    const y = ((event.clientY - box.top) / box.height) * map.image.height;
    actions.goTo(...map.toWorld(x, y));
  };

  return (
    <canvas
      ref={ref}
      className="minimap"
      width={map.image.width}
      height={map.image.height}
      onPointerDown={(event) => {
        held.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        go(event);
      }}
      onPointerMove={(event) => held.current && go(event)}
      onPointerUp={() => (held.current = false)}
      onPointerCancel={() => (held.current = false)}
      aria-label="Mapa do jardim"
    />
  );
}
