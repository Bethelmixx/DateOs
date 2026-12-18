import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";
import {
  isCategoryId,
  isSeverityId,
  isValidProblemType,
  type CategoryId,
} from "@/lib/categories";
import { isValidLatLng } from "@/lib/geo";
import { asBoolean, asNumber, toIso } from "@/lib/format";
import { validateImageDataUrl } from "@/lib/image-validation";
import {
  FLAGS_TO_HIDE,
  MAX_FLAGS_PER_HOUR,
  MAX_REPORTS_PER_HOUR,
  MAX_VOTES_PER_HOUR,
  expiresAtFor,
  publicLocation,
  shouldCloseReport,
  statusFromConfirmations,
} from "@/lib/report-logic";
import { ensureProfile, recalculateReputation } from "@/lib/profiles/server";
import type { FlagReason, Report, VoteKind } from "./types";

type ReportRow = {
  id: string;
  user_id: string;
  category: string;
  problem_type: string;
  severity: string;
  description: string;
  lat: unknown;
  lng: unknown;
  confirmation_count: unknown;
  resolved_count: unknown;
  created_at: unknown;
  expires_at: unknown;
  closed_at: unknown;
  hidden_at: unknown;
  has_photo: unknown;
  photo_data?: string | null;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  reputation: unknown;
  my_vote: string | null;
  flag_count: unknown;
  my_flag: string | null;
};

const FLAG_REASONS: FlagReason[] = ["falso", "ofensivo", "spam", "otro"];

function mapReport(row: ReportRow, viewerId: string, includePhoto: boolean): Report {
  const confirmations = asNumber(row.confirmation_count, 0);
  const category = (isCategoryId(row.category) ? row.category : "otros") as CategoryId;
  const vote = row.my_vote === "confirm" || row.my_vote === "resolved" ? row.my_vote : null;
  const isOwner = row.user_id === viewerId;
  // Privacidad: quien no es dueño solo ve la zona aproximada (~100 m).
  const loc = publicLocation(asNumber(row.lat), asNumber(row.lng), isOwner);
  const myFlag = FLAG_REASONS.includes(row.my_flag as FlagReason)
    ? (row.my_flag as FlagReason)
    : null;
  return {
    id: row.id,
    category,
    problemType: row.problem_type,
    severity: isSeverityId(row.severity) ? row.severity : "parcial",
    description: row.description,
    lat: loc.lat,
    lng: loc.lng,
    approximateLocation: loc.approximate,
    hasPhoto: asBoolean(row.has_photo),
    photoData: includePhoto ? (row.photo_data ?? null) : null,
    confirmationCount: confirmations,
    resolvedCount: asNumber(row.resolved_count, 0),
    status: statusFromConfirmations(confirmations),
    createdAt: toIso(row.created_at),
    expiresAt: row.expires_at ? toIso(row.expires_at) : null,
    closedAt: row.closed_at ? toIso(row.closed_at) : null,
    flagCount: asNumber(row.flag_count, 0),
    myFlag,
    author: {
      userId: row.user_id,
      username: row.username ?? "vecino",
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      reputation: asNumber(row.reputation, 3),
    },
    isOwner,
    myVote: vote,
  };
}

async function fetchReport(
  sql: Sql,
  id: string,
  viewerId: string,
): Promise<ReportRow | undefined> {
  const rows = await sql<ReportRow>`
    select r.id, r.user_id, r.category, r.problem_type, r.severity, r.description,
           r.lat, r.lng, r.confirmation_count, r.resolved_count, r.created_at,
           r.expires_at, r.closed_at, r.hidden_at,
           (r.photo_data is not null) as has_photo, r.photo_data,
           p.username, p.display_name, p.avatar_url, p.reputation,
           v.vote as my_vote,
           (select count(*) from report_flags f where f.report_id = r.id) as flag_count,
           (select f.reason from report_flags f
             where f.report_id = r.id and f.user_id = ${viewerId}) as my_flag
    from reports r
    left join profiles p on p.user_id = r.user_id
    left join report_votes v on v.report_id = r.id and v.user_id = ${viewerId}
    where r.id = ${id}
    limit 1
  `;
  return rows[0];
}

async function countLastHour(
  sql: Sql,
  table: "reports" | "report_votes" | "report_flags",
  userId: string,
): Promise<number> {
  // Nombre de tabla fijo de la lista cerrada de arriba, nunca del cliente.
  const rows = await sql.query<{ total: unknown }>(
    `select count(*) as total from ${table}
      where user_id = $1 and created_at > now() - interval '1 hour'`,
    [userId],
  );
  return asNumber(rows[0]?.total, 0);
}

export const listNearbyReports = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: { minLat: number; maxLat: number; minLng: number; maxLng: number }) => {
    if (
      ![input.minLat, input.maxLat, input.minLng, input.maxLng].every((n) => Number.isFinite(n))
    ) {
      throw new Error("Área de mapa inválida");
    }
    return input;
  })
  .handler(async ({ context, data }): Promise<Report[]> => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const rows = await sql<ReportRow>`
      select r.id, r.user_id, r.category, r.problem_type, r.severity, r.description,
             r.lat, r.lng, r.confirmation_count, r.resolved_count, r.created_at,
             r.expires_at, r.closed_at, r.hidden_at,
             (r.photo_data is not null) as has_photo,
             p.username, p.display_name, p.avatar_url, p.reputation,
             v.vote as my_vote,
             (select count(*) from report_flags f where f.report_id = r.id) as flag_count,
             (select f.reason from report_flags f
               where f.report_id = r.id and f.user_id = ${context.userId}) as my_flag
      from reports r
      left join profiles p on p.user_id = r.user_id
      left join report_votes v on v.report_id = r.id and v.user_id = ${context.userId}
      where r.lat between ${data.minLat} and ${data.maxLat}
        and r.lng between ${data.minLng} and ${data.maxLng}
        and r.hidden_at is null
        and r.closed_at is null
        and (r.expires_at is null or r.expires_at > now())
      order by (r.confirmation_count >= 3) desc,
               r.confirmation_count desc,
               r.created_at desc
      limit 500
    `;
    return rows.map((row) => mapReport(row, context.userId, false));
  });

export const getReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (!id || id.length > 80) throw new Error("Reporte inválido");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<Report | null> => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const row = await fetchReport(sql, id, context.userId);
    if (!row) return null;
    // Oculto por denuncias: solo lo sigue viendo su dueño.
    if (row.hidden_at && row.user_id !== context.userId) return null;
    return mapReport(row, context.userId, true);
  });

export const createReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      category: string;
      problemType: string;
      severity: string;
      description: string;
      lat: number;
      lng: number;
      photoData?: string | null;
    }) => {
      if (!isCategoryId(input.category)) throw new Error("Categoría inválida");
      if (!isValidProblemType(input.category, input.problemType)) {
        throw new Error("Tipo de problema inválido");
      }
      if (!isSeverityId(input.severity)) throw new Error("Nivel inválido");
      const description = input.description.trim();
      if (description.length < 4) throw new Error("Describe el problema (mínimo 4 caracteres).");
      if (description.length > 280) throw new Error("La descripción es demasiado larga.");
      if (!isValidLatLng(input.lat, input.lng)) throw new Error("Ubicación inválida");
      const photoData = input.photoData?.trim() ? input.photoData.trim() : null;
      // Firma real de imagen (JPEG/PNG/WebP), no solo el tamaño.
      if (photoData) validateImageDataUrl(photoData);
      return {
        category: input.category,
        problemType: input.problemType,
        severity: input.severity,
        description,
        lat: input.lat,
        lng: input.lng,
        photoData,
      };
    },
  )
  .handler(async ({ context, data }): Promise<Report> => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);

    if ((await countLastHour(sql, "reports", context.userId)) >= MAX_REPORTS_PER_HOUR) {
      throw new Error(
        `Límite alcanzado: máximo ${MAX_REPORTS_PER_HOUR} reportes por hora. Inténtalo más tarde.`,
      );
    }

    // Con BLOB_READ_WRITE_TOKEN la foto va a Vercel Blob y se guarda la URL;
    // sin token queda el data URL validado (fallback documentado).
    const storedPhoto = data.photoData
      ? await (await import("@/lib/storage.server")).storeImage(data.photoData, "reports")
      : null;

    const id = crypto.randomUUID();
    const expiresAt = expiresAtFor(new Date(), data.category);
    await sql`
      insert into reports (
        id, user_id, category, problem_type, severity, description, lat, lng,
        photo_data, expires_at
      ) values (
        ${id}, ${context.userId}, ${data.category}, ${data.problemType}, ${data.severity},
        ${data.description}, ${data.lat}, ${data.lng}, ${storedPhoto}, ${expiresAt.toISOString()}
      )
    `;
    await recalculateReputation(sql, context.userId);
    const row = await fetchReport(sql, id, context.userId);
    if (!row) throw new Error("No se pudo crear el reporte");
    return mapReport(row, context.userId, true);
  });

export const voteOnReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { reportId: string; vote: VoteKind }) => {
    if (!input.reportId || input.reportId.length > 80) throw new Error("Reporte inválido");
    if (input.vote !== "confirm" && input.vote !== "resolved") {
      throw new Error("Voto inválido");
    }
    return input;
  })
  .handler(async ({ context, data }): Promise<Report> => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);

    const existing = await sql<{
      user_id: string;
      closed_at: unknown;
      hidden_at: unknown;
      expires_at: unknown;
    }>`
      select user_id, closed_at, hidden_at, expires_at
      from reports where id = ${data.reportId} limit 1
    `;
    const report = existing[0];
    if (!report) throw new Error("Ese reporte ya no existe.");
    if (report.user_id === context.userId) {
      throw new Error("No puedes verificar tu propio reporte.");
    }
    if (report.hidden_at) throw new Error("Ese reporte está oculto por denuncias.");
    if (report.closed_at) throw new Error("Ese reporte ya se cerró como resuelto.");
    if (report.expires_at && new Date(toIso(report.expires_at)) <= new Date()) {
      throw new Error("Ese reporte ya expiró.");
    }

    if ((await countLastHour(sql, "report_votes", context.userId)) >= MAX_VOTES_PER_HOUR) {
      throw new Error("Demasiados votos en la última hora. Inténtalo más tarde.");
    }

    await sql`
      insert into report_votes (report_id, user_id, vote)
      values (${data.reportId}, ${context.userId}, ${data.vote})
      on conflict (report_id, user_id)
      do update set vote = excluded.vote, created_at = now()
    `;

    const counts = await sql<{ confirmations: unknown; resolved: unknown }>`
      update reports
      set confirmation_count = (
            select count(*) from report_votes
            where report_id = ${data.reportId} and vote = 'confirm'
          ),
          resolved_count = (
            select count(*) from report_votes
            where report_id = ${data.reportId} and vote = 'resolved'
          )
      where id = ${data.reportId}
      returning confirmation_count as confirmations, resolved_count as resolved
    `;

    // Cierre: 3+ votos «ya no ocurre» que superen a las confirmaciones.
    const confirmationCount = asNumber(counts[0]?.confirmations, 0);
    const resolvedCount = asNumber(counts[0]?.resolved, 0);
    if (shouldCloseReport({ confirmationCount, resolvedCount })) {
      await sql`
        update reports set closed_at = now()
        where id = ${data.reportId} and closed_at is null
      `;
    }

    await recalculateReputation(sql, report.user_id);
    const row = await fetchReport(sql, data.reportId, context.userId);
    if (!row) throw new Error("No se pudo actualizar el reporte");
    return mapReport(row, context.userId, true);
  });

export const deleteReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (!id || id.length > 80) throw new Error("Reporte inválido");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<{ deleted: true }> => {
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const rows = await sql<{ user_id: string }>`
      select user_id from reports where id = ${id} limit 1
    `;
    if (!rows[0]) throw new Error("Ese reporte ya no existe.");
    if (rows[0].user_id !== context.userId) {
      throw new Error("Solo puedes borrar tus propios reportes.");
    }
    await sql`delete from reports where id = ${id} and user_id = ${context.userId}`;
    await recalculateReputation(sql, context.userId);
    return { deleted: true };
  });

export const flagReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { reportId: string; reason: FlagReason }) => {
    if (!input.reportId || input.reportId.length > 80) throw new Error("Reporte inválido");
    if (!FLAG_REASONS.includes(input.reason)) throw new Error("Motivo inválido");
    return input;
  })
  .handler(
    async ({
      context,
      data,
    }): Promise<{ flagCount: number; hidden: boolean }> => {
      const sql = await getSql();
      await ensureProfile(sql, context.userId);

      const rows = await sql<{ user_id: string; hidden_at: unknown }>`
        select user_id, hidden_at from reports where id = ${data.reportId} limit 1
      `;
      const report = rows[0];
      if (!report) throw new Error("Ese reporte ya no existe.");
      if (report.user_id === context.userId) {
        throw new Error("No puedes denunciar tu propio reporte; puedes borrarlo.");
      }
      if (report.hidden_at) return { flagCount: FLAGS_TO_HIDE, hidden: true };

      if ((await countLastHour(sql, "report_flags", context.userId)) >= MAX_FLAGS_PER_HOUR) {
        throw new Error("Demasiadas denuncias en la última hora. Inténtalo más tarde.");
      }

      await sql`
        insert into report_flags (report_id, user_id, reason)
        values (${data.reportId}, ${context.userId}, ${data.reason})
        on conflict (report_id, user_id)
        do update set reason = excluded.reason, created_at = now()
      `;

      const countRows = await sql<{ total: unknown }>`
        select count(*) as total from report_flags where report_id = ${data.reportId}
      `;
      const flagCount = asNumber(countRows[0]?.total, 0);
      const hidden = flagCount >= FLAGS_TO_HIDE;
      if (hidden) {
        await sql`
          update reports set hidden_at = now()
          where id = ${data.reportId} and hidden_at is null
        `;
        await recalculateReputation(sql, report.user_id);
      }
      return { flagCount, hidden };
    },
  );
