# save — Persistência

Guardar e reabrir jardins no navegador.

- `record.ts`: o mundo em dados e de volta. Só memória e vocabulário são classes, e
  são desmontados aqui; o resto o IndexedDB copia sozinho.
- `shelf.ts`: a estante. Vários jardins, cada um com capa (leve, para a lista) e
  conteúdo.

Mudou o formato de um jeito que o jogo novo não lê? Suba `RECORD_VERSION`: os
jardins antigos ficam na estante, intocados, e não são abertos.

**Depende de:** core, engine, world.
