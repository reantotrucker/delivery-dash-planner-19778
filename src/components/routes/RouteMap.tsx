import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Polyline, Marker, Popup, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useCompany } from "@/hooks/useCompany";
import { spreadVehicleMarkers } from "@/lib/spreadVehicleMarkers";
import { useRouteCardStates } from "@/hooks/useRouteConference";
import { ROUTE_STATE_TOKEN } from "@/lib/routeConference";

const ORIGIN_MANAUS = {
  lat: -3.0235401,
  lng: -59.9430326,
  label: "Base / Depósito",
  address: "R. Santa Rosa I B Mendes, 168 - Cidade de Deus, Manaus - AM",
};

const ORIGIN_BOA_VISTA = {
  lat: 2.8108491,
  lng: -60.7278665,
  label: "Uniprint Distribuidora (Boa Vista)",
  address: "Av. São Sebastião, 311 - Cambará, Boa Vista - RR, 69313-438",
};

interface RouteCoordinate {
  id: string;
  lat: number;
  lng: number;
  client: string;
  address: string;
  order: number;
  /** Posição aproximada (centro do bairro) */
  approximate?: boolean;
}

interface DriverGroup {
  driverName: string;
  color: string;
  coordinates: RouteCoordinate[];
}

export interface LiveVehicleMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  detail?: string;
  color?: string;
  kind?: "carro" | "moto";
  /** Foto do veículo; sem foto, usa o emoji do tipo */
  photoUrl?: string | null;
}

interface RouteMapProps {
  driverGroups: DriverGroup[];
  /** Trajeto real (histórico) a desenhar */
  trail?: [number, number][];
  /** Veículos ao vivo */
  vehicles?: LiveVehicleMarker[];
  /** Liga a linha da base até os pontos (padrão: true) */
  connectOrigin?: boolean;
  /** Foca um ponto de rota (id) e abre o popup; `nonce` permite repetir o mesmo foco */
  focus?: { id: string; nonce: number } | null;
  /** Ajusta o zoom para caber todos os pontos (padrão: true); se false, centraliza na base com zoom 12 */
  autoFit?: boolean;
}

const escapeHtml = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function createVehicleIcon(label: string, color: string, kind: "carro" | "moto" = "carro", photoUrl?: string | null) {
  const emoji = kind === "moto" ? "🏍️" : "🚗";
  const inner = photoUrl
    ? `<img src="${escapeHtml(photoUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%" onerror="this.parentNode.textContent='${emoji}'" />`
    : emoji;
  const size = photoUrl ? 38 : 30;
  return L.divIcon({
    className: "custom-marker",
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-6px)">
      <div style="background:${color};color:#fff;border:${photoUrl ? 3 : 2}px solid ${color};border-radius:50%;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;font-size:15px;overflow:hidden;box-shadow:0 2px 6px rgba(0,0,0,.45)">${inner}</div>
      <div style="margin-top:2px;background:#fff;color:#111;font:700 10px/1.2 sans-serif;padding:1px 4px;border-radius:4px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.35)">${escapeHtml(label)}</div>
    </div>`,
    iconSize: [size, size + 16],
    iconAnchor: [size / 2, (size + 16) / 2],
  });
}

function LiveVehicles({ vehicles }: { vehicles: LiveVehicleMarker[] }) {
  const [, refresh] = useState(0);
  const map = useMapEvents({ zoomend: () => refresh((value) => value + 1) });
  const positions = spreadVehicleMarkers(vehicles.map((v) => map.project([v.lat, v.lng], map.getZoom())));
  return <>{vehicles.map((v, index) => {
    const position = map.unproject(L.point(positions[index].x, positions[index].y), map.getZoom());
    return (
      <Marker key={v.id} position={position} icon={createVehicleIcon(v.label, v.color ?? "hsl(var(--live-vehicle-moving))", v.kind, v.photoUrl)}>
        <Popup>
          <strong>{v.label}</strong>
          {v.detail && (<><br />{v.detail}</>)}
          <br />
          Posição real: {v.lat}, {v.lng}
        </Popup>
      </Marker>
    );
  })}</>;
}

function createNumberedIcon(number: number, color: string, ring?: string) {
  return L.divIcon({
    className: "custom-marker",
    html: `<div style="
      background-color: ${color};
      color: white;
      box-sizing: border-box;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: bold;
      font-size: 12px;
      border: ${ring ? `4px solid ${ring}` : "2px solid white"};
      box-shadow: 0 2px 6px rgba(0,0,0,0.4);
    ">${number}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

const originIcon = L.divIcon({
  className: "custom-marker",
  html: `<div style="
    background-color: #000;
    color: white;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    border: 3px solid white;
    box-shadow: 0 2px 8px rgba(0,0,0,0.5);
  ">🏠</div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

function FitBounds({
  driverGroups,
  origin,
  extra = [],
}: {
  driverGroups: DriverGroup[];
  origin: { lat: number; lng: number };
  extra?: [number, number][];
}) {
  const map = useMap();
  const key = `${driverGroups.map((g) => g.coordinates.length).join(",")}|${extra.length}`;
  useEffect(() => {
    const allPoints: [number, number][] = [[origin.lat, origin.lng], ...extra];
    driverGroups.forEach((g) =>
      g.coordinates.forEach((c) => allPoints.push([c.lat, c.lng]))
    );
    if (allPoints.length > 1) {
      map.fitBounds(allPoints as L.LatLngBoundsExpression, { padding: [40, 40] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map, origin]);
  return null;
}

function CenterOrigin({ origin }: { origin: { lat: number; lng: number } }) {
  const map = useMap();
  useEffect(() => {
    map.setView([origin.lat, origin.lng], 12);
  }, [map, origin]);
  return null;
}

function FocusPoint({ focus, markers }: { focus?: { id: string; nonce: number } | null; markers: React.MutableRefObject<Record<string, L.Marker | null>> }) {
  const map = useMap();
  useEffect(() => {
    if (!focus) return;
    const m = markers.current[focus.id];
    if (!m) return;
    map.setView(m.getLatLng(), Math.max(map.getZoom(), 16));
    m.openPopup();
  }, [focus, map, markers]);
  return null;
}

export function RouteMap({ driverGroups, trail, vehicles, connectOrigin = true, focus, autoFit = true }: RouteMapProps) {
  const markerRefs = useRef<Record<string, L.Marker | null>>({});
  const { company } = useCompany();
  const ORIGIN = company?.slug === "uniprint_bv" ? ORIGIN_BOA_VISTA : ORIGIN_MANAUS;
  const routeStates = useRouteCardStates(driverGroups.flatMap((g) => g.coordinates.map((c) => c.id)));

  return (
    <MapContainer
      key={ORIGIN.label}
      center={[ORIGIN.lat, ORIGIN.lng]}
      zoom={12}
      style={{ height: "100%", width: "100%", minHeight: "400px" }}
      className="rounded-lg z-0"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {autoFit ? (
        <FitBounds
          driverGroups={driverGroups}
          origin={ORIGIN}
          extra={[...(trail ?? []), ...(vehicles ?? []).map((v) => [v.lat, v.lng] as [number, number])]}
        />
      ) : (
        <CenterOrigin origin={ORIGIN} />
      )}

      <FocusPoint focus={focus} markers={markerRefs} />

      {trail && trail.length > 1 && (
        <Polyline positions={trail} pathOptions={{ color: "#2563eb", weight: 5, opacity: 0.85 }} />
      )}

      {vehicles && <LiveVehicles vehicles={vehicles} />}

      {/* Origin marker */}
      <Marker position={[ORIGIN.lat, ORIGIN.lng]} icon={originIcon}>
        <Popup>
          <strong>{ORIGIN.label}</strong>
          <br />
          {ORIGIN.address}
        </Popup>
      </Marker>

      {driverGroups.map((group) => {
        const positions: [number, number][] = [
          ...(connectOrigin ? [[ORIGIN.lat, ORIGIN.lng] as [number, number]] : []),
          ...group.coordinates.map((c) => [c.lat, c.lng] as [number, number]),
        ];

        return (
          <div key={group.driverName}>
            {/* Polyline for the route */}
            <Polyline
              positions={positions}
              pathOptions={{
                color: group.color,
                weight: 4,
                opacity: 0.8,
                dashArray: "8 4",
              }}
            />

            {/* Numbered markers */}
            {group.coordinates.map((coord) => {
              const state = routeStates[coord.id]?.state ?? null;
              const stateColor = state ? `hsl(var(${ROUTE_STATE_TOKEN[state.kind]}))` : undefined;
              return (
              <Marker
                key={coord.id}
                ref={(m) => { markerRefs.current[coord.id] = m; }}
                position={[coord.lat, coord.lng]}
                icon={createNumberedIcon(coord.order, group.color, stateColor)}
              >
                <Popup>
                  <strong>
                    #{coord.order} - {coord.client}
                  </strong>
                  <br />
                  {coord.address}
                  <br />
                  {state && (
                    <>
                      <strong style={{ background: stateColor, color: "#000", padding: "1px 4px", borderRadius: 4 }}>{state.label}</strong>
                      <br />
                    </>
                  )}
                  {coord.approximate && (
                    <>
                      <em style={{ color: "#b45309" }}>Localização aproximada (centro do bairro)</em>
                      <br />
                    </>
                  )}
                  <span style={{ color: group.color, fontWeight: "bold" }}>
                    {group.driverName}
                  </span>
                </Popup>
              </Marker>
              );
            })}
          </div>
        );
      })}
    </MapContainer>
  );
}
