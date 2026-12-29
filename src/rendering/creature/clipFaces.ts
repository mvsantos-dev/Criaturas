import { FACE, MOOD, type FaceId } from '@core';

/**
 * QUE CARA CADA CENA TEM.
 *
 * A animação diz o que o corpo faz; esta tabela diz o que o rosto sente. Na
 * folha original `triste`, `bravo`, `doente` e `orgulhoso` tinham o mesmo rosto
 * — o corpo mudava, a cara não. Só estão aqui as cenas que SÃO uma emoção: quem
 * está comendo ou carregando uma pedra fica com a cara que tem.
 */
export const CLIP_FACE: Readonly<Record<string, FaceId>> = {
  feliz: FACE.happy,
  muitoFeliz: FACE.laugh,
  comemorar: FACE.laugh,
  cocegas: FACE.laugh,
  filhoteBrinca: FACE.laugh,
  brincarJunto: FACE.laugh,
  receberPresente: FACE.laugh,
  aceitar: FACE.happy,
  agradecer: FACE.happy,
  recuperando: FACE.content,
  recuperarConfianca: FACE.content,
  perdoar: FACE.happy,
  borboleta: FACE.happy,
  chuva: FACE.content,
  cheirarFlor: FACE.happy,
  secar: FACE.happy,
  amizade: FACE.happy,

  afagar: FACE.happy,
  beijinho: FACE.loved,
  abracar: FACE.loved,
  abracarAmigo: FACE.loved,
  apaixonado: FACE.loved,
  carinhoso: FACE.loved,
  cortejar: FACE.loved,
  acasalar: FACE.loved,

  pedir: FACE.hungry,
  pedirComida: FACE.hungry,
  procurarComida: FACE.hungry,
  pedirAgua: FACE.hungry,
  procurarAgua: FACE.hungry,
  pedirAjuda: FACE.needy,
  pedirColo: FACE.needy,
  solitario: FACE.needy,
  observarLonge: FACE.needy,

  curioso: FACE.curious,
  interesse: FACE.curious,
  investigar: FACE.curious,
  farejar: FACE.curious,
  observarInseto: FACE.curious,
  filhoteExplora: FACE.curious,
  confuso: FACE.curious,
  surpreso: FACE.surprised,
  descobrir: FACE.surprised,
  descobrirObjeto: FACE.surprised,
  filhoteDescobre: FACE.surprised,

  dormir: FACE.asleep,
  dormirGrama: FACE.asleep,
  dormirJunto: FACE.asleep,
  filhoteDorme: FACE.asleep,
  roncar: FACE.asleep,
  descansar: FACE.sleepy,

  triste: FACE.sad,
  desculpas: FACE.sad,
  esquecer: FACE.sad,
  chorando: FACE.crying,
  chorarT: FACE.crying,
  filhoteChora: FACE.crying,
  memorial: FACE.sad,

  bravo: FACE.angry,
  irritado: FACE.angry,
  brigar: FACE.angry,
  discutir: FACE.angry,
  defenderAmigo: FACE.angry,
  defenderFilhote: FACE.angry,
  empurrarOutro: FACE.angry,
  rejeitar: FACE.angry,
  gritar: FACE.angry,
  negarCarinho: FACE.angry,
  negarColo: FACE.angry,
  reclamar: FACE.angry,
  estressado: FACE.angry,

  medo: FACE.afraid,
  panico: FACE.afraid,
  assustar: FACE.afraid,
  fugir: FACE.afraid,
  fugirMouse: FACE.afraid,
  filhoteFoge: FACE.afraid,
  congelar: FACE.afraid,
  encolher: FACE.afraid,
  tremer: FACE.afraid,
  ansioso: FACE.afraid,
  repreender: FACE.sad,

  tapa: FACE.hurt,
  cair: FACE.hurt,
  filhoteCai: FACE.hurt,
  sacudir: FACE.hurt,

  doente: FACE.sick,
  febre: FACE.sick,
  cambalear: FACE.sick,
  morrendo: FACE.sick,

  vergonha: FACE.shy,
  esconderRosto: FACE.shy,
  entediado: FACE.bored,
  ignorar: FACE.bored,
  orgulhoso: FACE.proud,
};

/**
 * A cara de quem está só andando, ou só parado.
 *
 * É a diferença entre uma criatura que fica triste quando PARA para ficar
 * triste e uma que atravessa o jardim triste. Vale onde a folha deixou o rosto
 * neutro; onde ela desenhou outra coisa, a outra coisa fica.
 */
const MOOD_FACE: Readonly<Record<number, FaceId>> = {
  [MOOD.neutral]: FACE.calm,
  [MOOD.happy]: FACE.content,
  [MOOD.needy]: FACE.needy,
  [MOOD.sleepy]: FACE.sleepy,
  [MOOD.surprised]: FACE.surprised,
  [MOOD.angry]: FACE.angry,
  [MOOD.sad]: FACE.sad,
  [MOOD.loved]: FACE.loved,
  [MOOD.afraid]: FACE.afraid,
  [MOOD.curious]: FACE.curious,
  [MOOD.hungry]: FACE.hungry,
  [MOOD.thirsty]: FACE.hungry,
  [MOOD.playful]: FACE.playful,
  [MOOD.bored]: FACE.bored,
  [MOOD.hurt]: FACE.hurt,
};

export const faceOfMood = (mood: number): FaceId => MOOD_FACE[mood] ?? FACE.calm;
