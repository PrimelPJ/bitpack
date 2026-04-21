// Bit-level I/O — packs bits into bytes manually, no library

export class BitWriter {
  private buf: number[] = [];
  private current = 0;
  private bitPos = 0;

  writeBit(bit: 0 | 1): void {
    this.current = (this.current << 1) | bit;
    this.bitPos++;
    if (this.bitPos === 8) {
      this.buf.push(this.current);
      this.current = 0;
      this.bitPos = 0;
    }
  }

  writeBits(value: number, numBits: number): void {
    for (let i = numBits - 1; i >= 0; i--) {
      this.writeBit(((value >> i) & 1) as 0 | 1);
    }
  }

  writeByte(value: number): void {
    this.writeBits(value & 0xff, 8);
  }

  writeUint16(value: number): void {
    this.writeBits((value >> 8) & 0xff, 8);
    this.writeBits(value & 0xff, 8);
  }

  writeUint32(value: number): void {
    this.writeBits((value >>> 24) & 0xff, 8);
    this.writeBits((value >>> 16) & 0xff, 8);
    this.writeBits((value >>> 8) & 0xff, 8);
    this.writeBits(value & 0xff, 8);
  }

  flush(): Uint8Array {
    if (this.bitPos > 0) {
      this.buf.push(this.current << (8 - this.bitPos));
    }
    return new Uint8Array(this.buf);
  }

  get bitsWritten(): number {
    return this.buf.length * 8 + this.bitPos;
  }
}

export class BitReader {
  private pos = 0;
  private bitPos = 0;
  private current = 0;

  constructor(private data: Uint8Array) {}

  readBit(): 0 | 1 {
    if (this.bitPos === 0) {
      if (this.pos >= this.data.length) throw new Error('BitReader: unexpected end of stream');
      this.current = this.data[this.pos++];
      this.bitPos = 8;
    }
    const bit = (this.current >> (this.bitPos - 1)) & 1;
    this.bitPos--;
    return bit as 0 | 1;
  }

  readBits(numBits: number): number {
    let value = 0;
    for (let i = 0; i < numBits; i++) {
      value = (value << 1) | this.readBit();
    }
    return value;
  }

  readByte(): number { return this.readBits(8); }
  readUint16(): number { return (this.readBits(8) << 8) | this.readBits(8); }
  readUint32(): number {
    return ((this.readBits(8) << 24) | (this.readBits(8) << 16) | (this.readBits(8) << 8) | this.readBits(8)) >>> 0;
  }

  get bytesRead(): number { return this.pos; }
  get atEnd(): boolean { return this.pos >= this.data.length; }
}
