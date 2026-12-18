/**
 * Validación estricta de imágenes en data URL (servidor y cliente).
 * Solo JPEG, PNG o WebP, comprobando la firma real de los bytes, no solo
 * el tipo declarado. Así nadie puede subir otro contenido disfrazado.
 */

export const MAX_IMAGE_DATA_URL_LENGTH = 380_000;

export type ImageKind = "jpeg" | "png" | "webp";

const MIME_BY_KIND: Record<ImageKind, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const EXT_BY_KIND: Record<ImageKind, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

function decodeBase64Head(base64: string, maxBytes = 16): number[] {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of base64) {
    if (char === "=") break;
    const value = alphabet.indexOf(char);
    if (value === -1) throw new Error("La imagen no es válida.");
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      if (bytes.length >= maxBytes) break;
    }
  }
  return bytes;
}

export function detectImageKind(bytes: number[]): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return "webp";
  }
  return null;
}

export type ValidatedImage = {
  dataUrl: string;
  kind: ImageKind;
  mime: string;
  extension: string;
  base64: string;
};

export function validateImageDataUrl(
  value: string,
  maxLength = MAX_IMAGE_DATA_URL_LENGTH,
): ValidatedImage {
  if (value.length > maxLength) {
    throw new Error("La foto es demasiado pesada.");
  }
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
    value.trim(),
  );
  if (!match) {
    throw new Error("La foto debe ser una imagen JPEG, PNG o WebP.");
  }
  const [, declaredMime, base64] = match;
  const kind = detectImageKind(decodeBase64Head(base64));
  if (!kind || MIME_BY_KIND[kind] !== declaredMime) {
    throw new Error("La foto no es una imagen válida.");
  }
  return {
    dataUrl: value.trim(),
    kind,
    mime: declaredMime,
    extension: EXT_BY_KIND[kind],
    base64,
  };
}
