import * as fs from 'fs';
import * as path from 'path';
import { compress, decompress, formatStats } from './codec.js';

export { compress, decompress, formatStats } from './codec.js';
export type { CompressionStats, CompressResult } from './codec.js';

// CLI
const args = process.argv.slice(2);
const cmd = args[0];

function printUsage(): void {
  console.log(`
  bitpack — lossless compression engine built from scratch
  LZ77 sliding-window + Huffman coding. Zero dependencies.

  usage:
    bitpack compress <input> [output]     compress a file (.bp extension)
    bitpack decompress <input> [output]   decompress a .bp file
    bitpack bench <input>                 show compression stats only
    bitpack compare <input>               compare vs gzip

  examples:
    node dist/index.js compress data.json
    node dist/index.js decompress data.json.bp data_out.json
    node dist/index.js bench README.md
  `);
}

if (!cmd || cmd === '--help' || cmd === '-h') {
  printUsage();
  process.exit(0);
}

if (cmd === 'compress') {
  const inputPath = args[1];
  if (!inputPath) { console.error('Error: input file required'); process.exit(1); }
  const outputPath = args[2] ?? inputPath + '.bp';
  const input = new Uint8Array(fs.readFileSync(inputPath));
  const { data, stats } = compress(input);
  fs.writeFileSync(outputPath, data);
  console.log(formatStats(stats));
  console.log(`  written to ${outputPath}`);
  console.log();
}

else if (cmd === 'decompress') {
  const inputPath = args[1];
  if (!inputPath) { console.error('Error: input file required'); process.exit(1); }
  const ext = path.extname(inputPath);
  const defaultOut = ext === '.bp' ? inputPath.slice(0, -3) + '.out' : inputPath + '.out';
  const outputPath = args[2] ?? defaultOut;
  const input = new Uint8Array(fs.readFileSync(inputPath));
  const output = decompress(input);
  fs.writeFileSync(outputPath, output);
  console.log(`\n  decompressed ${input.length} B → ${output.length} B`);
  console.log(`  written to ${outputPath}\n`);
}

else if (cmd === 'bench') {
  const inputPath = args[1];
  if (!inputPath) { console.error('Error: input file required'); process.exit(1); }
  const input = new Uint8Array(fs.readFileSync(inputPath));
  const t0 = performance.now();
  const { stats } = compress(input);
  const t1 = performance.now();
  console.log(formatStats(stats));
  console.log(`  compression time   ${(t1 - t0).toFixed(1).padStart(10)} ms\n`);
}

else if (cmd === 'compare') {
  const inputPath = args[1];
  if (!inputPath) { console.error('Error: input file required'); process.exit(1); }
  const input = new Uint8Array(fs.readFileSync(inputPath));
  const { data, stats } = compress(input);

  // Try gzip for comparison
  let gzipSize: number | null = null;
  try {
    const { gzipSync } = await import('zlib');
    const gz = gzipSync(Buffer.from(input));
    gzipSize = gz.length;
  } catch { /* zlib not available */ }

  console.log(formatStats(stats));
  if (gzipSize !== null) {
    const gzRatio = input.length / gzipSize;
    const bpRatio = input.length / data.length;
    console.log(`  gzip size          ${gzipSize >= 1024 ? (gzipSize/1024).toFixed(2)+' KB' : gzipSize+' B'}`);
    console.log(`  gzip ratio         ${gzRatio.toFixed(3)}x`);
    console.log(`  bitpack vs gzip    ${bpRatio >= gzRatio ? '+' : ''}${((bpRatio - gzRatio) / gzRatio * 100).toFixed(1)}%`);
    console.log();
  }
}

else {
  console.error(`Unknown command: ${cmd}`);
  printUsage();
  process.exit(1);
}
