import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "apps · arman's living room",
  description: "Small apps by Arman Kumaraswamy.",
  keywords: null,
  // The root layout's canonical and markdown links point at the main site.
  alternates: {},
};

export default function AppsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
