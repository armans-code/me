import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";
import type { Theme } from "./theme";

export const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

type Palette = {
  land: string;
  /** Land as seen from space, where it needs to stand out from the sea. */
  landFar: string;
  residential: string;
  park: string;
  water: string;
  building: string;
  buildingLine: string;
  road: string;
  roadEdge: string;
  rail: string;
  border: string;
  label: string;
  labelStrong: string;
  halo: string;
  glow: string;
};

const PALETTE: Record<Theme, Palette> = {
  dark: {
    land: "#1a1c25",
    landFar: "#2b3247",
    residential: "#1d1f29",
    park: "#1b2a28",
    water: "#0c1322",
    building: "#20232e",
    buildingLine: "#282c38",
    road: "#2d313e",
    roadEdge: "#1a1c25",
    rail: "#282b37",
    border: "#454a5e",
    label: "#8b90a3",
    labelStrong: "#c3c7d6",
    halo: "#14161e",
    glow: "#5f8fe8",
  },
  light: {
    land: "#f5f5f3",
    landFar: "#f7f6f1",
    residential: "#f0f0ee",
    park: "#dfebdd",
    water: "#c5dbeb",
    building: "#ebebe8",
    buildingLine: "#e0e0dc",
    road: "#ffffff",
    roadEdge: "#dededb",
    rail: "#dcdcda",
    border: "#b4b6c2",
    label: "#6d7080",
    labelStrong: "#33353f",
    halo: "#ffffff",
    glow: "#8fbbe8",
  },
};

/** Repaints the stock style so the map belongs to the interface around it. */
export function themedStyle(style: StyleSpecification, theme: Theme): StyleSpecification {
  const c = PALETTE[theme];
  const land: ExpressionSpecification = [
    "interpolate", ["linear"], ["zoom"], 3, c.landFar, 7, c.land,
  ];
  const name: ExpressionSpecification = [
    "coalesce",
    ["get", `name:${navigator.language.slice(0, 2)}`],
    ["get", "name:latin"],
    ["get", "name"],
  ];
  const layers = style.layers.map((layer): unknown => {
    const { id } = layer;
    if (layer.type === "background") {
      return { ...layer, paint: { "background-color": land } };
    }
    if (layer.type === "fill") {
      const color =
        id === "water" ? c.water
        : /park|wood/.test(id) ? c.park
        : id === "building" ? c.building
        : id === "landuse_residential" ? c.residential
        : c.land;
      return {
        ...layer,
        paint: {
          ...layer.paint,
          "fill-color": color,
          ...(id === "building" ? { "fill-outline-color": c.buildingLine } : {}),
        },
      };
    }
    if (layer.type === "line") {
      const color =
        id === "waterway" ? c.water
        : id.startsWith("boundary") ? c.border
        : /casing/.test(id) ? c.roadEdge
        : /railway/.test(id) ? (id.endsWith("dashline") ? c.land : c.rail)
        : id === "road_pier" ? c.land
        : c.road;
      return {
        ...layer,
        paint: {
          ...layer.paint,
          "line-color": color,
          // Side streets are noise until you're close enough to walk them.
          ...(id === "highway_minor"
            ? { "line-opacity": ["interpolate", ["linear"], ["zoom"], 11, 0.15, 13, 0.45, 15, 1] }
            : {}),
        },
      };
    }
    if (layer.type === "symbol" && !/shield/.test(id)) {
      const strong = /city|country|town/.test(id);
      return {
        ...layer,
        ...(id === "label_other" ? { minzoom: 12.5 } : {}),
        layout: { ...layer.layout, "text-field": name },
        paint: {
          ...layer.paint,
          // The planet itself stays clean; names arrive on the way down.
          "text-opacity": ["interpolate", ["linear"], ["zoom"], 2.6, 0, 3.4, 1],
          "text-color": strong ? c.labelStrong : c.label,
          "text-halo-color": c.halo,
        },
      };
    }
    return layer;
  });
  return {
    ...style,
    // Highway shields are bright and never what you're looking for here.
    layers: (layers as StyleSpecification["layers"]).filter((layer) => !/shield/.test(layer.id)),
    projection: { type: "globe" },
    sky: {
      "sky-color": c.glow,
      "horizon-color": c.glow,
      "fog-color": c.land,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.8, 5, 0.6, 7, 0],
    },
  };
}
