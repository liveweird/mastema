// Which fights are worth keeping: the shortest few that together show everything.
import { type FightRecord, MOMENTS } from './batch';

/** How many fights are kept. */
const MOST = 3;

/** What one fight shows: who won it, and what each of the two did and what befell it. */
function shownBy({ winner, deeds }: FightRecord): string[] {
  const did = deeds.flatMap(({ character, verbs, skills }) => [
    ...Object.entries(verbs).flatMap(([verb, times]) =>
      times > 0 ? [`${character}: ${verb}`] : [],
    ),
    ...Object.entries(skills).flatMap(([skill, { uses }]) =>
      uses > 0 ? [`${character}: ${skill}`] : [],
    ),
  ]);
  const befell = MOMENTS.filter((moment) => deeds.some(({ moments }) => moments[moment] > 0));
  return [`won by ${winner ?? 'nobody'}`, ...did, ...befell];
}

/**
 * All that has to be shown, whatever the fights: `sides` are those that have to win one, and
 * `without` the skills that other fights show.
 */
function neededIn(
  [first]: readonly FightRecord[],
  sides: readonly string[],
  without: readonly string[],
): string[] {
  if (!first) throw new Error('There are no fights');
  return [
    ...sides.map((side) => `won by ${side}`),
    ...first.deeds.flatMap(({ character, verbs, skills }) =>
      [...Object.keys(verbs), ...Object.keys(skills)]
        .filter((deed) => !without.includes(deed))
        .map((deed) => `${character}: ${deed}`),
    ),
    ...MOMENTS,
  ];
}

/** The fewest ticks in all, over every choice of up to `MOST` fights. Throws when none shows all. */
export function chosenOf<T extends FightRecord>(
  records: readonly T[],
  {
    sides = ['adventurers', 'greenskins'],
    without = [],
  }: { readonly sides?: readonly string[]; readonly without?: readonly string[] } = {},
): T[] {
  const needed = neededIn(records, sides, without);
  const all = 2 ** needed.length - 1;
  // One bit for each thing. Of the fights that show the same, only the shortest matters.
  const shortest = new Map<number, T>();
  for (const record of [...records].sort((a, b) => a.ticks - b.ticks)) {
    const shown = shownBy(record);
    const bits = needed.reduce((sum, need, bit) => sum + (shown.includes(need) ? 2 ** bit : 0), 0);
    if (!shortest.has(bits)) shortest.set(bits, record);
  }
  const candidates = [...shortest];
  let best: T[] = [];
  let least = Infinity;
  const extend = (from: number, bits: number, ticks: number, picked: T[]): void => {
    if (bits === all) {
      best = picked;
      least = ticks;
      return;
    }
    if (picked.length === MOST) return;
    for (let index = from; index < candidates.length; index += 1) {
      const [its, record] = candidates[index] ?? [];
      if (its === undefined || !record) continue;
      // They are in the order of their length, so no later one is shorter.
      if (ticks + record.ticks >= least) return;
      extend(index + 1, bits | its, ticks + record.ticks, [...picked, record]);
    }
  };
  extend(0, 0, 0, []);
  if (best.length === 0) {
    const shown = new Set(records.flatMap(shownBy));
    const never = needed.filter((need) => !shown.has(need));
    throw new Error(
      `No ${String(MOST)} of ${String(records.length)} fights show everything` +
        (never.length > 0 ? `: none shows ${never.join(', ')}` : ''),
    );
  }
  return best;
}
