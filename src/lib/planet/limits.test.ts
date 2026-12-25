import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appsSecurityHeaders } from "../apps-host";
import { pollDelay } from "./polling";
import { network, visitorOf } from "./visitor";

describe("counting visitors", () => {
  const of = (ip: string, secret = "s", day = "2026-12-25") =>
    visitorOf(new Headers({ "x-real-ip": ip }), secret, new Date(day));

  it("treats one IPv6 network as one visitor", () => {
    expect(network("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2");
    expect(network("2001:0db8::1")).toBe("2001:db8:0:0");
    expect(network("::1")).toBe("0:0:0:0");
    expect(of("2001:db8:1:2::1")).toBe(of("2001:db8:1:2:ffff::9"));
    expect(of("2001:db8:1:2::1")).not.toBe(of("2001:db8:1:3::1"));
  });

  it("keeps IPv4 addresses apart, and out of the result", () => {
    expect(network("203.0.113.9")).toBe("203.0.113.9");
    expect(of("203.0.113.9")).not.toBe(of("203.0.113.8"));
    expect(of("203.0.113.9")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("changes with the day and the secret", () => {
    expect(of("203.0.113.9")).not.toBe(of("203.0.113.9", "s", "2026-12-26"));
    expect(of("203.0.113.9")).not.toBe(of("203.0.113.9", "other"));
  });
});

describe("checking for a friend's edits", () => {
  it("slows down, then stops, in a tab nobody is using", () => {
    expect(pollDelay(0)).toBe(3000);
    expect(pollDelay(5 * 60_000)).toBe(15_000);
    expect(pollDelay(11 * 60_000)).toBeNull();
  });
});

describe("content security policy", () => {
  it("allows every outside service planet uses", () => {
    const policy = appsSecurityHeaders(false)["Content-Security-Policy"];
    const code = ["src/lib/planet/geo.ts", "src/components/planet/map-style.ts"]
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const hosts = new Set(code.match(/https:\/\/[a-z0-9.-]+/g));
    expect(hosts.size).toBeGreaterThan(3);
    for (const host of hosts) expect(policy).toContain(host);
    expect(policy).not.toContain("unsafe-eval");
  });
});
