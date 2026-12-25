"use client";

import maplibregl, { type GeoJSONSource, type Map as MapLibre } from "maplibre-gl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Bounds } from "@/lib/planet/geo";
import type { LatLon } from "@/lib/planet/types";
import { STYLE_URL, themedStyle } from "./map-style";
import { useTheme } from "./theme";

export type RouteLine = {
  id: string;
  color: string;
  path: [number, number][];
  dotted: boolean;
  active: boolean;
};

export type MapHandle = {
  /** Shows every point, or flies to the only one. */
  fit: (points: LatLon[], animate?: boolean) => void;
  fly: (to: LatLon & { zoom: number }, animate?: boolean) => void;
  /** Moves only if the point is off screen or too far away to make out. */
  reveal: (point: LatLon) => void;
  /** Zooms in far enough to look for places, then reports what's in view. */
  settle: () => Promise<Bounds>;
  zoomBy: (by: number) => void;
  center: () => LatLon & { zoom: number };
};

export const PANEL = 404;
const PLANET_ZOOM = 2.2;
export const isWide = () => window.matchMedia("(min-width: 768px)").matches;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The planet sits low, under the prompt. A trip sits right of the panel. */
function paddingFor(map: MapLibre, planet: boolean): maplibregl.PaddingOptions {
  return {
    top: planet ? map.getContainer().clientHeight * 0.42 : 0,
    left: !planet && isWide() ? PANEL : 0,
    right: 0,
    bottom: 0,
  };
}

function createHandle(map: MapLibre): MapHandle {
  /** The part of the map the panel doesn't cover, in pixels. */
  const clear = () => {
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    return { left: isWide() ? PANEL : 0, top: 60, right: width, bottom: height };
  };
  const fly: MapHandle["fly"] = ({ lat, lon, zoom }, animate = true) => {
    // Padding travels with the camera, so leaving the planet is one motion.
    const camera = {
      center: [lon, lat] as [number, number],
      zoom,
      padding: paddingFor(map, false),
    };
    if (!animate || reducedMotion()) map.jumpTo(camera);
    else map.flyTo({ ...camera, speed: 1.6, curve: 1.5, maxDuration: 3200 });
  };
  return {
    fly,
    fit(points, animate = true) {
      if (points.length === 0) return;
      if (points.length === 1) return fly({ ...points[0], zoom: 14 }, animate);
      const bounds = new maplibregl.LngLatBounds();
      points.forEach((point) => bounds.extend([point.lon, point.lat]));
      // Bounds are measured against the current padding, so borrow the final one.
      const before = map.getPadding();
      map.setPadding(paddingFor(map, false));
      const camera = map.cameraForBounds(bounds, {
        padding: { top: 100, bottom: 70, left: 70, right: 70 },
        maxZoom: 15,
      });
      map.setPadding(before);
      if (!camera?.center || camera.zoom === undefined) return;
      const { lng: lon, lat } = maplibregl.LngLat.convert(camera.center);
      fly({ lat, lon, zoom: camera.zoom }, animate);
    },
    reveal(point) {
      const { x, y } = map.project([point.lon, point.lat]);
      const view = clear();
      const margin = 48;
      const seen =
        x > view.left + margin && x < view.right - margin &&
        y > view.top + margin && y < view.bottom - margin;
      if (map.getZoom() < 11) fly({ ...point, zoom: 14 });
      else if (!seen) {
        map.easeTo({ center: [point.lon, point.lat], duration: reducedMotion() ? 0 : 500 });
      }
    },
    async settle() {
      if (map.getZoom() < 13) {
        map.easeTo({ zoom: 13.5, duration: reducedMotion() ? 0 : 700 });
      }
      if (map.isMoving()) await map.once("moveend");
      const view = clear();
      const corners = [
        map.unproject([view.left, view.top]),
        map.unproject([view.right, view.bottom]),
      ];
      return [corners[0].lng, corners[1].lat, corners[1].lng, corners[0].lat];
    },
    zoomBy: (by) => void map.zoomTo(map.getZoom() + by, { duration: 250 }),
    center() {
      const { lat, lng } = map.getCenter();
      return { lat, lon: lng, zoom: map.getZoom() };
    },
  };
}

function toGeoJson(lines: RouteLine[]): Parameters<GeoJSONSource["setData"]>[0] {
  return {
    type: "FeatureCollection",
    features: lines.map(({ path, color, dotted, active }) => ({
      type: "Feature",
      properties: { color, dotted, active },
      geometry: { type: "LineString", coordinates: path },
    })),
  };
}

function drawRoutes(map: MapLibre, lines: RouteLine[]) {
  const source = map.getSource<GeoJSONSource>("routes");
  if (source) return void source.setData(toGeoJson(lines));
  map.addSource("routes", { type: "geojson", data: toGeoJson(lines) });
  const before = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
  const opacity: maplibregl.ExpressionSpecification = ["case", ["get", "active"], 1, 0.3];
  const layout = { "line-cap": "round", "line-join": "round" } as const;
  map.addLayer(
    {
      id: "route-solid",
      type: "line",
      source: "routes",
      filter: ["!", ["get", "dotted"]],
      layout,
      paint: { "line-color": ["get", "color"], "line-width": 4, "line-opacity": opacity },
    },
    before,
  );
  map.addLayer(
    {
      id: "route-dotted",
      type: "line",
      source: "routes",
      filter: ["get", "dotted"],
      layout,
      paint: {
        "line-color": ["get", "color"],
        "line-width": 4,
        "line-opacity": opacity,
        "line-dasharray": [0, 1.9],
      },
    },
    before,
  );
}

export function MapPoint({
  map,
  at,
  z = 0,
  children,
}: {
  map: MapLibre;
  at: LatLon;
  z?: number;
  children: ReactNode;
}) {
  const [element] = useState(() => document.createElement("div"));
  const marker = useRef<maplibregl.Marker>(null);

  useEffect(() => {
    const created = new maplibregl.Marker({ element }).setLngLat([0, 0]).addTo(map);
    marker.current = created;
    return () => void created.remove();
  }, [map, element]);

  useEffect(() => {
    marker.current?.setLngLat([at.lon, at.lat]);
    marker.current?.getElement().style.setProperty("z-index", String(z));
  }, [map, at.lat, at.lon, z]);

  return createPortal(children, element);
}

export function PlanetMap({
  spinning,
  routes,
  onReady,
  onMove,
  onBackgroundClick,
  children,
}: {
  /** The idle planet: turns slowly until you touch it or pick a place. */
  spinning: boolean;
  routes: RouteLine[];
  onReady: (handle: MapHandle) => void;
  /** `byUser` is false for camera moves the app made itself. */
  onMove: (zoom: number, byUser: boolean) => void;
  onBackgroundClick: () => void;
  children: (map: MapLibre) => ReactNode;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [failed, setFailed] = useState(false);
  const theme = useTheme();
  const latest = useRef({ spinning, routes, onReady, onMove, onBackgroundClick });

  useEffect(() => {
    latest.current = { spinning, routes, onReady, onMove, onBackgroundClick };
  });

  useEffect(() => {
    if (!container.current) return;
    const created = new maplibregl.Map({
      container: container.current,
      center: [12, 22],
      zoom: isWide() ? PLANET_ZOOM : 1.2,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    created.setPadding(paddingFor(created, latest.current.spinning));
    created.touchZoomRotate.disableRotation();
    created.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution: 'Routes by <a href="https://routing.openstreetmap.de/about.html">FOSSGIS</a>',
      }),
    );
    created.on("style.load", () => {
      setFailed(false);
      drawRoutes(created, latest.current.routes);
    });
    created.on("error", () => {
      // Single missing tiles are normal; a map without any style is not.
      if (!created.style || !created.isStyleLoaded()) setFailed(!created.getSource("routes"));
    });
    created.on("moveend", (event) => {
      latest.current.onMove(created.getZoom(), Boolean(event.originalEvent));
    });
    created.on("click", () => latest.current.onBackgroundClick());
    setMap(created);
    latest.current.onReady(createHandle(created));
    return () => created.remove();
  }, []);

  useEffect(() => {
    map?.setStyle(STYLE_URL, {
      diff: false,
      transformStyle: (_, next) => themedStyle(next, theme),
    });
  }, [map, theme]);

  useEffect(() => {
    if (map?.getSource("routes")) drawRoutes(map, routes);
  }, [map, routes]);

  useEffect(() => {
    if (!map) return;
    const place = () => void map.setPadding(paddingFor(map, spinning));
    map.on("resize", place);
    return () => void map.off("resize", place);
  }, [map, spinning]);

  // Coming back from a trip, pull out until the whole planet is in view.
  useEffect(() => {
    if (!map || !spinning || map.getZoom() < 3) return;
    const camera = {
      zoom: isWide() ? PLANET_ZOOM : 1.2,
      padding: paddingFor(map, true),
    };
    if (reducedMotion()) map.jumpTo(camera);
    else map.easeTo({ ...camera, duration: 1600 });
  }, [map, spinning]);

  useEffect(() => {
    if (!map || !spinning || reducedMotion()) return;
    let frame = 0;
    let last = performance.now();
    const turn = (now: number) => {
      const elapsed = Math.min(now - last, 100);
      last = now;
      frame = requestAnimationFrame(turn);
      // Moving the camera here would cancel a flight that's still under way.
      if (map.isEasing()) return;
      const { lng, lat } = map.getCenter();
      map.jumpTo({ center: [lng - elapsed * 0.003, lat] });
    };
    const stop = () => cancelAnimationFrame(frame);
    frame = requestAnimationFrame(turn);
    const canvas = map.getCanvasContainer();
    canvas.addEventListener("pointerdown", stop);
    canvas.addEventListener("wheel", stop, { passive: true });
    return () => {
      stop();
      canvas.removeEventListener("pointerdown", stop);
      canvas.removeEventListener("wheel", stop);
    };
  }, [map, spinning]);

  return (
    <div className="pl-sky absolute inset-0">
      {/* MapLibre sets its own position on the element, so size it instead. */}
      <div ref={container} className="z-1 h-full w-full" />
      {failed && (
        <p role="status" className="absolute inset-x-0 bottom-10 z-2 text-center text-(--pl-text-2)">
          The map couldn’t load. Your plan is safe, so check your connection and reload.
        </p>
      )}
      {map && children(map)}
    </div>
  );
}
