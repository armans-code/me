import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "maplibre-gl/dist/maplibre-gl.css";
import "./planet.css";

const geist = localFont({
  src: "../../fonts/GeistVF.woff",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "planet",
  description: "Plan it. Lay out a trip day by day and see it on the map.",
  icons: { icon: "/planet.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function PlanetLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="planet-root">
      {/* On the root, not this div, because popovers render in <body>. */}
      <style>{`:root { --font-planet: ${geist.style.fontFamily}; }`}</style>
      {children}
    </div>
  );
}
