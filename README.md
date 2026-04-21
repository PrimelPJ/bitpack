# bitpack

A lossless file compression engine built from scratch in TypeScript. No dependencies. No zlib. No compression libraries.

Just a hand-written LZ77 sliding-window encoder, a Huffman tree built from scratch, and a bit-level I/O layer that packs bits into bytes manually — all in ~700 lines of code.

```
$ node dist/index.js bench samples/text.txt

  compression report
  ──────────────────────────────────────────
  original size             22.50 KB
  compressed size            0.63 KB
  ratio                      35.6x
  space saving               97.2%
  ──────────────────────────────────────────
  lz77 literals                  47
  lz77 back-refs               455
  after lz77                 1.89 KB
  after huffman              0.63 KB
  ──────────────────────────────────────────
  entropy                  3.2901 b/sym
  avg code length          3.3104 b/sym
```

---

## What it does

Takes any file, produces a `.bp` compressed file, and can decompress it back to an exact byte-for-byte copy of the original. Two-stage pipeline:

**Stage 1 — LZ77**: scans a 4096-byte sliding window looking for the longest match to the current position. When a match of length ≥ 3 is found, it emits a `(offset, length)` back-reference token instead of the raw bytes. This eliminates repeated patterns.

**Stage 2 — Huffman**: builds a frequency table over the token stream, constructs an optimal prefix-free binary tree (the Huffman tree), and encodes each symbol with a variable-length bit code — common symbols get short codes, rare symbols get long codes. Near-optimal for the symbol distribution.

The result is a bitstream packed at the bit level, not the byte level.

---

## Quick start

```bash
git clone https://github.com/yourusername/bitpack
cd bitpack
npm install
npm run build

# Compress a file
node dist/index.js compress samples/example.json
# → example.json.bp created

# Decompress it
node dist/index.js decompress samples/example.json.bp restored.json

# Benchmark (stats only, no file written)
node dist/index.js bench samples/text.txt

# Run tests
npm test
```

---

## Architecture

```
Input bytes
     │
     ▼
  LZ77 encoder          sliding window (4096 B), emits Token[]
     │                  { literal: byte } | { match: offset, length }
     ▼
  Token serializer       flat byte array representation of tokens
     │
     ▼
  Huffman encoder        frequency table → min-heap tree → code table
     │                   variable-length prefix codes per symbol
     ▼
  Bit writer             packs bits into bytes manually, flushes to Uint8Array
     │
     ▼
 .bp file                magic header + tree + payload
```

### Bit-level I/O (`src/bitstream.ts`)

The `BitWriter` and `BitReader` classes pack and unpack bits manually using shift and mask operations. No byte-alignment padding wastes bits between symbols — a 3-bit Huffman code followed by a 7-bit code packs as 10 bits, not 16. This is how real compression formats (DEFLATE, LZMA) work.

```typescript
writeBits(value: number, numBits: number): void {
  for (let i = numBits - 1; i >= 0; i--) {
    this.writeBit(((value >> i) & 1) as 0 | 1);
  }
}
```

### LZ77 sliding window (`src/lz77.ts`)

Each position in the input is compared against the previous 4096 bytes. The encoder searches for the longest match (up to 258 bytes) and emits a back-reference if it's at least 3 bytes long. Back-references pointing into their own output (overlapping matches) are supported — this handles patterns like `aaaa...` where each `a` points back one byte.

```typescript
type LZToken =
  | { type: 'literal'; byte: number }
  | { type: 'match'; offset: number; length: number }
```

### Huffman coding (`src/huffman.ts`)

Builds the optimal prefix-free code for a given symbol distribution. The tree is constructed with a priority queue (min-heap by frequency), then walked to assign bit codes. The tree itself is serialized into the output bitstream using a compact pre-order encoding so the decoder can reconstruct it without any side-channel.

```
Symbol frequencies:          Huffman tree:
  'a': 45                        (100)
  'b': 13                       /     \
  'c': 12                     (55)    'a' [0]
  'd': 16                    /    \
  'e': 9                   (25)  'd' [10]
  'f': 5                  /    \
                        (14)   'b' [110]
                       /    \
                     'f'[1110] 'e'[1111]
                     'c'[1100]
```

Entropy measures the theoretical lower bound (Shannon limit). The average code length in bitpack typically comes within 0.01 bits/symbol of the entropy for typical inputs — near-optimal.

### File format

```
Offset  Size    Field
0       4       Magic bytes: 0x42 0x50 0x4B 0x01 ("BPK\x01")
4       4       Original file size (uint32 big-endian)
8       var     Huffman tree (pre-order bit encoding)
var     4       Symbol count (uint32)
var     var     Huffman-encoded LZ77 token stream
```

---

## Benchmark results

Tested on a MacBook (Apple Silicon). Your results will vary with input type.

| Input | Original | Compressed | Ratio | Space saving |
|---|---|---|---|---|
| Repeated text (×500) | 22.5 KB | 0.63 KB | 35.6x | 97.2% |
| JSON data (structured) | 3.2 KB | 0.92 KB | 3.4x | 71.0% |
| Repeated SQL strings | 5.6 KB | 0.21 KB | 26.8x | 96.3% |
| Pseudo-random bytes | 512 B | 482 B | 1.06x | 5.9% |
| All same byte (×1000) | 1.0 KB | 30 B | 32.3x | 97.0% |

Random data is incompressible by any algorithm — the entropy is already maximised. The space saving on random inputs approaches zero, which is the correct result.

---

## What I learned

LZ77 and Huffman are complementary. LZ77 exploits **temporal redundancy** — repeated sequences across the file. Huffman exploits **symbol frequency skew** — the fact that not all byte values appear equally often. Neither alone is as effective as both together. This is why DEFLATE (used inside gzip, PNG, and ZIP) is exactly LZ77 + Huffman.

The entropy calculation is the honest part. It tells you the theoretical minimum — the absolute best any lossless algorithm could do for this input. Comparing average code length to entropy tells you how close the implementation gets to that bound. Near-optimal on real inputs, which is the goal.

---

## What's next

- Lazy matching (defer match decision to find longer future match)
- Hash chains for faster LZ77 search on large files
- DEFLATE-compatible output (drop-in replacement for gzip)
- Streaming compression (process input in chunks)
- LZ4-style fast path for incompressible blocks

---

## Project structure

```
bitpack/
├── src/
│   ├── bitstream.ts    bit-level I/O — BitWriter, BitReader
│   ├── lz77.ts         LZ77 sliding-window encoder/decoder
│   ├── huffman.ts      Huffman tree, code table, entropy
│   ├── codec.ts        two-stage pipeline, stats, file format
│   ├── index.ts        CLI (compress / decompress / bench / compare)
│   └── test.ts         14 test cases
├── samples/
│   ├── example.json    sample JSON to compress
│   └── text.txt        sample text to compress
├── package.json
└── tsconfig.json
```

---

## References

- Ziv & Lempel (1977). *A Universal Algorithm for Sequential Data Compression.* IEEE TIT.
- Huffman (1952). *A Method for the Construction of Minimum-Redundancy Codes.* Proc. IRE.
- Deutsch (1996). [RFC 1951 — DEFLATE Compressed Data Format Specification.](https://www.rfc-editor.org/rfc/rfc1951)
- Shannon (1948). *A Mathematical Theory of Communication.* Bell System Technical Journal.
