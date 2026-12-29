/**
 * O EMBRULHO: bytes que viajam por lugares feitos para texto e para imagem.
 *
 * Uma criatura vai para outro jardim por onde a pessoa quiser mandar — uma mensagem, um
 * e-mail, um cartão. Aqui mora só o embrulhar e o desembrulhar, sem saber o que há
 * dentro. Quem desembrulha desconfia: tudo que chega de fora pode estar cortado,
 * trocado, ou escrito por alguém querendo ver o que quebra.
 */
export class Writer {
  private readonly bytes: number[] = [];

  byte(value: number): this {
    this.bytes.push(Math.max(0, Math.min(255, Math.round(value) || 0)));
    return this;
  }
  /** Um número inteiro grande, em quatro bytes. */
  word(value: number): this {
    for (let shift = 24; shift >= 0; shift -= 8) this.bytes.push((value >>> shift) & 255);
    return this;
  }
  text(value: string, most: number): this {
    let bytes = new TextEncoder().encode(value);
    // Cortar no meio de uma letra acentuada deixaria um caractere quebrado.
    for (let end = value.length; bytes.length > most; end--) {
      bytes = new TextEncoder().encode(value.slice(0, end));
    }
    this.byte(bytes.length);
    this.bytes.push(...bytes);
    return this;
  }
  seal(): Uint8Array {
    this.word(checksum(this.bytes));
    return Uint8Array.from(this.bytes);
  }
}

/** Lê na mesma ordem. Passou do fim, ou o selo não bate: `broken`, e nada mais vale. */
export class Reader {
  private at = 0;
  broken: boolean;
  private readonly bytes: Uint8Array;

  constructor(sealed: Uint8Array) {
    const body = sealed.subarray(0, Math.max(0, sealed.length - 4));
    this.bytes = body;
    const seal = sealed.subarray(body.length);
    let expected = 0;
    for (const byte of seal) expected = ((expected << 8) | byte) >>> 0;
    this.broken = seal.length < 4 || expected !== checksum(body);
  }

  byte(): number {
    const value = this.bytes[this.at++];
    if (value === undefined) this.broken = true;
    return value ?? 0;
  }
  word(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) value = ((value << 8) | this.byte()) >>> 0;
    return value;
  }
  text(): string {
    const length = this.byte();
    if (this.at + length > this.bytes.length) {
      this.broken = true;
      return '';
    }
    const value = new TextDecoder().decode(this.bytes.subarray(this.at, this.at + length));
    this.at += length;
    return value;
  }
}

/** FNV-1a. Pega código cortado ou mal copiado; não é segredo nem assinatura. */
export function checksum(bytes: ArrayLike<number>): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i]!, 0x01000193);
  return hash >>> 0;
}

export const toCode = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export function fromCode(code: string): Uint8Array | null {
  if (!/^[\w-]+$/.test(code)) return null;
  try {
    const text = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
  } catch {
    return null;
  }
}

// --- DENTRO DE UMA IMAGEM ----------------------------------------------------------------

/**
 * Um PNG é uma fila de pedaços com nome, e pedaço de texto é permitido: qualquer
 * programa mostra a figura e ignora o recado. O cartão É a criatura.
 */
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const KEY = 'criatura';

export const isPng = (bytes: Uint8Array): boolean =>
  SIGNATURE.every((byte, i) => bytes[i] === byte);

function crc(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return ~value >>> 0;
}

const big = (value: number): number[] => [24, 16, 8, 0].map((shift) => (value >>> shift) & 255);
const ascii = (text: string): number[] => [...text].map((letter) => letter.charCodeAt(0));

/** Põe o código no cartão, logo antes do fim da imagem. */
export function hideInPng(png: Uint8Array, code: string): Uint8Array {
  const body = Uint8Array.from([...ascii('tEXt'), ...ascii(KEY), 0, ...ascii(code)]);
  const chunk = [...big(body.length - 4), ...body, ...big(crc(body))];
  // O último pedaço, IEND, tem sempre doze bytes.
  const end = png.length - 12;
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, end));
  out.set(chunk, end);
  out.set(png.subarray(end), end + chunk.length);
  return out;
}

export function findInPng(png: Uint8Array): string | null {
  if (!isPng(png)) return null;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  for (let at = 8; at + 12 <= png.length;) {
    const length = view.getUint32(at);
    const start = at + 8;
    if (start + length + 4 > png.length) return null;
    const read = (from: number, to: number): string =>
      Array.from(png.subarray(from, to), (byte) => String.fromCharCode(byte)).join('');
    if (read(at + 4, start) === 'tEXt') {
      const mark = start + KEY.length;
      if (read(start, mark) === KEY && png[mark] === 0) return read(mark + 1, start + length);
    }
    at = start + length + 4;
  }
  return null;
}
