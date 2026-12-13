import { describe, expect, it } from 'vitest';
import { concatUint8Chunks, consumePcm16Chunks } from './voice-pcm';

describe('voice-pcm helpers', () => {
  it('mengonversi PCM 16-bit little-endian genap tanpa carryover', () => {
    // 2 sample: 0 (0x00, 0x00) dan 16384 (0x00, 0x40 => 0.5)
    const chunk = new Uint8Array([0x00, 0x00, 0x00, 0x40]);
    const res = consumePcm16Chunks(chunk, null);

    expect(res.nextCarryover).toBeNull();
    expect(res.float32).not.toBeNull();
    expect(res.float32).toHaveLength(2);
    expect(res.float32?.[0]).toBeCloseTo(0, 5);
    expect(res.float32?.[1]).toBeCloseTo(0.5, 5);
  });

  it('menyimpan byte ganjil sebagai carryover dan menggabungkannya dengan chunk berikutnya', () => {
    // Sample target: [-16384 => 0x00, 0xC0] dan [32767 => 0xFF, 0x7F]
    const chunk1 = new Uint8Array([0x00, 0xc0, 0xff]);
    const step1 = consumePcm16Chunks(chunk1, null);

    expect(step1.float32).toHaveLength(1);
    expect(step1.float32?.[0]).toBeCloseTo(-0.5, 5);
    expect(step1.nextCarryover).toBe(0xff);

    const step2 = consumePcm16Chunks(new Uint8Array([0x7f]), step1.nextCarryover);
    expect(step2.nextCarryover).toBeNull();
    expect(step2.float32).toHaveLength(1);
    expect(step2.float32?.[0]).toBeCloseTo(32767 / 32768, 5);
  });

  it('aman untuk Uint8Array dengan byteOffset ganjil di buffer bersama', () => {
    const backing = new Uint8Array([0xaa, 0x00, 0x40, 0xbb]);
    const oddSubarray = backing.subarray(1, 3); // byteOffset === 1 (ganjil)
    expect(oddSubarray.byteOffset).toBe(1);

    const res = consumePcm16Chunks(oddSubarray, null);
    expect(res.nextCarryover).toBeNull();
    expect(res.float32).toHaveLength(1);
    expect(res.float32?.[0]).toBeCloseTo(0.5, 5);
  });

  it('menggabungkan beberapa chunk biner dengan benar', () => {
    const merged = new Uint8Array(
      concatUint8Chunks([new Uint8Array([1, 2]), new Uint8Array([3]), new Uint8Array([4, 5])]),
    );
    expect(Array.from(merged)).toEqual([1, 2, 3, 4, 5]);
  });
});
