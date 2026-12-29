# Criaturas

Um jardim vivo no navegador, sucessor espiritual de _Creatures_ (1996). Começa
com um ovo. As criaturas aprendem, falam, fazem amizade, têm filhotes, e o lugar
onde vivem vai mudando o corpo delas.

## O jogo

- **Cinco lugares numa ilha**: campo, serra gelada, areia, mata e brejo. Cada um
  tem chão, plantas, bichos, clima e som próprios.
- **Evolução que se vê**: orelhas, cauda, pelo, crista, desenho e cor vêm do
  genoma. Quem combina com o clima tem mais filhotes, e a árvore da vida conta
  quem descende de quem.
- **Gente, não números**: dê um nome, faça carinho, ensine palavras. Cada uma tem
  rosto, voz, diário, família e opinião sobre você.
- **Você é um deus, e elas têm opinião**: chova, abra o sol, cave um lago, faça
  brotar, cure, jogue um raio, fale do alto. Mande quem quiser fazer o que quiser:
  conforme gostem, temam ou se espantem com você, elas obedecem ou recusam.
- **Uma língua inventada por elas**: as palavras nascem, correm e mudam de família
  para família. O caderno guarda as que você já decifrou.
- **Elas tentam falar com você**: vêm até a sua mão pedir comida, chuva, ajuda para
  uma amiga. Quem ainda não entende as palavras entende o corpo.
- **Ofícios**: elas descobrem para que serve um graveto ou uma semente, e ensinam
  umas às outras. Também aprendem olhando você.
- **Um computador como o de 1996**: a tela mostra um verbo, você aperta para repetir,
  e quem está na frente tenta dizer. Sai torto; você repete até sair certo.
- **Dá para ser cruel, e elas não esquecem**: pedra que cai do céu, tapa, rugido, uma
  fera. Quem apanha aprende o que não fazer; quem apanha demais obedece por pavor.
- **Corpo de verdade**: hormônios, venenos, três doenças, cinco ervas que curam — e
  imunidade que se lembra.
- **Os trasgos**, o outro povo: moram no brejo, roubam comida e ovo, batem em quem
  está só. E dá para ensinar um deles a ser outra coisa.
- **Laços**: amizade, rivalidade e admiração têm começo, motivo e fim.
- **Um mundo coberto de névoa**, que elas abrem andando. Cada lugar traz máquinas:
  vitrola, balanço, fogueira, chocadeira, portais.
- **Mutações raras**, ovos que se esperam, uma enciclopédia que só escreve o que você
  viu, e a vida de cada uma contada por ela.
- **Laboratório**: um fio de pelo basta para combinar genes, até de quem já morreu.
- **Correio**: uma criatura cabe num link ou numa figura, e vai morar no jardim de outra
  pessoa. Volta com carimbos e sotaque.
- **Mods**: comidas, presentes, nomes, palavras e regras num arquivo de texto, sem
  código. O manual é [`docs/MODS.md`](./docs/MODS.md).
- **O jardim espera**: ele se guarda sozinho neste navegador. Enquanto você está fora
  anda um pouco, conta o que houve quando você volta, e ninguém morre sem você.

| Gesto                              | O que faz                                 |
| ---------------------------------- | ----------------------------------------- |
| tocar numa criatura                | abre o painel dela                        |
| com o coração, passar devagar nela | carinho (ou calor, se for um ovo)         |
| `1` a `8`                          | escolhe o que está na sua mão             |
| `Q` a `P`                          | escolhe um poder                          |
| `Z` `X` `C` `V`                    | pedra, tapa, rugido, fera                 |
| `A`, `B`                           | os remédios, a caixa de máquinas          |
| botão direito                      | manda quem está escolhida fazer algo ali  |
| arrastar um objeto                 | plantar, esconder, dar na mão, arremessar |
| arrastar no chão                   | escolhe um grupo; tocar no chão manda ir  |
| setas, ou tocar no mapinha         | passeia pela ilha                         |
| `F`                                | acompanha quem está no painel             |
| `N`                                | visita a próxima criatura                 |
| `esc`                              | larga o que está na mão, depois a seleção |
| `H`                                | o livro: história, famílias, enciclopédia |
| `L`, `K`, `J`                      | laboratório, correio, mods                |
| `espaço`, `+`, `-`                 | pausa, acelera, desacelera                |
| `M`                                | som                                       |

`?seed=42` no endereço abre um jardim de visita, que não é guardado.

## Stack

React · TypeScript · Vite · PixiJS · Zustand · IndexedDB (idb) · pnpm ·
ESLint · Prettier.

## Arquitetura

Clean Architecture + ECS (Entity-Component-System) + loop de simulação com
timestep fixo e determinístico. A simulação roda em estruturas puras, **fora**
do React; o Zustand cuida apenas do estado de UI. Detalhes completos em
[`ARCHITECTURE.md`](./ARCHITECTURE.md).

```
src/
├── core/        Kernel puro (math, RNG, ECS utils, spatial, eventos)
├── engine/      Núcleo ECS + loop de timestep fixo
├── world/       Terreno, recursos, clima, dia/noite, estações
├── creatures/   Componentes e blueprint das criaturas
├── genetics/    Genoma, genótipo->fenótipo, cruzamento, mutação
├── ai/          Cérebros plugáveis (FSM -> BT -> GOAP -> NN -> GA)
├── simulation/  Sistemas que aplicam as regras a cada tick
├── rendering/   Adapter PixiJS (somente leitura)
├── ui/          React + Zustand (HUD, painéis)
├── audio/       Música, sons de cada lugar e a voz das criaturas
├── save/        Persistência IndexedDB
├── app/         Composition root
└── assets/      Sprites, paletas, dados estáticos
```

## Scripts

```bash
pnpm install      # instala dependências
pnpm dev          # servidor de desenvolvimento
pnpm build        # typecheck + build de produção
pnpm preview      # pré-visualiza o build
pnpm lint         # ESLint (inclui regra de fronteiras entre camadas)
pnpm format       # Prettier
pnpm typecheck    # checagem de tipos
pnpm test         # testes
```

## Requisitos

Node >= 20 e pnpm. A versão de Node recomendada está em [`.nvmrc`](./.nvmrc).

## Deploy (Vercel)

O projeto está configurado para deploy zero-config no Vercel ([`vercel.json`](./vercel.json)):
framework Vite, build `pnpm build`, saída `dist`, com fallback SPA.

Conectando uma vez o repositório ao Vercel, cada push na `main` publica
automaticamente e cada branch ganha um _preview deploy_ próprio.
