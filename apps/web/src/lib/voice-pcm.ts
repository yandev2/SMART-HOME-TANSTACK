export interface PcmConversionResult {
  readonly float32: Float32Array<ArrayBuffer> | null;
  readonly nextCarryover: number | null;
}

/**
 * Mengonversi potongan byte PCM 16-bit signed little-endian (`audio/l16`) menjadi Float32Array
 * sambil menjaga byte ganjil tersisa (`carryover`) di perbatasan chunk stream HTTP.
 */
export function consumePcm16Chunks(
  chunk: Uint8Array,
  carryoverByte: number | null,
): PcmConversionResult {
  if (chunk.byteLength === 0) {
    return { float32: null, nextCarryover: carryoverByte };
  }

  let working: Uint8Array;
  if (carryoverByte !== null) {
    working = new Uint8Array(chunk.byteLength + 1);
    working[0] = carryoverByte;
    working.set(chunk, 1);
  } else {
    working = chunk;
  }

  const hasTrailingByte = working.byteLength % 2 !== 0;
  const nextCarryover = hasTrailingByte ? (working[working.byteLength - 1] ?? null) : null;
  const evenByteLength = hasTrailingByte ? working.byteLength - 1 : working.byteLength;

  if (evenByteLength < 2) {
    return { float32: null, nextCarryover };
  }

  const sampleCount = evenByteLength / 2;
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * Float32Array.BYTES_PER_ELEMENT));
  const view = new DataView(working.buffer, working.byteOffset, evenByteLength);

  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }

  return { float32, nextCarryover };
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function concatUint8Chunks(chunks: readonly Uint8Array[]): ArrayBuffer {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.byteLength;
  }
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer;
}

