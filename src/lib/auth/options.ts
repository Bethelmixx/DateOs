import { createServerFn } from "@tanstack/react-start";

/**
 * Opciones de ingreso disponibles, detectadas en el servidor.
 * El botón de Google solo se muestra si GOOGLE_CLIENT_ID y
 * GOOGLE_CLIENT_SECRET están configurados.
 */
export const getAuthOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ googleEnabled: boolean }> => {
    const { googleAuthEnabled } = await import("./server");
    return { googleEnabled: googleAuthEnabled };
  },
);
