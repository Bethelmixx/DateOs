/** Caracas — default center when GPS is unavailable. */
export const DEFAULT_CENTER = { lat: 10.4806, lng: -66.9036 };
export const DEFAULT_ZOOM = 13;

export type LatLng = { lat: number; lng: number };

export type BoundingBox = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

export function padBounds(b: BoundingBox, factor = 0.15): BoundingBox {
  const latPad = (b.maxLat - b.minLat) * factor || 0.04;
  const lngPad = (b.maxLng - b.minLng) * factor || 0.04;
  return {
    minLat: b.minLat - latPad,
    maxLat: b.maxLat + latPad,
    minLng: b.minLng - lngPad,
    maxLng: b.maxLng + lngPad,
  };
}

export function isValidLatLng(lat: number, lng: number) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export type City = { name: string; state: string; lat: number; lng: number };

/** Ciudades principales de Venezuela para centrar el mapa sin GPS. */
export const VENEZUELA_CITIES: City[] = [
  { name: "Caracas", state: "Distrito Capital", lat: 10.4806, lng: -66.9036 },
  { name: "Maracaibo", state: "Zulia", lat: 10.6545, lng: -71.6448 },
  { name: "Valencia", state: "Carabobo", lat: 10.1579, lng: -67.9972 },
  { name: "Barquisimeto", state: "Lara", lat: 10.0678, lng: -69.3474 },
  { name: "Maracay", state: "Aragua", lat: 10.2469, lng: -67.5958 },
  { name: "Ciudad Guayana", state: "Bolívar", lat: 8.2976, lng: -62.7231 },
  { name: "Puerto Ordaz", state: "Bolívar", lat: 8.2753, lng: -62.7113 },
  { name: "San Félix", state: "Bolívar", lat: 8.3543, lng: -62.6504 },
  { name: "Barcelona", state: "Anzoátegui", lat: 10.1362, lng: -64.6861 },
  { name: "Puerto La Cruz", state: "Anzoátegui", lat: 10.2136, lng: -64.6327 },
  { name: "Maturín", state: "Monagas", lat: 9.7457, lng: -63.1832 },
  { name: "San Cristóbal", state: "Táchira", lat: 7.7669, lng: -72.225 },
  { name: "Mérida", state: "Mérida", lat: 8.5897, lng: -71.1561 },
  { name: "Cumaná", state: "Sucre", lat: 10.4535, lng: -64.1825 },
  { name: "Barinas", state: "Barinas", lat: 8.6226, lng: -70.2075 },
  { name: "Ciudad Bolívar", state: "Bolívar", lat: 8.1292, lng: -63.5497 },
  { name: "Punto Fijo", state: "Falcón", lat: 11.6966, lng: -70.2147 },
  { name: "Los Teques", state: "Miranda", lat: 10.3444, lng: -67.0433 },
  { name: "Guarenas", state: "Miranda", lat: 10.4706, lng: -66.619 },
  { name: "Upata", state: "Bolívar", lat: 8.0175, lng: -62.4025 },
];

export function findCity(query: string): City | undefined {
  const normalized = query
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!normalized) return undefined;
  return VENEZUELA_CITIES.find((city) => {
    const name = city.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return name === normalized || `${name}, ${city.state.toLowerCase()}` === normalized;
  });
}

export function isDefaultCenter(loc: LatLng): boolean {
  return (
    Math.abs(loc.lat - DEFAULT_CENTER.lat) < 0.0001 &&
    Math.abs(loc.lng - DEFAULT_CENTER.lng) < 0.0001
  );
}
