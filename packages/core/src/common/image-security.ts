export type SafeImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

export function detectImageMimeFromMagicBytes(buf: Uint8Array): SafeImageMime | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF87a / GIF89a: 47 49 46 38 (37|39) 61
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function imageMimeToExtension(mime: SafeImageMime): 'png' | 'jpg' | 'webp' | 'gif' {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
  }
}

export function decodeValidatedImageDataUrl(
  rawDataUrl: string,
  options: { maxBytes: number; allowGif?: boolean },
): { buffer: Buffer; mimeType: SafeImageMime } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    rawDataUrl.trim(),
  );
  if (!match) return null;

  const declaredMime =
    match[1]?.toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1]?.toLowerCase();
  const base64Body = (match[2] ?? '').replace(/\s+/g, '');
  if (!base64Body) return null;

  // Quick pre-decode upper bound check
  const estimatedBytes = Math.ceil((base64Body.length * 3) / 4);
  if (estimatedBytes > options.maxBytes + 64) {
    return null;
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > options.maxBytes) {
    return null;
  }

  const actualMime = detectImageMimeFromMagicBytes(buffer);
  if (!actualMime) return null;
  if (!options.allowGif && actualMime === 'image/gif') return null;
  if (declaredMime && declaredMime !== actualMime) return null;

  return { buffer, mimeType: actualMime };
}
