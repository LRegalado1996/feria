import { secondsUntilNextBusinessDay } from "@/lib/utils/format";

/**
 * The lifetime of a read made at `now`: fresh for an hour at most, and
 * never past the next midnight in the store's time zone, when a banner, an
 * announcement or a promotion may start or end its days (FER-020,
 * FER-092). Going stale is not expiring: the first request after midnight
 * is still answered from the stale entry while it regenerates, so one
 * visitor may see yesterday's banner or mark; the next one gets today's,
 * without anyone touching the admin. `expire` stays a day on purpose:
 * clamping it to midnight too would turn the read into a dynamic hole in
 * the last minutes before midnight (an accepted decision, FER-020).
 */
export function dayLife(now: Date) {
  return {
    expire: 86_400,
    revalidate: Math.min(3600, secondsUntilNextBusinessDay(now)),
  };
}
