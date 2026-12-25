/** On the apps subdomain this is /planet; elsewhere the route keeps its prefix. */
export function tripPath(shareId?: string): string {
  const root = window.location.pathname.startsWith("/apps/") ? "/apps/planet" : "/planet";
  return shareId ? `${root}/${shareId}` : root;
}
