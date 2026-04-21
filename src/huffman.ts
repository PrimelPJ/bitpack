// Huffman coding — builds optimal prefix-free codes from symbol frequencies

import { BitWriter, BitReader } from './bitstream.js';

export interface HuffmanNode {
  freq: number;
  symbol?: number;
  left?: HuffmanNode;
  right?: HuffmanNode;
}

export interface CodeTable {
  [symbol: number]: { code: number; length: number };
}

// Build frequency table from input
export function buildFreqTable(data: number[]): Map<number, number> {
  const freq = new Map<number, number>();
  for (const byte of data) {
    freq.set(byte, (freq.get(byte) ?? 0) + 1);
  }
  return freq;
}

// Build Huffman tree using a min-heap (priority queue)
export function buildTree(freq: Map<number, number>): HuffmanNode {
  const nodes: HuffmanNode[] = [];
  for (const [symbol, f] of freq) {
    nodes.push({ freq: f, symbol });
  }
  // Handle edge case: single unique symbol
  if (nodes.length === 1) {
    return { freq: nodes[0].freq, left: nodes[0], right: { freq: 0, symbol: 256 } };
  }

  // Simple insertion-sort based priority queue (fine for 256 symbols)
  const pq = [...nodes].sort((a, b) => a.freq - b.freq);

  while (pq.length > 1) {
    const left = pq.shift()!;
    const right = pq.shift()!;
    const parent: HuffmanNode = { freq: left.freq + right.freq, left, right };
    // Insert in sorted position
    let i = 0;
    while (i < pq.length && pq[i].freq <= parent.freq) i++;
    pq.splice(i, 0, parent);
  }
  return pq[0];
}

// Walk tree to assign codes
export function buildCodeTable(root: HuffmanNode): CodeTable {
  const table: CodeTable = {};
  function walk(node: HuffmanNode, code: number, length: number): void {
    if (node.symbol !== undefined) {
      table[node.symbol] = { code, length };
      return;
    }
    if (node.left) walk(node.left, (code << 1) | 0, length + 1);
    if (node.right) walk(node.right, (code << 1) | 1, length + 1);
  }
  walk(root, 0, 0);
  return table;
}

// Serialize the Huffman tree into the bitstream (canonical form)
export function serializeTree(node: HuffmanNode, writer: BitWriter): void {
  if (node.symbol !== undefined) {
    writer.writeBit(1);
    writer.writeBits(node.symbol, 9); // 9 bits: 0-255 + 256 sentinel
    return;
  }
  writer.writeBit(0);
  if (node.left) serializeTree(node.left, writer);
  if (node.right) serializeTree(node.right, writer);
}

// Deserialize tree from bitstream
export function deserializeTree(reader: BitReader): HuffmanNode {
  const isLeaf = reader.readBit();
  if (isLeaf) {
    const symbol = reader.readBits(9);
    return { freq: 0, symbol };
  }
  const left = deserializeTree(reader);
  const right = deserializeTree(reader);
  return { freq: 0, left, right };
}

// Encode symbols using code table
export function huffmanEncode(symbols: number[], table: CodeTable, writer: BitWriter): void {
  for (const sym of symbols) {
    const entry = table[sym];
    if (!entry) throw new Error(`No code for symbol ${sym}`);
    writer.writeBits(entry.code, entry.length);
  }
}

// Decode n symbols from bitstream using tree
export function huffmanDecode(reader: BitReader, root: HuffmanNode, count: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    let node = root;
    while (node.symbol === undefined) {
      const bit = reader.readBit();
      node = (bit === 0 ? node.left : node.right)!;
    }
    result.push(node.symbol);
  }
  return result;
}

// Compute entropy (theoretical minimum bits/symbol)
export function entropy(freq: Map<number, number>): number {
  const total = [...freq.values()].reduce((a, b) => a + b, 0);
  let h = 0;
  for (const f of freq.values()) {
    const p = f / total;
    if (p > 0) h -= p * Math.log2(p);
  }
  return h;
}
