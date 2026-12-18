import type { CategoryId, StatusId } from "./categories.ts";

/** Confirmaciones independientes necesarias para pasar a verde. */
export const CONFIRMATIONS_FOR_GREEN = 3;

/** Votos «ya no ocurre» mínimos para cerrar un reporte. */
export const RESOLVED_VOTES_TO_CLOSE = 3;

/** Denuncias de personas distintas que ocultan un reporte. */
export const FLAGS_TO_HIDE = 3;

/** Límites anti-spam por usuario y hora (validados en el servidor). */
export const MAX_REPORTS_PER_HOUR = 5;
export const MAX_VOTES_PER_HOUR = 30;
export const MAX_FLAGS_PER_HOUR = 10;

/** Vida útil de un reporte según su categoría, en horas. */
export const EXPIRY_HOURS: Record<CategoryId, number> = {
  trafico: 6,
  seguridad: 12,
  electricidad: 48,
  agua: 48,
  telecom: 48,
  aseo: 72,
  otros: 72,
};

export function statusFromConfirmations(count: number): StatusId {
  if (count >= CONFIRMATIONS_FOR_GREEN) return "confirmed";
  if (count >= 1) return "pending";
  return "unconfirmed";
}

export function expiryHoursFor(category: string): number {
  return EXPIRY_HOURS[category as CategoryId] ?? EXPIRY_HOURS.otros;
}

export function expiresAtFor(createdAt: Date, category: string): Date {
  return new Date(createdAt.getTime() + expiryHoursFor(category) * 3_600_000);
}

export function isExpired(
  createdAt: Date,
  category: string,
  now: Date = new Date(),
  expiresAt?: Date | null,
): boolean {
  const limit = expiresAt ?? expiresAtFor(createdAt, category);
  return now.getTime() >= limit.getTime();
}

/**
 * Cierre por resolución: hacen falta al menos 3 votos «ya no ocurre» y que
 * superen a las confirmaciones. Así un reporte muy confirmado no se cierra
 * con unos pocos votos, y uno sin confirmar se cierra rápido cuando la
 * comunidad dice que ya pasó.
 */
export function shouldCloseReport(input: {
  confirmationCount: number;
  resolvedCount: number;
}): boolean {
  return (
    input.resolvedCount >= RESOLVED_VOTES_TO_CLOSE &&
    input.resolvedCount > input.confirmationCount
  );
}

export type ReputationInput = {
  /** Confirmaciones recibidas en todos sus reportes. */
  confirmationsReceived: number;
  /** Reportes que llegaron a verde (3+ confirmaciones). */
  confirmedReports: number;
  /** Reportes ocultos por denuncias de la comunidad. */
  hiddenReports: number;
  /** Reportes cerrados como resueltos sin haber llegado a verde. */
  unconfirmedResolvedReports: number;
};

/**
 * Reputación 0–5. Parte de 3.0 (neutral), sube con confirmaciones y
 * reportes verificados, y baja fuerte con reportes ocultos por denuncias.
 */
export function computeReputation(input: ReputationInput): number {
  const confirmations = Math.max(0, input.confirmationsReceived);
  const confirmed = Math.max(0, input.confirmedReports);
  const hidden = Math.max(0, input.hiddenReports);
  const unconfirmedResolved = Math.max(0, input.unconfirmedResolvedReports);
  const raw =
    3 +
    Math.min(1.4, confirmations * 0.08) +
    Math.min(0.6, confirmed * 0.15) -
    hidden * 0.5 -
    Math.min(0.5, unconfirmedResolved * 0.1);
  const clamped = Math.min(5, Math.max(0, raw));
  return Math.round(clamped * 100) / 100;
}

/**
 * Redondea una coordenada pública a 3 decimales (~111 m en latitud), para
 * mostrar una zona aproximada y no el punto exacto de quien reporta.
 */
export function roundPublicCoordinate(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function publicLocation(
  lat: number,
  lng: number,
  isOwner: boolean,
): { lat: number; lng: number; approximate: boolean } {
  if (isOwner) return { lat, lng, approximate: false };
  return {
    lat: roundPublicCoordinate(lat),
    lng: roundPublicCoordinate(lng),
    approximate: true,
  };
}

export type Cluster<T> = {
  id: string;
  lat: number;
  lng: number;
  items: T[];
};

/** Tamaño de celda (grados) para agrupar pines según el zoom del mapa. */
export function clusterCellDegrees(zoom: number): number {
  if (zoom >= 17) return 0;
  return 0.02 / 2 ** Math.max(0, zoom - 12);
}

/**
 * Agrupación simple por rejilla: los reportes que caen en la misma celda se
 * muestran como un solo pin con contador. A zoom alto (>=17) no agrupa.
 */
export function clusterByGrid<T extends { id: string; lat: number; lng: number }>(
  items: T[],
  zoom: number,
): Cluster<T>[] {
  const cell = clusterCellDegrees(zoom);
  if (cell === 0) {
    return items.map((item) => ({
      id: item.id,
      lat: item.lat,
      lng: item.lng,
      items: [item],
    }));
  }
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = `${Math.floor(item.lat / cell)}:${Math.floor(item.lng / cell)}`;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.entries()].map(([key, group]) => ({
    id: group.length === 1 ? group[0].id : `cluster:${key}`,
    lat: group.reduce((sum, i) => sum + i.lat, 0) / group.length,
    lng: group.reduce((sum, i) => sum + i.lng, 0) / group.length,
    items: group,
  }));
}
