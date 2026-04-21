// Main compress/decompress pipeline: LZ77 → Huffman → bitstream

import { BitWriter, BitReader } from './bitstream.js';
import { buildFreqTable, buildTree, buildCodeTable, serializeTree, deserializeTree, huffmanEncode, huffmanDecode, entropy } from './huffman.js';
import { lzEncode, lzDecode, serializeTokens, deserializeTokens, lzStats } from './lz77.js';

// File header magic bytes
const MAGIC = [0x42, 0x50, 0x4b, 0x01]; // "BPK\x01"

export interface CompressResult {
  data: Uint8Array;
  stats: CompressionStats;
}

export interface CompressionStats {
  originalBytes: number;
  compressedBytes: number;
  ratio: number;
  spaceSaving: number;
  lzLiterals: number;
  lzMatches: number;
  entropyBitsPerSymbol: number;
  avgCodeLength: number;
  stages: {
    afterLZ: number;
    afterHuffman: number;
  };
}

export function compress(input: Uint8Array): CompressResult {
  if (input.length === 0) {
    const empty = new Uint8Array(MAGIC.length + 4);
    MAGIC.forEach((b, i) => empty[i] = b);
    return {
      data: empty,
      stats: { originalBytes: 0, compressedBytes: empty.length, ratio: 1, spaceSaving: 0, lzLiterals: 0, lzMatches: 0, entropyBitsPerSymbol: 0, avgCodeLength: 0, stages: { afterLZ: 0, afterHuffman: 0 } }
    };
  }

  // Stage 1: LZ77
  const tokens = lzEncode(input);
  const serialized = serializeTokens(tokens);
  const lz = lzStats(tokens, input.length);

  // Stage 2: Huffman on the serialized token stream
  const freq = buildFreqTable(serialized);
  const tree = buildTree(freq);
  const codeTable = buildCodeTable(tree);

  // Compute entropy for stats
  const ent = entropy(freq);
  let totalCodeBits = 0;
  let totalSymbols = 0;
  for (const [sym, f] of freq) {
    totalCodeBits += (codeTable[sym]?.length ?? 0) * f;
    totalSymbols += f;
  }
  const avgCodeLen = totalSymbols > 0 ? totalCodeBits / totalSymbols : 0;

  // Write bitstream
  const writer = new BitWriter();

  // Header: magic + original size
  for (const b of MAGIC) writer.writeByte(b);
  writer.writeUint32(input.length);

  // Huffman tree
  serializeTree(tree, writer);

  // Symbol count so decoder knows when to stop
  writer.writeUint32(serialized.length);

  // Encoded payload
  huffmanEncode(serialized, codeTable, writer);

  const compressed = writer.flush();

  const stats: CompressionStats = {
    originalBytes: input.length,
    compressedBytes: compressed.length,
    ratio: input.length / compressed.length,
    spaceSaving: 1 - compressed.length / input.length,
    lzLiterals: lz.literals,
    lzMatches: lz.matches,
    entropyBitsPerSymbol: ent,
    avgCodeLength: avgCodeLen,
    stages: {
      afterLZ: serialized.length,
      afterHuffman: compressed.length,
    },
  };

  return { data: compressed, stats };
}

export function decompress(input: Uint8Array): Uint8Array {
  const reader = new BitReader(input);

  // Verify magic
  for (const expected of MAGIC) {
    const b = reader.readByte();
    if (b !== expected) throw new Error('Invalid bitpack file: bad magic bytes');
  }

  const originalSize = reader.readUint32();
  if (originalSize === 0) return new Uint8Array(0);

  const tree = deserializeTree(reader);
  const symbolCount = reader.readUint32();
  const serialized = huffmanDecode(reader, tree, symbolCount);
  const tokens = deserializeTokens(serialized);
  return lzDecode(tokens, originalSize);
}

export function formatStats(stats: CompressionStats): string {
  const pct = (n: number) => (n * 100).toFixed(1) + '%';
  const kb = (n: number) => n >= 1024 ? (n / 1024).toFixed(2) + ' KB' : n + ' B';

  const lines = [
    '',
    '  compression report',
    '  ' + '─'.repeat(42),
    `  original size      ${kb(stats.originalBytes).padStart(12)}`,
    `  compressed size    ${kb(stats.compressedBytes).padStart(12)}`,
    `  ratio              ${stats.ratio.toFixed(3).padStart(12)}x`,
    `  space saving       ${pct(stats.spaceSaving).padStart(12)}`,
    '  ' + '─'.repeat(42),
    `  lz77 literals      ${String(stats.lzLiterals).padStart(12)}`,
    `  lz77 back-refs     ${String(stats.lzMatches).padStart(12)}`,
    `  after lz77         ${kb(stats.stages.afterLZ).padStart(12)}`,
    `  after huffman      ${kb(stats.stages.afterHuffman).padStart(12)}`,
    '  ' + '─'.repeat(42),
    `  entropy            ${stats.entropyBitsPerSymbol.toFixed(4).padStart(9)} b/sym`,
    `  avg code length    ${stats.avgCodeLength.toFixed(4).padStart(9)} b/sym`,
    '',
  ];
  return lines.join('\n');
}
