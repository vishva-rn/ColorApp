// Pick two distinct drawings in each group of six without changing display order.
export function selectEventRewardDrawings(drawings: readonly { id: string }[], random = Math.random) {
  const selected = new Set<string>();
  for (let offset = 0; offset < drawings.length; offset += 6) {
    const group = drawings.slice(offset, offset + 6);
    const count = Math.floor(group.length / 3);
    for (let index = 0; index < count; index++) {
      const pick = index + Math.floor(random() * (group.length - index));
      [group[index], group[pick]] = [group[pick], group[index]];
      selected.add(group[index].id);
    }
  }
  return selected;
}
