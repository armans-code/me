import type { Metadata } from "next";
import { PlanetLoader } from "@/components/planet/loader";
import { previewTrip } from "@/lib/planet/shared-trips";
import { SHARE_ID } from "@/lib/planet/trip-doc";

type Props = { params: Promise<{ id: string }> };

// The trip changes as people edit it, so its preview is never cached.
export const dynamic = "force-dynamic";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What a friend sees when the link is pasted into a chat. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const robots = { index: false, follow: false };
  const trip = SHARE_ID.test(id) ? await previewTrip(id).catch(() => null) : null;
  if (!trip) return { robots };
  const { name, days, stops } = trip;
  const title = `${name} · planet`;
  const description = `${plural(days, "day")}, ${plural(stops, "stop")}. Open it to plan together.`;
  return { title, description, robots, openGraph: { title, description } };
}

export default async function SharedTripPage({ params }: Props) {
  const { id } = await params;
  return <PlanetLoader sharedId={id} />;
}
