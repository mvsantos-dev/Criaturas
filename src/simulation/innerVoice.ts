import { BIOME_IN, WORD, subjects } from '@core';
import { Transform, type World } from '@engine';
import {
  Bio,
  Bond,
  Egg,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
  Words,
} from '@creatures';
import { DayNightResource, WeatherResource, biomeIn } from '@world';
import { isBaby, isElder } from './age';
import { BROKEN_FROM, WEARY_FROM, captiveFor, inTheCage } from './captivity';
import { chillOf } from './climate';
import { COWED, dreadOf } from './dread';
import { PLEA, pleaOf } from './pleas';
import { ROUTINE } from './routines';
import { Plan } from './systems/planSystem';
import { sayingOf } from './systems/teachingSystem';
import { wordText } from './vocabulary';

/**
 * O QUE ELA QUER TE DIZER.
 *
 * Ela sempre quer dizer alguma coisa; o que muda é se ela CONSEGUE. Uma criatura
 * que não conhece palavra nenhuma se explica com o corpo — e o que aparece é o
 * gesto, para você adivinhar. A que aprendeu "água" pede água. A que aprendeu
 * bastante coisa conta como está sendo o dia.
 *
 * É a recompensa de ensinar. Antes, uma palavra aprendida era uma etiqueta na
 * ficha; agora é a diferença entre um bicho que te olha aflito e um que te diz
 * o que tem.
 */
export interface InnerVoice {
  text: string;
  /** `body`: só gesto. `words`: palavras soltas. `speech`: já sabe conversar. */
  how: 'body' | 'words' | 'speech';
}

/** Com quantas palavras na cabeça elas deixam de ser soltas e viram conversa. */
const FLUENT = 8;
/** Segundos que uma frase fica antes de ela pensar noutra coisa. */
const HOLD = 7;

interface Thought {
  /** A palavra sem a qual isto não se diz. -1: qualquer uma serve. */
  word: number;
  body: readonly string[];
  speech: readonly string[];
}

/** Quem está falando com você só pensa nisso. */
const PLEADING: Readonly<Record<number, Thought>> = {
  [PLEA.food]: {
    word: WORD.food,
    body: ['esfrega a barriga e olha para você', 'abre a boca e aponta para ela'],
    speech: ['Você tem uma fruta aí?', 'Eu não achei nada para comer. Me ajuda?'],
  },
  [PLEA.water]: {
    word: WORD.water,
    body: ['passa a língua nos lábios secos', 'junta as mãos em concha'],
    speech: ['Aqui não tem água em lugar nenhum.', 'Faz chover? Só um pouquinho.'],
  },
  [PLEA.warmth]: {
    word: WORD.home,
    body: ['treme e esfrega os braços', 'aponta para o céu e se abraça'],
    speech: ['Traz o sol para cá?', 'Eu não paro de tremer.'],
  },
  [PLEA.shade]: {
    word: WORD.water,
    body: ['ofega e aponta para o céu limpo', 'se abana com as duas mãos'],
    speech: ['Chama uma nuvem para mim?', 'Está quente demais.'],
  },
  [PLEA.heal]: {
    word: WORD.friend,
    body: ['puxa você na direção de alguém', 'olha para trás, para ver se você vem'],
    speech: ['Ela não está bem. Vem ver.', 'Você consegue ajudar ela?'],
  },
  [PLEA.fire]: {
    word: WORD.danger,
    body: ['aponta para o fogo, aflita', 'corre até lá e volta'],
    speech: ['Está queimando! Faz chover!', 'Apaga, apaga!'],
  },
  [PLEA.play]: {
    word: WORD.friend,
    body: ['dá pulinhos e olha para a sua mão', 'finge que joga uma bola'],
    speech: ['Joga a bola?', 'Brinca comigo!'],
  },
  [PLEA.company]: {
    word: WORD.player,
    body: ['encosta a cabeça onde a sua mão estaria', 'fica na ponta dos pés'],
    speech: ['Faz carinho?', 'Fica um pouco aqui comigo.'],
  },
  [PLEA.gift]: {
    word: WORD.player,
    body: ['estende uma coisa para você', 'empurra uma coisa na sua direção'],
    speech: ['É para você.', 'Achei e lembrei de você.'],
  },
  [PLEA.egg]: {
    word: WORD.baby,
    body: ['quer que você veja uma coisa', 'anda até ali e olha para você'],
    speech: ['Vem ver! Vem ver!', 'Olha o que eu fiz.'],
  },
  [PLEA.free]: {
    word: WORD.danger,
    body: ['junta as duas mãos e olha para você', 'aponta para a pedra, e depois para você'],
    speech: ['Abre. Por favor, abre.', 'O que foi que eu fiz?'],
  },
  [PLEA.thanks]: {
    word: WORD.player,
    body: ['olha para cima e sorri', 'põe a mão no peito'],
    speech: ['Foi você, não foi?', 'Eu não vou esquecer.'],
  },
};

/** E quem está no meio de uma cena com uma coisa pensa na coisa. */
const DOING: Readonly<Record<number, Thought>> = {
  [ROUTINE.examine]: {
    word: -1,
    body: ['vira a cabeça para um lado, depois para o outro', 'cutuca, cheira, cutuca de novo'],
    speech: ['O que será isto?', 'Para que serve?'],
  },
  [ROUTINE.knock]: {
    word: WORD.food,
    body: ['mede o galho com os olhos', 'leva o graveto na boca, de olho na copa'],
    speech: ['Se eu bater ali, ela cai.', 'Eu sei como pegar aquela.'],
  },
  [ROUTINE.plant]: {
    word: -1,
    body: ['procura um pedaço de terra vazio', 'carrega a semente com muito cuidado'],
    speech: ['Aqui vai ter sombra um dia.', 'Eu vi como se faz.'],
  },
  [ROUTINE.stash]: {
    word: WORD.food,
    body: ['olha para o sol baixo e aperta o passo', 'leva a fruta para casa sem morder'],
    speech: ['Esta é para mais tarde.', 'De noite não se acha nada.'],
  },
  [ROUTINE.cuddle]: {
    word: -1,
    body: ['aperta uma coisa macia contra o peito', 'fecha os olhos e não larga'],
    speech: ['Só mais um pouquinho.', 'Assim é melhor.'],
  },
  [ROUTINE.present]: {
    word: WORD.friend,
    body: ['escolhe com calma, e parece satisfeita', 'leva uma coisa na boca, com pressa'],
    speech: ['Ela vai gostar deste.', 'Não é para mim.'],
  },
};

/** Lá dentro das pedras, em três tempos. */
const CAGED: readonly Thought[] = [
  {
    word: WORD.danger,
    body: ['corre de uma pedra à outra', 'empurra a pedra com o corpo todo', 'chama por alguém'],
    speech: ['Não tem saída. Não tem saída!', 'Alguém me ouve?', 'Se eu empurrar com força...'],
  },
  {
    word: WORD.player,
    body: ['senta no chão e olha para cima', 'a pedra tem marcas dos dedos dela'],
    speech: ['Você está vendo, não está?', 'Eu fico quietinha, se você abrir.', 'Estou com sede.'],
  },
  {
    word: WORD.home,
    body: ['encolhida num canto, nem levanta a cabeça', 'desenha com o dedo na terra'],
    speech: ['Tanto faz.', 'Eu sonhei que estava lá fora.', 'Ninguém vem.'],
  },
];

/** O pavor de você, quando você está por perto. */
const COWERING: Thought = {
  word: WORD.player,
  body: [
    'não tira os olhos da sua mão',
    'faz o que você manda, e treme fazendo',
    'encolhe os ombros quando a sua sombra passa',
  ],
  speech: ['Eu obedeço. Eu obedeço.', 'Hoje você está bravo?', 'Não fui eu.'],
};

export function innerVoice(world: World, id: number): InnerVoice {
  if (world.hasComponent(Egg) && world.store(Egg).has(id)) return eggVoice(world, id);
  const thought = thinking(world, id);
  const words = world.store(Words).get(id);
  const turn = Math.floor(world.tick / (20 * HOLD)) + id * 3;
  const pick = (list: readonly string[]): string => list[turn % list.length] ?? '';

  const known = words?.size ?? 0;
  if (!words || known === 0) return { text: pick(thought.body), how: 'body' };
  if (known >= FLUENT) return { text: pick(thought.speech), how: 'speech' };
  if (thought.word >= 0 && words.knows(thought.word)) {
    const word = wordText(world, thought.word);
    return { text: pick([`${word}?`, `${word}... ${word}!`, `${word}.`]), how: 'words' };
  }
  // Não tem o nome da coisa, mas tem o do que está fazendo.
  const doing = sayingOf(words, world.store(Mind).get(id)?.intent ?? '');
  if (doing.length > 0) {
    const said = doing.map((word) => wordText(world, word)).join(' ');
    return { text: pick([`${said}...`, `${said}.`, `${said}, ${said}.`]), how: 'words' };
  }
  return { text: pick(thought.body), how: 'body' };
}

function eggVoice(world: World, id: number): InnerVoice {
  const egg = world.store(Egg).get(id)!;
  const done = egg.time / egg.duration;
  if (done > 0.85) return { text: 'tec... tec-tec... crac', how: 'body' };
  if (egg.warmth > 0.3) return { text: 'alguma coisa se aninha do lado da sua mão', how: 'body' };
  if (done > 0.4) return { text: 'de vez em quando, a casca se mexe', how: 'body' };
  return { text: 'quieto e um pouco frio', how: 'body' };
}

/** O que mais pesa nela agora. A ordem é a do corpo: dor antes de fome. */
function thinking(world: World, id: number): Thought {
  const needs = world.store(Needs).get(id)!;
  const feel = world.store(Emotions).get(id)!;
  const mind = world.store(Mind).get(id)!;
  const bio = world.store(Bio).get(id)!;
  const traits = world.store(Personality).get(id);
  const bond = world.store(Memory).get(id)?.valenceOf(subjects.player()) ?? 0;
  const chill = chillOf(world, id);
  const baby = isBaby(bio);
  const night = world.hasResource(DayNightResource)
    ? world.getResource(DayNightResource).darkness > 0.5
    : false;
  const rain = world.hasResource(WeatherResource)
    ? world.getResource(WeatherResource).intensity
    : 0;
  const friendId = world.store(Bond).get(id)?.friend ?? -1;
  const friend = friendId >= 0 ? (world.store(Identity).get(friendId)?.name ?? null) : null;

  const plea = PLEADING[pleaOf(world, id)];
  if (plea) return plea;
  if (inTheCage(world, id)) {
    const since = captiveFor(world, id);
    return CAGED[since < WEARY_FROM ? 0 : since < BROKEN_FROM ? 1 : 2]!;
  }
  const doing = DOING[world.store(Plan).get(id)?.routine ?? ROUTINE.none];
  if (doing) return doing;

  if (feel.pain > 0.35 || needs.health < 0.35) {
    return {
      word: WORD.danger,
      body: ['se encolhe em cima do lugar que dói', 'respira curtinho', 'não quer se mexer'],
      speech: ['Está doendo.', 'Fica aqui um pouco?', 'Não estou bem hoje.'],
    };
  }
  if (dreadOf(world, id) > COWED) return COWERING;
  if (feel.scar > 0.3 && feel.fear > 0.3) {
    return {
      word: WORD.player,
      body: ['olha a sua mão e recua', 'mede cada movimento seu'],
      speech: ['Eu lembro do que aconteceu.', 'Vai devagar comigo.'],
    };
  }
  if (feel.fear > 0.55 || mind.mood === 'afraid') {
    return {
      word: WORD.danger,
      body: ['as orelhas baixam e ela treme', 'procura um lugar para sumir', 'olha para trás'],
      speech: ['Tem alguma coisa ali.', 'Não gostei disso.', 'Posso ficar perto de você?'],
    };
  }
  if (mind.affection > 0.25) {
    return {
      word: WORD.player,
      body: ['fecha os olhos e encosta na sua mão', 'faz um barulhinho no fundo da garganta'],
      speech: ['Isso. Bem aí.', 'Não para, não.', 'Eu gosto quando é você.'],
    };
  }
  if (needs.thirst > 0.62) {
    return {
      word: WORD.water,
      body: ['passa a língua nos lábios', 'olha na direção do lago', 'a boca está seca'],
      speech: ['Estou com sede.', 'O lago fica longe daqui.', 'Só um golinho e eu volto.'],
    };
  }
  if (needs.hunger > 0.62) {
    return {
      word: WORD.food,
      body: [
        'a barriga ronca alto',
        'cheira o chão, esperançosa',
        'olha para a árvore e para você',
      ],
      speech: ['Estou com fome.', 'Será que caiu alguma fruta?', 'Eu comeria duas agora.'],
    };
  }
  if (mind.intent === 'sleep' || feel.sleepiness > 0.7 || needs.energy < 0.2) {
    return {
      word: WORD.sleep,
      body: ['pisca cada vez mais devagar', 'boceja com o corpo todo', 'ressona baixinho'],
      speech: ['Só vou fechar os olhos um pouquinho.', 'Hoje foi comprido.', 'Boa noite.'],
    };
  }
  if (chill < -0.18) {
    return {
      word: WORD.home,
      body: ['treme e esfrega os braços', 'sopra uma fumacinha', 'encolhe os ombros de frio'],
      speech: ['Meu pelo não dá conta deste frio.', 'Como elas aguentam morar aqui?'],
    };
  }
  if (chill > 0.18) {
    return {
      word: WORD.water,
      body: ['ofega com a língua de fora', 'procura uma sombra', 'puxa a gola do macacão'],
      speech: ['Que calor debaixo deste pelo.', 'Queria uma sombra e mais nada.'],
    };
  }
  if (feel.anger > 0.5) {
    return {
      word: WORD.danger,
      body: ['bufa e vira a cara', 'bate o pé uma vez'],
      speech: ['Agora não.', 'Ela começou.', 'Já passa.'],
    };
  }
  if (feel.loneliness > 0.62) {
    return {
      word: WORD.friend,
      body: ['olha em volta procurando alguém', 'senta e desenha no chão com o dedo'],
      speech: friend
        ? [`Você viu ${friend} por aí?`, 'Está quieto demais.']
        : ['Está quieto demais.', 'Queria alguém para andar junto.'],
    };
  }
  if (needs.dirt > 0.65) {
    return {
      word: WORD.water,
      body: ['coça atrás da orelha', 'olha as próprias mãos sujas'],
      speech: ['Eu sei, estou imunda.', 'Coça aqui, ó.'],
    };
  }
  if (rain > 0.35) {
    const loves = (traits?.playfulness ?? 0.5) > 0.55;
    return {
      word: WORD.water,
      body: loves
        ? ['abre a boca para pegar a chuva', 'pula na poça e olha se você viu']
        : ['sacode as gotas da cabeça', 'espera a chuva passar'],
      speech: loves
        ? ['Olha essa poça!', 'Chuva é a melhor coisa.']
        : ['Será que demora para passar?', 'Vou ficar toda molhada.'],
    };
  }
  if (mind.intent === 'play') {
    return {
      word: WORD.friend,
      body: ['dá um pulo de lado, só porque sim', 'ri sozinha'],
      speech: ['Aposto que você não me pega.', 'De novo! De novo!', 'Olha o que eu sei fazer.'],
    };
  }
  if (mind.intent === 'mate') {
    return {
      word: WORD.friend,
      body: ['ajeita o macacão e ensaia uma cara séria', 'fica vermelha por baixo do pelo'],
      speech: ['Estou bonita?', 'Fica quieto que eu fico nervosa.'],
    };
  }
  if (bond > 0.55) {
    return {
      word: WORD.player,
      body: ['procura a sua mão com os olhos', 'chega um passo mais perto', 'sorri quando te vê'],
      speech: baby
        ? ['Você voltou!', 'Fica olhando, tá?']
        : ['Eu sabia que você vinha.', 'Gosto de quando você está aqui.', 'Senta. Está bom hoje.'],
    };
  }
  if (isElder(bio)) {
    return {
      word: WORD.home,
      body: ['senta devagar e olha o jardim inteiro', 'sorri de alguma coisa antiga'],
      speech: [
        'Quando eu era pequena, isto aqui era vazio.',
        'Os joelhos avisam antes da chuva.',
        'Tanta gente nova.',
      ],
    };
  }
  if (baby) {
    return {
      word: WORD.baby,
      body: ['cutuca uma folha e se assusta com ela', 'tenta andar para trás', 'cai sentada e ri'],
      speech: ['O que é aquilo?', 'E aquilo ali?', 'Eu já sou grande.'],
    };
  }
  if (night) {
    return {
      word: WORD.sleep,
      body: ['olha para cima, para as luzes', 'escuta os grilos'],
      speech: ['Dá para ouvir os grilos daqui.', 'De noite tudo fica mais perto.'],
    };
  }
  const spot = world.store(Transform).get(id);
  const here = spot ? (BIOME_IN[biomeIn(world, spot.x, spot.y)] ?? 'no jardim') : 'no jardim';
  if (friend && feel.happiness > 0.5) {
    return {
      word: WORD.friend,
      body: ['acena para alguém que você não vê', 'anda com o passo leve'],
      speech: [
        `${friend} me mostrou um lugar bom.`,
        `Está bom ${here}.`,
        'Hoje eu não tenho pressa nenhuma.',
      ],
    };
  }
  return {
    word: WORD.player,
    body: ['olha para você, curiosa', 'inclina a cabeça', 'cheira o ar'],
    speech: [`Está bom ${here}.`, 'Você mora aí em cima?', 'Estou só olhando.'],
  };
}
