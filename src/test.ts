import { compress, decompress } from './codec.js';

let passed = 0, failed = 0;

function test(name: string, fn: () => void): void {
  try { fn(); console.log(`  PASS  ${name}`); passed++; }
  catch(e: unknown) { console.log(`  FAIL  ${name}: ${(e as Error).message}`); failed++; }
}

function assert(condition: boolean, msg: string): void {
  if (!condition) throw new Error(msg);
}

function roundtrip(label: string, input: Uint8Array): void {
  test(label, () => {
    const { data, stats } = compress(input);
    const restored = decompress(data);
    assert(restored.length === input.length, `length mismatch: ${restored.length} != ${input.length}`);
    for (let i = 0; i < input.length; i++) {
      if (restored[i] !== input[i]) throw new Error(`byte mismatch at ${i}: ${restored[i]} != ${input[i]}`);
    }
    const ratio = stats.ratio.toFixed(2);
    console.log(`        ${input.length} B → ${data.length} B (${ratio}x)`);
  });
}

console.log('\nRunning bitpack test suite...\n');

// Basic roundtrip
roundtrip('empty input', new Uint8Array(0));
roundtrip('single byte', new Uint8Array([0x42]));
roundtrip('all same bytes', new Uint8Array(1000).fill(0xAA));
roundtrip('sequential bytes', new Uint8Array(256).map((_, i) => i));

// Text-like data
const text = 'the quick brown fox jumps over the lazy dog. the quick brown fox jumps over the lazy dog again and again.';
roundtrip('repeated english text', new TextEncoder().encode(text));

// JSON-like
const json = JSON.stringify({ users: Array.from({length:50}, (_,i) => ({ id:i, name:`user_${i}`, email:`user${i}@example.com`, age: 20+i%40 })) });
roundtrip('JSON data', new TextEncoder().encode(json));

// Highly repetitive (should compress well)
const repetitive = new TextEncoder().encode('abcabc'.repeat(500));
roundtrip('highly repetitive', repetitive);

// Random-ish data (hard to compress)
const pseudoRandom = new Uint8Array(512).map((_, i) => (i * 37 + 13 * i * i + 7) % 256);
roundtrip('pseudo-random bytes', pseudoRandom);

// Long string with patterns
const patterns = new TextEncoder().encode(('SELECT * FROM users WHERE age > 18 AND city = "Toronto"; ').repeat(100));
roundtrip('repeated SQL strings', patterns);

// Binary with repetition
const binary = new Uint8Array(2048).map((_, i) => i % 16 === 0 ? 0xFF : i % 8);
roundtrip('structured binary', binary);

// Larger text file simulation
const loremBase = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ';
const lorem = new TextEncoder().encode(loremBase.repeat(80));
roundtrip('lorem ipsum x80', lorem);

// Test stats are reasonable
test('compression stats accuracy', () => {
  const input = new TextEncoder().encode('hello world '.repeat(200));
  const { stats } = compress(input);
  assert(stats.originalBytes === input.length, 'original size wrong');
  assert(stats.compressedBytes > 0, 'compressed size zero');
  assert(stats.ratio > 0, 'ratio zero');
  assert(stats.lzLiterals >= 0, 'negative literals');
  assert(stats.lzMatches >= 0, 'negative matches');
  assert(stats.entropyBitsPerSymbol >= 0, 'negative entropy');
  assert(stats.avgCodeLength >= 0, 'negative code length');
});

test('compressed output has correct magic bytes', () => {
  const input = new TextEncoder().encode('test data');
  const { data } = compress(input);
  assert(data[0] === 0x42 && data[1] === 0x50 && data[2] === 0x4b && data[3] === 0x01, 'bad magic');
});

test('high repetition achieves > 2x compression', () => {
  const input = new TextEncoder().encode('aaaa'.repeat(1000));
  const { stats } = compress(input);
  assert(stats.ratio > 2, `ratio ${stats.ratio.toFixed(2)} not > 2x`);
});

console.log(`\n  ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
