/**
 * TEXTO QUE VEIO DE FORA.
 *
 * Nome de visita, carimbo de jardim, coisa de mod: tudo escrito por alguém que não está
 * aqui. Passa letra, número e o pouco de pontuação que nome tem. O que sai é o que não se
 * vê e bagunça a tela inteira: controle, letra ao contrário, acento empilhado.
 */
export const plainName = (text: string, most: number): string =>
  text
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} '’.-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most)
    .trim();

/** Uma frase: cabe pontuação, continua não cabendo o invisível. */
export const plainText = (text: string, most: number): string =>
  text
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\p{P}\p{Zs}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most)
    .trim();
