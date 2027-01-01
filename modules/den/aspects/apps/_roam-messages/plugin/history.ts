import type { EntryId } from "@earendil-works/pi-durable";
type Entry = {
  id: EntryId;
  kind: string;
  data?: { author?: { kind: string; person?: string } };
};
export function own(
  items: readonly unknown[],
  person: string,
  kinds: string[],
) {
  return (items as Entry[])
    .filter(
      (e) =>
        kinds.includes(e.kind) &&
        e.data?.author?.kind === "person" &&
        e.data.author.person === person,
    )
    .map((e) => e.id);
}
export async function previous(
  before: number,
  select: (items: unknown[]) => EntryId[],
  page: (end: EntryId) => Promise<{ items: unknown[]; more: boolean }>,
) {
  while (before > 1) {
    const { items, more } = await page((before - 1) as EntryId);
    const found = select(items).at(-1);
    if (found) return found;
    const first = (items[0] as Entry | undefined)?.id;
    if (!more || !first || first >= before) break;
    before = first;
  }
  return undefined;
}
