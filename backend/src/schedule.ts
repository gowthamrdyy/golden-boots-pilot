type Slot = { start: string; end: string };
export function weeklySlots(a: Slot & { weeks: number }): Slot[] {
  const duration = Date.parse(a.end) - Date.parse(a.start);
  if (
    !Number.isFinite(duration) ||
    duration < 900000 ||
    duration > 10800000 ||
    Date.parse(a.start) <= Date.now() ||
    !Number.isInteger(a.weeks) ||
    a.weeks < 1 ||
    a.weeks > 8
  )
    throw Error('time');
  return Array.from({ length: a.weeks }, (_, i) => {
    const ms = Date.parse(a.start) + i * 604800000;
    return {
      start: new Date(ms).toISOString(),
      end: new Date(ms + duration).toISOString(),
    };
  });
}
export function overlaps(
  r: Record<string, unknown>,
  slots: Slot[],
  player: string,
  tutor: string,
) {
  return (
    (r.player_id === player || r.tutor_id === tutor) &&
    (!r.expires_at || Date.parse(String(r.expires_at)) > Date.now()) &&
    slots.some(
      (x) =>
        Date.parse(String(r.start_at ?? r.proposed_start)) <
          Date.parse(x.end) &&
        Date.parse(String(r.end_at ?? r.proposed_end)) > Date.parse(x.start),
    )
  );
}
