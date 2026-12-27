// What a batch of fights says in sum. The same fights give the same report, byte for byte, so it
// holds no time of day and not how long it took.
import { TICKS_PER_SECOND } from '@mastema/sim';

import { type Deeds, type FightRecord, type Verb, VERBS } from './batch';

/** The spread of a number over the fights. */
export interface Spread {
  readonly tenth: number;
  readonly median: number;
  readonly ninetieth: number;
}

/** What one fighter did over all the fights. */
export interface SideReport {
  readonly character: string;
  /** Over the fights that it survived. */
  readonly healthLeft: Spread;
  /** How often it did each, a fight, and in how many of the fights it did. */
  readonly verbs: Readonly<Record<Verb, { readonly perFight: number; readonly fights: number }>>;
  readonly skills: Readonly<
    Record<
      string,
      {
        readonly perFight: number;
        readonly fights: number;
        /** The share of its uses that hit. */
        readonly hits: number;
        /** The health it took, a fight. */
        readonly damage: number;
        /** Its share of all the damage that this fighter did. */
        readonly ofDamage: number;
      }
    >
  >;
}

export interface Report {
  /** The kind of fight, as `kinds.ts` names it. */
  readonly kind: string;
  readonly fights: number;
  readonly won: number;
  /** In percent, with how far off it may be: the real rate lies within it 19 times out of 20. */
  readonly rate: number;
  readonly margin: number;
  readonly timedOut: number;
  /** From the first tick to the last, and from when one knew of the other. */
  readonly seconds: Spread;
  readonly secondsOfFighting: Spread;
  /** The share of the fights that are over within 15 s, and that take more than 40 s. */
  readonly under15s: number;
  readonly over40s: number;
  /** By character id. */
  readonly sides: readonly SideReport[];
}

const round = (value: number, places: number): number => Number(value.toFixed(places));

export function spreadOf(values: readonly number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share: number): number =>
    round(sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0, 1);
  return { tenth: at(0.1), median: at(0.5), ninetieth: at(0.9) };
}

/** A share won in percent, with how far off it may be: see `Report`. */
export function rateOf(won: number, of: number): { rate: number; margin: number } {
  const share = won / of;
  return {
    rate: round(100 * share, 1),
    margin: round(196 * Math.sqrt((share * (1 - share)) / of), 1),
  };
}

const shareOf = <T>(items: readonly T[], holds: (item: T) => boolean): number =>
  round(items.filter(holds).length / items.length, 3);

function sideReport(all: readonly Deeds[]): SideReport {
  const [first] = all;
  if (!first) throw new Error('There were no fights');
  const sum = (of: (deeds: Deeds) => number): number =>
    all.reduce((total, deeds) => total + of(deeds), 0);
  const within = (of: (deeds: Deeds) => number) => ({
    perFight: round(sum(of) / all.length, 2),
    fights: all.filter((deeds) => of(deeds) > 0).length,
  });
  const ids = Object.keys(first.skills);
  const dealt = (deeds: Deeds, id: string): number => deeds.skills[id]?.damage ?? 0;
  const inAll = ids.reduce((total, id) => total + sum((deeds) => dealt(deeds, id)), 0);
  return {
    character: first.character,
    healthLeft: spreadOf(all.map(({ healthLeft }) => healthLeft).filter((left) => left > 0)),
    verbs: Object.fromEntries(
      VERBS.map((verb) => [verb, within(({ verbs }) => verbs[verb])]),
    ) as SideReport['verbs'],
    skills: Object.fromEntries(
      ids.map((id) => {
        const uses = sum(({ skills }) => skills[id]?.uses ?? 0);
        const hits = sum(({ skills }) => skills[id]?.hits ?? 0);
        const damage = sum((deeds) => dealt(deeds, id));
        return [
          id,
          {
            ...within(({ skills }) => skills[id]?.uses ?? 0),
            hits: round(hits / Math.max(1, uses), 3),
            damage: round(damage / all.length, 1),
            ofDamage: round(damage / Math.max(1, inAll), 3),
          },
        ];
      }),
    ),
  };
}

/** `side` is the one whose victories count as won. */
export function reportOn(kind: string, side: string, records: readonly FightRecord[]): Report {
  const fights = records.length;
  const won = records.filter(({ winner }) => winner === side).length;
  const seconds = (ticks: number): number => ticks / TICKS_PER_SECOND;
  return {
    kind,
    fights,
    won,
    ...rateOf(won, fights),
    timedOut: records.filter(({ timedOut }) => timedOut).length,
    seconds: spreadOf(records.map(({ ticks }) => seconds(ticks))),
    secondsOfFighting: spreadOf(records.map(({ ticks, metAt }) => seconds(ticks - metAt))),
    under15s: shareOf(records, ({ ticks, metAt }) => seconds(ticks - metAt) < 15),
    over40s: shareOf(records, ({ ticks, metAt }) => seconds(ticks - metAt) > 40),
    sides: (records[0]?.deeds ?? []).map((_, id) =>
      sideReport(
        records.map(({ deeds }) => {
          const its = deeds[id];
          if (!its) throw new Error(`A fight is missing character ${String(id)}`);
          return its;
        }),
      ),
    ),
  };
}

/** The one line for a pull request. `watched`: its rate cannot fail the run. */
export function lineOf(
  { kind, fights, won, rate, margin, timedOut }: Report,
  seconds: number,
  watched = false,
): string {
  const whole = (value: number): string => value.toLocaleString('en-GB');
  return (
    `${kind}: ${whole(won)} of ${whole(fights)} won, ${rate.toFixed(1)} % ±${margin.toFixed(1)}, ` +
    `${whole(timedOut)} timed out, ${String(Math.round(seconds))} s${watched ? ' (watched)' : ''}`
  );
}
