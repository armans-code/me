import { describe, expect, it } from "vitest";
import { appsRedirect, isAppsHost, toAppsRoute } from "./apps-host";

describe("apps subdomain", () => {
  it("recognises the subdomain in production and locally", () => {
    expect(isAppsHost("apps.armank.com")).toBe(true);
    expect(isAppsHost("apps.localhost:3000")).toBe(true);
    expect(isAppsHost("armank.dev")).toBe(false);
    expect(isAppsHost("myapps.armank.dev")).toBe(false);
    expect(isAppsHost(null)).toBe(false);
  });

  it("maps subdomain paths onto the /apps routes", () => {
    expect(toAppsRoute("/")).toBe("/apps");
    expect(toAppsRoute("/planet")).toBe("/apps/planet");
  });

  it("sends /apps on the main site to the subdomain", () => {
    expect(appsRedirect("localhost:3000", "/apps/planet")).toEqual({
      host: "apps.localhost:3000",
      pathname: "/planet",
    });
    expect(appsRedirect("www.armank.dev", "/apps")).toEqual({
      host: "apps.armank.dev",
      pathname: "/",
    });
  });

  it("leaves other paths and preview hosts alone", () => {
    expect(appsRedirect("armank.dev", "/thoughts")).toBeNull();
    expect(appsRedirect("armank.dev", "/appstore")).toBeNull();
    expect(appsRedirect("me-git-main.vercel.app", "/apps")).toBeNull();
  });
});
