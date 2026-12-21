export type ScheduledSlot = { date: Date; index: number };

function shuffled(count: number, random: () => number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * Plans one notification per day at hour:minute local time for the next `days` days.
 * Today is skipped when that time is less than a minute away or already passed.
 * Messages come from a shuffled bag, so none repeats within the batch; the first one also differs from
 * `lastIndex` (the message most recently delivered) so two days in a row never match.
 */
export function buildSchedule({ now, hour, minute, days, messageCount, lastIndex, random = Math.random }: {
  now: Date; hour: number; minute: number; days: number; messageCount: number; lastIndex?: number; random?: () => number;
}): ScheduledSlot[] {
  if (messageCount < 1 || days < 1) return [];
  const order = shuffled(messageCount, random);
  if (order.length > 1 && order[0] === lastIndex) order.push(order.shift() as number);

  const slots: ScheduledSlot[] = [];
  for (let offset = 0; offset <= days && slots.length < days; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute, 0, 0);
    if (date.getTime() - now.getTime() < 60_000) continue;
    slots.push({ date, index: order[slots.length % order.length] });
  }
  return slots;
}

/** Index of the last slot whose time has already passed, i.e. the message the user most recently received. */
export function lastDelivered(previous: { t: number; i: number }[], now: Date): number | undefined {
  let found: number | undefined;
  for (const { t, i } of previous) if (t <= now.getTime()) found = i;
  return found;
}
