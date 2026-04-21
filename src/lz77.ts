// LZ77 sliding-window compression
// Finds back-references (offset, length) in a look-back window
// Emits a stream of tokens: literals or (offset, length) pairs

export const WINDOW_SIZE = 4096;   // look-back window (2^12)
export const MAX_MATCH = 258;      // max match length
export const MIN_MATCH = 3;        // min match worth encoding

export type LZToken =
  | { type: 'literal'; byte: number }
  | { type: 'match'; offset: number; length: number }

// Encode input bytes into LZ77 tokens
export function lzEncode(input: Uint8Array): LZToken[] {
  const tokens: LZToken[] = [];
  let pos = 0;

  while (pos < input.length) {
    const windowStart = Math.max(0, pos - WINDOW_SIZE);
    const window = input.subarray(windowStart, pos);
    const lookahead = input.subarray(pos, Math.min(pos + MAX_MATCH, input.length));

    let bestOffset = 0;
    let bestLength = 0;

    // Search window for longest match
    // Use hash-based search for speed on larger inputs
    for (let i = 0; i < window.length; i++) {
      if (window[i] !== lookahead[0]) continue;
      let len = 0;
      while (
        len < lookahead.length &&
        len < MAX_MATCH &&
        window[(i + len) % window.length] === lookahead[len]
      ) {
        len++;
      }
      if (len >= MIN_MATCH && len > bestLength) {
        bestLength = len;
        bestOffset = window.length - i;
      }
    }

    if (bestLength >= MIN_MATCH) {
      tokens.push({ type: 'match', offset: bestOffset, length: bestLength });
      pos += bestLength;
    } else {
      tokens.push({ type: 'literal', byte: input[pos] });
      pos++;
    }
  }

  return tokens;
}

// Decode LZ77 tokens back to bytes
export function lzDecode(tokens: LZToken[], outputSize: number): Uint8Array {
  const output = new Uint8Array(outputSize);
  let pos = 0;

  for (const token of tokens) {
    if (token.type === 'literal') {
      output[pos++] = token.byte;
    } else {
      const start = pos - token.offset;
      for (let i = 0; i < token.length; i++) {
        output[pos++] = output[start + i];
      }
    }
  }

  return output;
}

// Serialize LZ77 tokens into a flat byte array for Huffman input
// Format per token:
//   Literal:  0x00, byte
//   Match:    0x01, offset_high, offset_low, length
export function serializeTokens(tokens: LZToken[]): number[] {
  const out: number[] = [];
  for (const token of tokens) {
    if (token.type === 'literal') {
      out.push(0x00, token.byte);
    } else {
      out.push(0x01, (token.offset >> 8) & 0xff, token.offset & 0xff, token.length);
    }
  }
  return out;
}

// Deserialize flat byte array back to LZ77 tokens
export function deserializeTokens(data: number[]): LZToken[] {
  const tokens: LZToken[] = [];
  let i = 0;
  while (i < data.length) {
    const tag = data[i++];
    if (tag === 0x00) {
      tokens.push({ type: 'literal', byte: data[i++] });
    } else {
      const offset = (data[i++] << 8) | data[i++];
      const length = data[i++];
      tokens.push({ type: 'match', offset, length });
    }
  }
  return tokens;
}

// Stats for README-style reporting
export interface LZStats {
  literals: number;
  matches: number;
  totalTokens: number;
  bytesRepresented: number;
  rawTokenBytes: number;
  ratio: number;
}

export function lzStats(tokens: LZToken[], originalSize: number): LZStats {
  const literals = tokens.filter(t => t.type === 'literal').length;
  const matches = tokens.filter(t => t.type === 'match').length;
  const rawTokenBytes = serializeTokens(tokens).length;
  return {
    literals, matches,
    totalTokens: tokens.length,
    bytesRepresented: originalSize,
    rawTokenBytes,
    ratio: originalSize / rawTokenBytes,
  };
}
