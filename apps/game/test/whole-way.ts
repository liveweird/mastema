// Takes the player of a dungeon through it with everyone awake, by commands alone, as a person would:
// he walks by the walker, dresses his wounds, picks up his torch again, takes the treasure that he
// came for and leaves by the grate. While somebody whom he knows of hunts him, the brain of his
// personality has him (`handOver`), so a blow or a body that keeps him from walking on brings the
// brain in. Whatever else holds him is not worked round: the errand is given up, which is told. The
// proof (`tests/proof/`) and the measure (`difficulty/whole.ts`) both go through this.
import type { Dungeon } from '@mastema/dungeon-gen';
import {
  actionOf,
  awareness,
  type Command,
  describeCombat,
  effectsOf,
  type Point,
  type Sim,
  step,
  TICKS_PER_SECOND,
  treasureOf,
} from '@mastema/sim';
import { handOver } from '@mastema/sim/testing';

import { CHARACTERS, CONTENT, EFFECTS, entry, PIECES } from '../src/content';
import { createFight, type FightContent } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { thrownOf } from '../src/flight';
import { boxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { walking } from './walker';

/** One thing that he sets out to do, at one place. */
export interface Errand {
  /** What it is, for a failure. */
  readonly what: string;
  readonly at: Point;
  /** To come by the place, to take the treasure of this number there, or to leave. */
  readonly work: 'pass' | 'leave' | number;
  /** For leaving: what his hand goes to there. */
  readonly grate?: Point;
}

/** The way out and nothing else: by the shortest way, for that is what the paths give. */
export function wayOut({ plan, room }: Dungeon): Errand[] {
  const mark = plan.marks.find((each) => each.mark === 'exit');
  const [exit] = room.exits;
  if (!mark || !exit) throw new Error('A dungeon has a way out');
  return [{ what: 'leave by the grate', at: mark.position, work: 'leave', grate: exit.centre }];
}

/** How far inside a room the place lies that is taken for one of its doorways, in metres. */
const INSIDE = 0.6;

/** Where to walk to in a room: its treasure or its middle, or else just inside each doorway of it. */
function errandsIn({ plan, room }: Dungeon, placed: number): Errand[] {
  const template = plan.templates[placed];
  if (!template) throw new Error(`The plan has no template ${String(placed)}`);
  const what = `${template.template} ${String(placed)}`;
  const marked = (mark: 'treasure' | 'middle') =>
    plan.marks.find((each) => each.placed === placed && each.mark === mark)?.position;
  const treasure = marked('treasure');
  if (treasure) {
    const place = room.treasures.findIndex(({ position }) => position === treasure);
    return [{ what: `the treasure of the ${what}`, at: treasure, work: place }];
  }
  const middle = marked('middle');
  if (middle) return [{ what: `the middle of the ${what}`, at: middle, work: 'pass' }];
  const area = room.areas[placed];
  return room.doorways.flatMap(({ between, centre, size }) => {
    if (!area || !between.includes(placed)) return [];
    // A doorway is thin the way that one goes through it.
    const long = size.x < size.z ? 'x' : 'z';
    const at = { x: centre.x, y: centre.y - size.y / 2, z: centre.z };
    at[long] += Math.sign(area.centre[long] - centre[long]) * INSIDE;
    const floor = plan.joins.find(
      ({ ends }) =>
        between.includes(ends[0].placed) &&
        between.includes(ends[1].placed) &&
        ends.some((end) => end.placed === placed),
    )?.at.y;
    return [{ what: `a doorway of the ${what}`, at: { ...at, y: floor ?? at.y }, work: 'pass' }];
  });
}

/**
 * Every room of the dungeon, each side room with its treasure, and then the way out: down the joins
 * from the entrance, the part that leads to the exit last.
 */
export function everyRoom(dungeon: Dungeon): Errand[] {
  const { templates, joins } = dungeon.plan;
  const part = (of: string): number => templates.findIndex((each) => each.part === of);
  const seen = new Set<number>();
  /** The rooms from this one on, and whether the exit is among them. */
  const from = (placed: number): { order: number[]; exit: boolean } => {
    seen.add(placed);
    const next = joins.flatMap(({ ends: [a, b] }) => {
      if (a.placed === placed) return [b.placed];
      return b.placed === placed ? [a.placed] : [];
    });
    const branches: { order: number[]; exit: boolean }[] = [];
    for (const other of next) if (!seen.has(other)) branches.push(from(other));
    branches.sort((a, b) => Number(a.exit) - Number(b.exit));
    return {
      order: [placed, ...branches.flatMap(({ order }) => order)],
      exit: placed === part('exit') || branches.some(({ exit }) => exit),
    };
  };
  const rooms = from(part('entrance')).order;
  return [...rooms.flatMap((placed) => errandsIn(dungeon, placed)), ...wayOut(dungeon)];
}

/** How near is near enough to a place that he only comes by, in metres. */
const BY = 1;
/** So near to his torch he stops for it: his hand reaches further. */
const AT_THE_TORCH = 1;
/** How far up or down a place counts as on his floor, in metres. */
const LEVEL = 0.6;
/** How long he turns to a thing before his hand goes to it, and the longest that a work takes. */
const TURNS = 30;
const WORKS = 4 * TICKS_PER_SECOND;
/** How often he tries a thing before he gives it up. */
const TRIES = 4;
/** The longest that one errand may take him, his fights aside: no walk here takes half of it. */
const FOR_AN_ERRAND = 3 * 60 * TICKS_PER_SECOND;
/** The longest that one fight may last. */
const FOR_A_FIGHT = 5 * 60 * TICKS_PER_SECOND;
/** The longest that a whole way may last. */
const FOR_THE_WAY = 40 * 60 * TICKS_PER_SECOND;

/** What he gives, tick for tick, until the thing is done or given up. */
type Doing = Generator<readonly Command[], void, void>;

const stand: Command = { kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' };
const hand: Command = { kind: 'interact', character: 0 };
const aimAt = ({ x, z }: Point): Command => ({ kind: 'aim', character: 0, x, z });

const flat = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);
const isNear = (from: Point, to: Point, within: number): boolean =>
  flat(from, to) <= within && Math.abs(from.y - to.y) < LEVEL;

function he(sim: Sim): Sim['characters'][number] {
  const found = sim.characters[0];
  if (!found) throw new Error('Nobody is there to go');
  return found;
}

function* wait(ticks: number): Doing {
  for (let i = 0; i < ticks; i++) yield [];
}

/** Waits until he is free again. */
function* untilFree(sim: Sim): Doing {
  for (let i = 0; i < WORKS && actionOf(sim, 0).kind !== 'free'; i++) yield [];
}

/** Walks until he is so near to the place, or as far as the walker takes him. */
function* comeBy(sim: Sim, to: Point, within: number): Doing {
  const { position } = he(sim);
  const way = walking(sim, to);
  for (let next = way.next(); !next.done; next = way.next()) {
    if (isNear(position, to, within)) break;
    yield next.value;
  }
  yield [stand];
}

/** Stands, turns to the thing and puts his hand to it, until it is done or he gives it up. */
function* putHandTo(sim: Sim, thing: Point, done: () => boolean): Doing {
  for (let tries = 0; tries < TRIES && !done(); tries++) {
    yield [stand, aimAt(thing)];
    yield* wait(TURNS);
    yield [hand];
    yield* wait(2);
    yield* untilFree(sim);
  }
}

/** Uses a skill and waits for its end. */
function* use(sim: Sim, skill: string): Doing {
  yield [stand, { kind: 'use', character: 0, skill }];
  yield* wait(2);
  yield* untilFree(sim);
}

/** Whether something lies on him that a bandage takes away, and he has one. */
function wantsBandage(sim: Sim): boolean {
  const wounded = effectsOf(sim, 0).some(({ effect }) => entry(EFFECTS, effect).bandage);
  return wounded && describeCombat(sim, 0).supplies.bandages > 0;
}

/** His torch where it lies on the floor, if it does. */
function lostTorch(sim: Sim): Sim['lights'][number] | undefined {
  return sim.lights.find(
    (light) => light.lastCarrier === 0 && light.carriedBy === null && !thrownOf(light),
  );
}

/** Those who hunt him and of whom he knows: he has noticed them, and they are alerted to him. */
export function huntersOf(sim: Sim): number[] {
  const { stats } = he(sim);
  const hunters: number[] = [];
  for (const { id, dead, stats: its } of sim.characters) {
    if (dead || its.side === stats.side) continue;
    if (awareness(sim, id, 0).stage !== 'alerted') continue;
    const { stage } = awareness(sim, 0, id);
    if (stage !== 'unaware' && stage !== 'gaveUp') hunters.push(id);
  }
  return hunters;
}

/** How a way ended. */
export interface Way {
  /** `left`, `dead`, or why he got no further. */
  readonly end: string;
  readonly ticks: number;
  /** The errands that he did not do, each in words; the way out is told by `end`. */
  readonly missed: readonly string[];
}

/** One tick of a way, after it has run. `hunters` went into it, and `brain` says who had him. */
export type Seen = (sim: Sim, hunters: readonly number[], brain: boolean) => void;

/**
 * Takes him through the errands in their order, in a run at tick 0. It ends when he has left, when
 * the run is over, or when an errand, a fight or the whole way has taken longer than it may.
 */
export function goThrough(sim: Sim, errands: readonly Errand[], seen: Seen = () => undefined): Way {
  const self = he(sim);
  const { position } = self;
  const passed = new Set<Errand>();
  const missed = new Set<Errand>();
  const isDone = (errand: Errand): boolean => {
    if (errand.work === 'leave') return false;
    return errand.work === 'pass' ? passed.has(errand) : treasureOf(sim, errand.work) !== -1;
  };
  let tries = 0;
  let spent = 0;
  let current: Errand | undefined;
  let torchGivenUp = false;

  let left = false;
  function* doErrand(errand: Errand): Doing {
    if (errand.work === 'pass') {
      yield* comeBy(sim, errand.at, BY);
      if (isNear(position, errand.at, BY)) passed.add(errand);
    } else if (errand.work === 'leave') {
      yield* comeBy(sim, errand.at, 0);
      yield* putHandTo(sim, errand.grate ?? errand.at, () => left);
    } else {
      const work = errand.work;
      yield* comeBy(sim, errand.at, 0);
      yield* putHandTo(sim, errand.at, () => treasureOf(sim, work) !== -1);
    }
    // Only a try that was not broken off counts.
    if (!isDone(errand) && ++tries >= TRIES) missed.add(errand);
  }

  /** What he does next of his own, or `null` when nothing is left. */
  function choose(): Doing | null {
    if (wantsBandage(sim)) return use(sim, 'bandage');
    const torch = lostTorch(sim);
    if (torch && !torchGivenUp) {
      return (function* fetch() {
        yield* comeBy(sim, torch.position, AT_THE_TORCH);
        yield* putHandTo(sim, torch.position, () => torch.carriedBy === 0);
        torchGivenUp = torch.carriedBy !== 0;
      })();
    }
    const errand = errands.find((each) => !isDone(each) && !missed.has(each));
    if (!errand) return null;
    if (errand !== current) {
      current = errand;
      tries = 0;
      spent = 0;
    }
    return doErrand(errand);
  }

  let doing: Doing | null = null;
  let brain = false;
  let fought = 0;
  // The way that he walks, as his last move said; 0, 0 while he stands.
  const heading = { x: 0, z: 0 };
  let end = '';

  /** The commands of one tick of his own, or `null` when there is nothing left to do. */
  const own = (): readonly Command[] | null => {
    if (current && ++spent > FOR_AN_ERRAND) end = `did not get to ${current.what}`;
    let next = doing?.next();
    while (!next || next.done) {
      doing = choose();
      if (!doing) return null;
      next = doing.next();
    }
    return next.value;
  };

  while (end === '') {
    const hunters = huntersOf(sim);
    const commands: Command[] = [];
    if (hunters.length > 0 || (brain && actionOf(sim, 0).kind !== 'free')) {
      if (!brain) handOver(sim, 0, 'brain');
      brain = true;
      doing = null;
      Object.assign(heading, { x: 0, z: 0 });
      if (++fought > FOR_A_FIGHT) end = 'a fight that does not end';
    } else {
      if (brain) {
        handOver(sim, 0, 'player');
        brain = false;
        fought = 0;
        commands.push({ kind: 'guard', character: 0, up: false }, stand);
      }
      const given = own();
      if (!given) break;
      commands.push(...given);
      for (const command of given) {
        if (command.kind !== 'move') continue;
        heading.x = command.x;
        heading.z = command.z;
      }
      // He looks where he goes, as one who plays does.
      if ((heading.x !== 0 || heading.z !== 0) && !given.some(({ kind }) => kind === 'aim')) {
        commands.push(
          aimAt({ x: position.x + 3 * heading.x, y: 0, z: position.z + 3 * heading.z }),
        );
      }
    }
    step(sim, commands);
    for (const event of sim.events) if (event.kind === 'left') left = true;
    seen(sim, hunters, brain);
    if (left) end = 'left';
    else if (self.dead) end = 'dead';
    else if (end === '' && sim.tick >= FOR_THE_WAY) end = 'the way took too long';
  }
  return {
    end: end || 'nothing left to do, and still inside',
    ticks: sim.tick,
    missed: errands
      .filter((each) => !isDone(each) && each.work !== 'leave')
      .map(({ what }) => what),
  };
}

/** So much health that nothing in a dungeon takes it all. */
const UNDYING = 1_000_000;

/** The content with a Warrior who cannot die: a copy, and no rule is another. */
function undyingContent(): FightContent {
  const warrior = entry(CHARACTERS, 'warrior');
  const characters = { ...CHARACTERS, [warrior.id]: { ...warrior, health: UNDYING } };
  return { ...CONTENT, characters };
}

export interface Journey {
  readonly dungeon: Dungeon;
  readonly sim: Sim;
  readonly way: Way;
}

export interface Setting {
  readonly errands: (dungeon: Dungeon) => readonly Errand[];
  readonly undying?: boolean;
  readonly seen?: (dungeon: Dungeon) => Seen;
}

/** The dungeon of a seed with everyone in it awake, in the game's own world, from start to end. */
export async function playDungeon(
  seed: number,
  { errands, undying = false, seen }: Setting,
): Promise<Journey> {
  const dungeon = dungeonOf(seed);
  const world = await createWorld(boxesOf(dungeon.room, PIECES));
  try {
    const content = undying ? undyingContent() : CONTENT;
    const sim = createFight(dungeon.room, seed, world, content);
    const way = goThrough(sim, errands(dungeon), seen?.(dungeon));
    return { dungeon, sim, way };
  } finally {
    world.destroy();
  }
}
