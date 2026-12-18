import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "./middleware";
import {
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  usernameToEmail,
} from "./credentials";

/**
 * Código de recuperación para cuentas de usuario + contraseña.
 * Como esas cuentas usan un correo interno inventado, no hay correo real
 * para restablecer la clave: al crear la cuenta (o desde el perfil) se
 * genera un código que se muestra UNA sola vez y del que solo se guarda
 * el hash SHA-256. Con usuario + código se puede poner una clave nueva;
 * el código se quema al usarse y tras 5 intentos fallidos.
 */

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const MAX_ATTEMPTS = 5;

function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function hashCode(normalized: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(normalized).digest("hex");
}

export const createRecoveryCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ code: string }> => {
    const { getSql } = await import("@/lib/db");
    const { randomBytes } = await import("node:crypto");
    const sql = await getSql();

    const chars = [...randomBytes(12)].map(
      (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length],
    );
    const normalized = chars.join("");
    const code = `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}-${normalized.slice(8, 12)}`;
    const codeHash = await hashCode(normalized);

    await sql`
      insert into recovery_codes (user_id, code_hash, attempts, created_at, last_attempt_at)
      values (${context.userId}, ${codeHash}, 0, now(), null)
      on conflict (user_id)
      do update set code_hash = excluded.code_hash,
                    attempts = 0,
                    created_at = now(),
                    last_attempt_at = null
    `;
    return { code };
  });

export const recoverAccount = createServerFn({ method: "POST" })
  .validator((input: { username: string; code: string; newPassword: string }) => {
    const username = normalizeUsername(input.username);
    if (!isValidUsername(username)) throw new Error("Usuario inválido.");
    if (normalizeCode(input.code).length !== 12) {
      throw new Error("El código de recuperación no es válido.");
    }
    if (!isValidPassword(input.newPassword)) {
      throw new Error("La contraseña nueva debe tener al menos 8 caracteres.");
    }
    return { username, code: normalizeCode(input.code), newPassword: input.newPassword };
  })
  .handler(async ({ data }): Promise<{ recovered: true }> => {
    const { getSql } = await import("@/lib/db");
    const { timingSafeEqual } = await import("node:crypto");
    const sql = await getSql();
    const genericError = new Error(
      "Usuario o código incorrectos. Revisa el código que guardaste al crear la cuenta.",
    );

    const users = await sql<{ id: string }>`
      select id from "user" where email = ${usernameToEmail(data.username)} limit 1
    `;
    const userId = users[0]?.id;
    if (!userId) throw genericError;

    const codes = await sql<{ code_hash: string; attempts: unknown }>`
      select code_hash, attempts from recovery_codes where user_id = ${userId} limit 1
    `;
    const stored = codes[0];
    if (!stored) throw genericError;
    if (Number(stored.attempts) >= MAX_ATTEMPTS) {
      throw new Error(
        "Este código se bloqueó por demasiados intentos. Entra con Google o crea otra cuenta.",
      );
    }

    const candidateHash = await hashCode(data.code);
    const matches = timingSafeEqual(
      Buffer.from(candidateHash, "hex"),
      Buffer.from(stored.code_hash, "hex"),
    );
    if (!matches) {
      await sql`
        update recovery_codes
        set attempts = attempts + 1, last_attempt_at = now()
        where user_id = ${userId}
      `;
      throw genericError;
    }

    const { hashPassword } = await import("better-auth/crypto");
    const passwordHash = await hashPassword(data.newPassword);
    const updated = await sql<{ id: string }>`
      update "account"
      set password = ${passwordHash}, "updatedAt" = now()
      where "userId" = ${userId} and password is not null
      returning id
    `;
    if (!updated[0]) throw genericError;

    // El código se quema y se cierran las sesiones abiertas.
    await sql`delete from recovery_codes where user_id = ${userId}`;
    await sql`delete from "session" where "userId" = ${userId}`;
    return { recovered: true };
  });
