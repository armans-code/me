import { expect, it } from "vitest";
import { currentPlans, plans } from "./store";

it("takes back the edit it was asked to, and keeps later ones", () => {
  plans.createTrip("Lisbon");
  const [day] = currentPlans().trips[0].days;
  const stop = plans.addStop(day.id, { title: "Castle" });
  plans.deleteStop(stop);
  const deletion = plans.lastEdit();
  plans.updateTrip({ name: "Porto" });

  expect(plans.undo(deletion)).toBe(true);
  const [trip] = currentPlans().trips;
  expect(trip.name).toBe("Porto");
  expect(trip.days[0].stops.map((s) => s.title)).toEqual(["Castle"]);
  expect(plans.undo(deletion)).toBe(false);
});
