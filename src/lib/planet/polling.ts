const MINUTE = 60_000;

/**
 * How long to wait between checks for a friend's edits, given the time since
 * anything last happened here. A tab left open overnight must not keep the
 * database awake, so checks slow down and then stop until someone's back.
 */
export function pollDelay(quietFor: number): number | null {
  if (quietFor < 2 * MINUTE) return 3000;
  if (quietFor < 10 * MINUTE) return 15_000;
  return null;
}
