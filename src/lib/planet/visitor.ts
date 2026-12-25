import { createHmac } from "node:crypto";

/**
 * One home connection usually gets a whole /64 of IPv6 addresses, so those
 * count as one visitor.
 */
export function network(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head, tail] = address.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const gap = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  return [...start, ...Array<string>(gap).fill("0"), ...end]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

/**
 * Who to count a request against. The address itself is never stored: it's
 * hashed with a secret, and the day, so it can't be reversed or followed.
 */
export function visitorOf(headers: Headers, secret: string, now = new Date()): string {
  // Vercel sets this one itself and overwrites anything a client sends.
  const address = headers.get("x-real-ip") ?? "unknown";
  return createHmac("sha256", secret)
    .update(`${now.toISOString().slice(0, 10)} ${network(address)}`)
    .digest("hex")
    .slice(0, 32);
}
