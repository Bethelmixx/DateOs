import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clusterByGrid,
  computeReputation,
  expiresAtFor,
  isExpired,
  publicLocation,
  roundPublicCoordinate,
  shouldCloseReport,
  statusFromConfirmations,
} from "./report-logic.ts";
import { validateImageDataUrl } from "./image-validation.ts";

describe("statusFromConfirmations", () => {
  it("es rojo sin confirmaciones, amarillo con 1-2 y verde con 3+", () => {
    assert.equal(statusFromConfirmations(0), "unconfirmed");
    assert.equal(statusFromConfirmations(1), "pending");
    assert.equal(statusFromConfirmations(2), "pending");
    assert.equal(statusFromConfirmations(3), "confirmed");
    assert.equal(statusFromConfirmations(25), "confirmed");
  });
});

describe("expiración por categoría", () => {
  const created = new Date("2026-12-18T00:00:00.000Z");

  it("tráfico dura 6 h y seguridad 12 h", () => {
    assert.equal(
      expiresAtFor(created, "trafico").toISOString(),
      "2026-12-18T06:00:00.000Z",
    );
    assert.equal(
      expiresAtFor(created, "seguridad").toISOString(),
      "2026-12-18T12:00:00.000Z",
    );
  });

  it("electricidad, agua y telecom duran 48 h; aseo y otros 72 h", () => {
    for (const category of ["electricidad", "agua", "telecom"]) {
      assert.equal(
        expiresAtFor(created, category).toISOString(),
        "2026-12-20T00:00:00.000Z",
      );
    }
    for (const category of ["aseo", "otros"]) {
      assert.equal(
        expiresAtFor(created, category).toISOString(),
        "2026-12-21T00:00:00.000Z",
      );
    }
  });

  it("isExpired respeta la fecha guardada si existe", () => {
    const now = new Date("2026-12-18T07:00:00.000Z");
    assert.equal(isExpired(created, "trafico", now), true);
    assert.equal(isExpired(created, "agua", now), false);
    assert.equal(
      isExpired(created, "agua", now, new Date("2026-12-18T06:00:00.000Z")),
      true,
    );
  });
});

describe("shouldCloseReport", () => {
  it("cierra con 3+ votos de resuelto que superen confirmaciones", () => {
    assert.equal(shouldCloseReport({ confirmationCount: 0, resolvedCount: 3 }), true);
    assert.equal(shouldCloseReport({ confirmationCount: 2, resolvedCount: 3 }), true);
    assert.equal(shouldCloseReport({ confirmationCount: 3, resolvedCount: 3 }), false);
    assert.equal(shouldCloseReport({ confirmationCount: 10, resolvedCount: 4 }), false);
    assert.equal(shouldCloseReport({ confirmationCount: 0, resolvedCount: 2 }), false);
  });
});

describe("computeReputation", () => {
  it("parte de 3.0 neutral sin actividad", () => {
    assert.equal(
      computeReputation({
        confirmationsReceived: 0,
        confirmedReports: 0,
        hiddenReports: 0,
        unconfirmedResolvedReports: 0,
      }),
      3,
    );
  });

  it("sube con confirmaciones y reportes verificados, con tope 5", () => {
    const value = computeReputation({
      confirmationsReceived: 10,
      confirmedReports: 2,
      hiddenReports: 0,
      unconfirmedResolvedReports: 0,
    });
    assert.ok(value > 3 && value <= 5);
    assert.equal(
      computeReputation({
        confirmationsReceived: 10000,
        confirmedReports: 1000,
        hiddenReports: 0,
        unconfirmedResolvedReports: 0,
      }),
      5,
    );
  });

  it("baja fuerte con reportes ocultos y nunca pasa de 0", () => {
    const value = computeReputation({
      confirmationsReceived: 0,
      confirmedReports: 0,
      hiddenReports: 2,
      unconfirmedResolvedReports: 0,
    });
    assert.equal(value, 2);
    assert.equal(
      computeReputation({
        confirmationsReceived: 0,
        confirmedReports: 0,
        hiddenReports: 100,
        unconfirmedResolvedReports: 100,
      }),
      0,
    );
  });
});

describe("privacidad de coordenadas", () => {
  it("redondea a 3 decimales (~100 m) para no propietarios", () => {
    assert.equal(roundPublicCoordinate(10.480612), 10.481);
    assert.equal(roundPublicCoordinate(-66.903612), -66.904);
    assert.deepEqual(publicLocation(10.480612, -66.903612, false), {
      lat: 10.481,
      lng: -66.904,
      approximate: true,
    });
  });

  it("el dueño ve su punto exacto", () => {
    assert.deepEqual(publicLocation(10.480612, -66.903612, true), {
      lat: 10.480612,
      lng: -66.903612,
      approximate: false,
    });
  });
});

describe("clusterByGrid", () => {
  const reports = [
    { id: "a", lat: 10.4806, lng: -66.9036 },
    { id: "b", lat: 10.4811, lng: -66.9041 },
    { id: "c", lat: 8.2753, lng: -62.7113 },
  ];

  it("agrupa pines cercanos a zoom bajo y separa los lejanos", () => {
    const clusters = clusterByGrid(reports, 12);
    assert.equal(clusters.length, 2);
    assert.ok(clusters.some((c) => c.items.length === 2));
  });

  it("no agrupa a zoom alto", () => {
    assert.equal(clusterByGrid(reports, 17).length, 3);
  });
});

describe("validateImageDataUrl", () => {
  // JPEG mínimo: firma FFD8FF + relleno.
  const jpeg = `data:image/jpeg;base64,${Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46,
  ]).toString("base64")}`;
  const png = `data:image/png;base64,${Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
  ]).toString("base64")}`;

  it("acepta JPEG y PNG reales", () => {
    assert.equal(validateImageDataUrl(jpeg).kind, "jpeg");
    assert.equal(validateImageDataUrl(png).kind, "png");
  });

  it("rechaza tipo declarado que no coincide con la firma", () => {
    assert.throws(() => validateImageDataUrl(jpeg.replace("image/jpeg", "image/png")));
  });

  it("rechaza contenido que no es imagen y data URLs enormes", () => {
    const fake = `data:image/jpeg;base64,${Buffer.from("hola mundo").toString("base64")}`;
    assert.throws(() => validateImageDataUrl(fake));
    assert.throws(() => validateImageDataUrl(jpeg, 10));
    assert.throws(() => validateImageDataUrl("https://example.com/foto.jpg"));
  });
});
