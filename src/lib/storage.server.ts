import { validateImageDataUrl } from "./image-validation";

/**
 * Guarda una imagen validada y devuelve lo que se persiste en la base:
 * - Si existe BLOB_READ_WRITE_TOKEN (Vercel Blob), sube el archivo y
 *   devuelve su URL pública. Es la opción recomendada en producción.
 * - Si no, devuelve el data URL ya validado (fallback para desarrollo y
 *   despliegues sin Blob; funciona, pero la foto vive dentro de Postgres).
 */
export async function storeImage(
  dataUrl: string,
  folder: "reports" | "avatars",
): Promise<string> {
  const image = validateImageDataUrl(dataUrl);
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) return image.dataUrl;

  const { put } = await import("@vercel/blob");
  const bytes = Buffer.from(image.base64, "base64");
  const pathname = `${folder}/${crypto.randomUUID()}.${image.extension}`;
  const blob = await put(pathname, bytes, {
    access: "public",
    contentType: image.mime,
    token,
  });
  return blob.url;
}

/**
 * Valida el valor de avatar que llega del cliente: data URL de imagen real
 * (se sube a Blob si hay token), URL https corta (p. ej. la foto de Google)
 * o null para quitarla. Cualquier otra cosa se rechaza.
 */
export async function storeAvatar(
  value: string | null,
): Promise<string | null> {
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:")) return storeImage(trimmed, "avatars");
  if (/^https:\/\/[^\s]{1,2048}$/.test(trimmed)) return trimmed;
  throw new Error("La foto de perfil no es válida.");
}
