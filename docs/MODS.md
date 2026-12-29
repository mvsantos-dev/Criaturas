# Como fazer um mod

Um mod é **um arquivo de texto** que diz o que existe: uma comida, um presente, nomes,
palavras, regras. O jogo lê e faz o resto. Não há código, e nada do que está num mod é
executado: por isso dá para abrir um arquivo de qualquer pessoa sem medo.

## Começar

1. No jogo, aperte `J` (ou o botão da peça de quebra-cabeça) e toque em
   **baixar o exemplo para mexer**. É a Doceria: brigadeiro, sorvete, brócolis e cobertor.
2. Abra o arquivo num editor de texto, mude o que quiser e salve.
3. De volta aos mods, toque em **abrir um mod**, ou arraste o arquivo para a janela.
4. O jogo mostra o que entendeu e, embaixo, o que não entendeu e por quê. Se estiver bom,
   **pôr no jardim**.

Mudou de ideia? Edite e abra de novo: o mesmo `nome` com o mesmo `autor` **atualiza** o
mod, e as criaturas continuam gostando do que já gostavam.

## O menor mod que existe

```json
{
  "formato": "criaturas-mod",
  "versao": 1,
  "nome": "Meu primeiro mod",
  "autor": "Você",
  "coisas": [
    {
      "tipo": "comida",
      "nome": "queijo",
      "desenho": ["..aaaa", ".aabaa", "aaaaba", "abaaaa", "aaaaaa"],
      "cores": { "a": "#f2c341", "b": "#c98a2a" }
    }
  ]
}
```

## O mod

| Chave       | O que é                                                             |
| ----------- | ------------------------------------------------------------------- |
| `formato`   | sempre `"criaturas-mod"`                                            |
| `versao`    | `1`                                                                 |
| `nome`      | obrigatório, até 32 letras                                          |
| `autor`     | você                                                                |
| `sobre`     | uma ou duas frases, até 200 letras                                  |
| `coisas`    | comidas e presentes, até 24                                         |
| `nomes`     | nomes para quem nascer, até 200: `["Quindim", "Paçoca"]`            |
| `palavras`  | como se escreve uma palavra do jogo: `{ "comer": "nhac" }`          |
| `regras`    | o ritmo do jardim: `{ "fome": 0.5 }`                                |
| `criaturas` | códigos do correio (o que vem depois de `#visita=` num link), até 6 |

Tudo é opcional menos `formato` e `nome`, mas o mod precisa trazer alguma coisa.

## Uma coisa

| Chave        | Vale                       | O que faz                                                  |
| ------------ | -------------------------- | ---------------------------------------------------------- |
| `tipo`       | `"comida"` ou `"presente"` | comida se come; presente se guarda, se dá e se abraça      |
| `nome`       | até 20 letras              | "pitanga"                                                  |
| `artigo`     | `o`, `a`, `os`, `as`       | para as frases saírem certas: "comi **uma** pitanga"       |
| `sobre`      | até 80 letras              | aparece quando a mão passa por cima                        |
| `desenho`    | lista de linhas            | até 16 por 16; cada letra é um quadradinho, `.` é vazio    |
| `cores`      | `{ "a": "#f2c341" }`       | a cor de cada letra; maiúscula e minúscula são diferentes  |
| `alimenta`   | 0 a 3 (padrão 1)           | quanto enche; 1 é uma fruta                                |
| `alegra`     | −1 a 1 (padrão 0)          | 1 elas adoram, −1 elas detestam e param de comer           |
| `efeito`     | ver abaixo                 | o que solta no sangue                                      |
| `dose`       | 0 a 1 (padrão 0.5)         | quanto do efeito                                           |
| `veneno`     | `true`                     | faz mal como o cogumelo; quem come aprende a evitar        |
| `macio`      | `true`                     | quem está triste abraça, e ensina a abraçar                |
| `lugar`      | ver abaixo                 | onde cai das árvores                                       |
| `frequencia` | 0 a 5 (padrão 1)           | 1 é tão comum quanto uma fruta; 0 só aparece se você puser |

**Efeitos**: `energia`, `carinho`, `gosto` (aprende mais depressa), `sono`, `amor`
(vontade de ter filhote), `calma`, `digestao`, `folego`, `alivio` (tira a dor),
`antidoto`, `enjoo`, `dor`, `nenhum`.

**Lugares**: `campo`, `bosque`, `serra`, `areia`, `brejo`, `qualquer`.

A sombra embaixo da coisa é do jogo: não desenhe uma. Por mais mods que haja, pelo menos
uma em cada quatro frutas continua sendo do jardim.

## Regras

Cada uma multiplica o ritmo normal, de `0.25` a `4`. `1` é o jogo como ele é.

| Regra     | Mais que 1                       |
| --------- | -------------------------------- |
| `fome`    | a fome vem mais depressa         |
| `sede`    | a sede vem mais depressa         |
| `idade`   | elas envelhecem mais depressa    |
| `ovo`     | os ovos abrem mais cedo          |
| `mutacao` | os filhotes saem mais diferentes |

Com dois mods ligados, as regras se multiplicam.

## Palavras

As que dá para trocar: `fruta`, `água`, `árvore`, `pedra`, `você`, `amigo`, `dormir`,
`perigo`, `filhote`, `casa`, `empurrar`, `puxar`, `parar`, `sim`, `não`, `vir`, `correr`,
`pegar`, `largar`, `o quê`, `esquerda`, `direita`, `olhar`, `comer`, `beber`, `brincar`,
`brinquedo`, `máquina`. Cada uma cabe em 14 letras.

Trocar a palavra troca a aula: quem já sabia a antiga vai ter de reaprender.

## Ligar, desligar, tirar

- **Desligar** desfaz tudo: as coisas somem do chão, as palavras e as regras voltam. O que
  elas viveram fica. Quem adorava brigadeiro continua adorando, e só não acha mais nenhum.
- **Tirar** apaga também a lembrança. Use **guardar o arquivo** antes, se não tiver o seu.
- Os mods moram **no jardim**: um jardim guardado reabre com os dele.

## Por dentro

A leitura está em `src/core/mod.ts` e nunca estoura: valida campo a campo, põe os números
de volta na faixa e devolve o que não entendeu em frases. O que está instalado vive num
recurso do mundo (`src/world/mods.ts`), e o que muda nas criaturas, em
`src/simulation/mods.ts`. `src/app/mods.test.ts` confere que o exemplo está certo e que um
jardim sem mods é, tique a tique, o de sempre.
