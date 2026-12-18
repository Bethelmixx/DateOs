import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AssistiveFab } from "@/components/chrome/assistive-fab";
import { StatusLegend } from "@/components/chrome/status-legend";
import { CreateReportSheet } from "@/components/reports/create-report-sheet";
import { FiltersSheet } from "@/components/reports/filters-sheet";
import { ReportDetailSheet } from "@/components/reports/report-detail-sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppStore } from "@/lib/app-store";
import {
  VENEZUELA_CITIES,
  findCity,
  padBounds,
  type BoundingBox,
  type LatLng,
} from "@/lib/geo";
import { listNearbyReports } from "@/lib/reports/server";

import { MapCanvas } from "./map-canvas";

export function MapApp() {
  const [mounted, setMounted] = useState(false);
  const [bounds, setBounds] = useState<BoundingBox | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const [focusTarget, setFocusTarget] = useState<LatLng | null>(null);

  const selectedId = useAppStore((s) => s.selectedReportId);
  const setSelectedReportId = useAppStore((s) => s.setSelectedReportId);
  const userLocation = useAppStore((s) => s.userLocation);
  const setUserLocation = useAppStore((s) => s.setUserLocation);
  const reportLocation = useAppStore((s) => s.reportLocation);
  const setReportLocation = useAppStore((s) => s.setReportLocation);
  const setMapCenter = useAppStore((s) => s.setMapCenter);
  const pinPickMode = useAppStore((s) => s.pinPickMode);
  const categories = useAppStore((s) => s.categories);
  const statuses = useAppStore((s) => s.statuses);
  const createOpen = useAppStore((s) => s.createOpen);
  const setCreateOpen = useAppStore((s) => s.setCreateOpen);
  const locationStatus = useAppStore((s) => s.locationStatus);
  const locationLabel = useAppStore((s) => s.locationLabel);
  const setLocationStatus = useAppStore((s) => s.setLocationStatus);
  const [cityQuery, setCityQuery] = useState("");

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!navigator.geolocation) {
      // Sin GPS no se asume Caracas: se avisa y se ofrece elegir ciudad.
      setLocationStatus("unavailable");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(loc);
        setMapCenter(loc);
        setReportLocation(loc);
        setLocationStatus("granted");
        setFocusTarget(loc);
        setFocusToken((n) => n + 1);
      },
      () => {
        setLocationStatus("unavailable");
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60_000 },
    );
  }, [setLocationStatus, setMapCenter, setReportLocation, setUserLocation]);

  const padded = bounds ? padBounds(bounds) : null;
  const query = useQuery({
    queryKey: ["reports", padded],
    queryFn: () => listNearbyReports({ data: padded! }),
    enabled: Boolean(padded),
    refetchInterval: 15_000,
  });

  const reports = useMemo(() => {
    const all = query.data ?? [];
    return all.filter((r) => {
      if (categories.length && !categories.includes(r.category)) return false;
      if (statuses.length && !statuses.includes(r.status)) return false;
      return true;
    });
  }, [query.data, categories, statuses]);

  const selected = reports.find((r) => r.id === selectedId);

  function locate() {
    if (!navigator.geolocation) {
      setLocationStatus("unavailable");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(loc);
        setMapCenter(loc);
        if (createOpen) setReportLocation(loc);
        setLocationStatus("granted");
        setFocusTarget(loc);
        setFocusToken((n) => n + 1);
      },
      () => {
        setLocationStatus("unavailable");
        if (userLocation) {
          setFocusTarget(userLocation);
          setFocusToken((n) => n + 1);
        }
      },
      { enableHighAccuracy: true, timeout: 9000 },
    );
  }

  function goToCity() {
    const city = findCity(cityQuery);
    if (!city) return;
    const loc = { lat: city.lat, lng: city.lng };
    setMapCenter(loc);
    setReportLocation(loc);
    setLocationStatus("manual", `${city.name}, ${city.state}`);
    setFocusTarget(loc);
    setFocusToken((n) => n + 1);
  }

  const empty = mounted && !query.isLoading && reports.length === 0;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-bg">
      {mounted ? (
        <MapCanvas
          reports={reports}
          selectedId={selectedId}
          userLocation={userLocation}
          dropPin={createOpen ? reportLocation : null}
          focusToken={focusToken}
          focusTarget={focusTarget}
          pinPickMode={pinPickMode}
          onSelect={setSelectedReportId}
          onBounds={setBounds}
          onPick={(loc) => {
            setReportLocation(loc);
            setMapCenter(loc);
          }}
        />
      ) : (
        <MapFallback />
      )}

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto rounded-2xl border border-border bg-surface/90 px-3.5 py-2.5 shadow-[var(--shadow-panel)] backdrop-blur-sm">
          <p className="font-display text-sm font-semibold tracking-tight">DateOs</p>
          <p className="text-[11px] text-muted">El pulso de tu calle</p>
        </div>
        {(categories.length > 0 || statuses.length > 0) && (
          <button
            type="button"
            onClick={() => useAppStore.getState().setFiltersOpen(true)}
            className="pointer-events-auto min-h-11 rounded-full border border-border bg-surface/90 px-3 py-2 text-xs font-medium text-fg shadow-[var(--shadow-panel)]"
          >
            Filtros {categories.length + statuses.length}
          </button>
        )}
      </header>

      {locationStatus === "unavailable" || locationStatus === "manual" ? (
        <div className="absolute inset-x-4 top-[max(5.5rem,calc(env(safe-area-inset-top)+4.5rem))] z-20 rounded-2xl border border-border bg-surface/95 p-3 shadow-[var(--shadow-panel)] backdrop-blur-sm sm:left-auto sm:w-80">
          <p className="text-xs leading-relaxed text-muted">
            {locationStatus === "manual"
              ? `Mapa centrado en ${locationLabel ?? "la ciudad elegida"}. Toca el mapa para ajustar el pin de tu reporte.`
              : "No pudimos usar tu ubicación. El mapa parte de Caracas solo como referencia: elige tu ciudad antes de reportar."}
          </p>
          <div className="mt-2 flex gap-2">
            <input
              list="dateos-ciudades"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") goToCity();
              }}
              placeholder="Tu ciudad, ej. Puerto Ordaz"
              aria-label="Buscar ciudad"
              className="h-11 min-w-0 flex-1 rounded-md border border-border bg-surface-2 px-3 text-sm text-fg placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            />
            <datalist id="dateos-ciudades">
              {VENEZUELA_CITIES.map((city) => (
                <option key={city.name} value={`${city.name}, ${city.state}`} />
              ))}
            </datalist>
            <button
              type="button"
              onClick={goToCity}
              className="h-11 shrink-0 rounded-md bg-primary px-4 text-sm font-medium text-primary-fg"
            >
              Ir
            </button>
          </div>
          <button
            type="button"
            onClick={locate}
            className="mt-1 h-11 w-full text-center text-xs text-muted underline-offset-4 hover:underline"
          >
            Intentar con mi ubicación otra vez
          </button>
        </div>
      ) : null}

      <div className="pointer-events-none absolute bottom-6 left-4 z-20">
        <StatusLegend />
      </div>

      {empty ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 z-10 flex justify-center px-6">
          <div className="rounded-2xl border border-border bg-surface/92 px-4 py-3 text-center shadow-[var(--shadow-panel)] backdrop-blur-sm">
            <p className="text-sm font-medium">Aún no hay reportes en esta zona</p>
            <p className="mt-1 text-xs text-muted">Usa el botón + para publicar el primero.</p>
          </div>
        </div>
      ) : null}

      {createOpen ? (
        <button
          type="button"
          onClick={() => setCreateOpen(false)}
          className="absolute right-4 top-[max(5.5rem,calc(env(safe-area-inset-top)+4.5rem))] z-20 min-h-11 rounded-full border border-border bg-surface/90 px-3 py-2 text-xs font-medium"
        >
          Listo con el pin
        </button>
      ) : null}

      <AssistiveFab onLocate={locate} />
      <CreateReportSheet />
      <FiltersSheet />
      <ReportDetailSheet preview={selected} />
    </div>
  );
}

function MapFallback() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-bg">
      <div className="space-y-3 text-center">
        <Skeleton className="mx-auto size-12 rounded-full" />
        <p className="text-sm text-muted">Cargando mapa…</p>
      </div>
    </div>
  );
}
