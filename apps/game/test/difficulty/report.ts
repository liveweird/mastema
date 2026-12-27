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

/** The shares of what last took the player's health in the fights that he did not survive. */
function deathsOf(records: readonly FightRecord[]): string {
  const dead = records.flatMap(({ deeds: [he] }) => (he && he.healthLeft === 0 ? [he] : []));
  if (dead.length === 0) return '';
  const by = new Map<string, number>();
  for (const { lastHarm } of dead) {
    const what = lastHarm ?? 'nothing';
    by.set(what, (by.get(what) ?? 0) + 1);
  }
  const most = [...by]
    .sort(([a, many], [b, more]) => more - many || a.localeCompare(b))
    .slice(0, 3);
  const shares = most.map(
    ([what, n]) => `${what} ${String(Math.round((100 * n) / dead.length))} %`,
  );
  return `; died by ${shares.join(', ')}`;
}

/**
 * Of the player's arrows: what became of those of each shot, and of each quiver what is left at the
 * end and in how many fights it was once empty. Nothing for one who has no bow.
 */
function arrowsSaid(records: readonly FightRecord[]): string {
  const [first] = records[0]?.deeds ?? [];
  const sum = (of: (deeds: Deeds) => number): number =>
    records.reduce((total, { deeds: [he] }) => total + (he ? of(he) : 0), 0);
  const share = (part: number, of: number): string => `${String(Math.round((100 * part) / of))} %`;
  const shots = Object.keys(first?.shots ?? {}).flatMap((id) => {
    const loosed = sum(({ shots: its }) => its[id]?.loosed ?? 0);
    if (loosed === 0) return [];
    const hits = sum(({ skills }) => skills[id]?.hits ?? 0);
    const blocked = sum(({ shots: its }) => its[id]?.blocked ?? 0);
    return (
      `${id} ${share(hits, loosed)} hit, ${share(blocked, loosed)} blocked, ` +
      `${share(loosed - hits - blocked, loosed)} missed`
    );
  });
  const quivers = Object.keys(first?.quivers ?? {}).map((kind) => {
    const left = sum(({ quivers: its }) => its[kind]?.left ?? 0) / records.length;
    const dry = sum(({ quivers: its }) => (its[kind]?.ranDry ? 1 : 0));
    return `${kind} ${left.toFixed(1)} (dry in ${((100 * dry) / records.length).toFixed(1)} %)`;
  });
  return (
    (shots.length > 0 ? `; shots: ${shots.join('; ')}` : '') +
    (quivers.length > 0 ? `; left at the end: ${quivers.join(', ')}` : '')
  );
}

/**
 * The line of a class other than the Warrior: `lineOf`, and of the player how often the opening came
 * off, what each skill did a fight, what became of his arrows, how he died and how long the fights
 * took.
 */
export function classLineOf(
  report: Report,
  records: readonly FightRecord[],
  seconds: number,
  watched = false,
): string {
  const each = (of: (deeds: Deeds) => number): number =>
    records.reduce((sum, { deeds: [he] }) => sum + (he ? of(he) : 0), 0) / records.length;
  const tried = records.filter(({ cameOff }) => cameOff !== undefined);
  const came = tried.filter(({ cameOff }) => cameOff).length;
  const opening =
    tried.length > 0 ? `; opening came off ${((100 * came) / tried.length).toFixed(1)} %` : '';
  const skills = Object.keys(records[0]?.deeds[0]?.skills ?? {})
    .filter((id) => each(({ skills: its }) => its[id]?.uses ?? 0) > 0)
    .map((id) => {
      const uses = each(({ skills: its }) => its[id]?.uses ?? 0);
      const hits = each(({ skills: its }) => its[id]?.hits ?? 0);
      const damage = each(({ skills: its }) => its[id]?.damage ?? 0);
      return `${id} ${uses.toFixed(2)} uses ${hits.toFixed(2)} hits ${damage.toFixed(1)} damage`;
    });
  const { tenth, median, ninetieth } = report.seconds;
  return (
    `${lineOf(report, seconds, watched)}${opening}; a fight: ${skills.join(', ')}, ` +
    `${each(({ ambushes }) => ambushes).toFixed(2)} ambushes${arrowsSaid(records)}` +
    `${deathsOf(records)}; ` +
    `fights ${String(Math.round(median))} s (${String(Math.round(tenth))} to ` +
    `${String(Math.round(ninetieth))})`
  );
}
