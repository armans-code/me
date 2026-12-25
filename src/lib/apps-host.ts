/** Everything under `src/app/apps` is served from the `apps.` subdomain. */
const APPS_PREFIX = "/apps";

export function isAppsHost(host: string | null): boolean {
  return host !== null && host.toLowerCase().startsWith("apps.");
}

/** The only outside services planet talks to. Keep in step with geo.ts and map-style.ts. */
const PLANET_SERVICES = [
  "https://tiles.openfreemap.org",
  "https://photon.komoot.io",
  "https://overpass-api.de",
  "https://overpass.private.coffee",
  "https://routing.openstreetmap.de",
];

/**
 * Limits what a page can load or send data to, so even a script that slipped
 * in couldn't carry a trip away. The pages are static, which rules out nonces.
 */
export function appsSecurityHeaders(dev: boolean): Record<string, string> {
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https://tiles.openfreemap.org",
    `connect-src 'self' ${PLANET_SERVICES.join(" ")}${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return {
    "Content-Security-Policy": policy.join("; "),
    // Trip links are secrets: other sites see the domain, never the path.
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
    "Permissions-Policy": "camera=(), microphone=(), payment=()",
  };
}

/** apps.example.com/planet is rendered by the /apps/planet route. */
export function toAppsRoute(pathname: string): string {
  return pathname === "/" ? APPS_PREFIX : `${APPS_PREFIX}${pathname}`;
}

/**
 * example.com/apps/planet belongs at apps.example.com/planet. Returns null when
 * the path is not an app, or when the host cannot have an `apps.` subdomain
 * (preview deployments, bare IPs).
 */
export function appsRedirect(
  host: string | null,
  pathname: string,
): { host: string; pathname: string } | null {
  if (host === null) return null;
  if (pathname !== APPS_PREFIX && !pathname.startsWith(`${APPS_PREFIX}/`)) {
    return null;
  }
  const bare = host.toLowerCase().replace(/^www\./, "");
  if (!/^(localhost(:\d+)?|armank\.[a-z]+)$/.test(bare)) return null;
  return {
    host: `apps.${bare}`,
    pathname: pathname.slice(APPS_PREFIX.length) || "/",
  };
}
