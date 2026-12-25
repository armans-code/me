"use client";

import dynamic from "next/dynamic";

// Plans live in the browser and the map needs WebGL, so there is nothing
// useful to render on the server beyond the sky.
const PlanetApp = dynamic(() => import("./planet-app").then((m) => m.PlanetApp), {
  ssr: false,
  loading: () => <div className="pl-sky fixed inset-0" />,
});

export function PlanetLoader({ sharedId }: { sharedId?: string }) {
  return <PlanetApp sharedId={sharedId} />;
}
