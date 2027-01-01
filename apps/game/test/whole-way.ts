// Takes the player of a dungeon through it with everyone awake, by commands alone, as a person would:
// he walks by the walker, dresses his wounds, picks up his torch again, takes the treasure that he
// came for, the finds too where he is asked to, with what the dead have dropped, and leaves by the
// grate. While somebody whom he knows of hunts him, the brain of his personality has him
// (`handOver`), so a blow or a body that keeps him from walking on brings the brain in. Whatever else
// holds him is not worked round: the errand is given up, which is told. The player is the Warrior,
// unless a class is asked for, and his `Habits` say what one of another class does besides. The proof
// (`tests/proof/`) and the measure (`difficulty/whole.ts`) both go through this.
import type { Dungeon } from '@mastema/dungeon-gen';
import {
  actionOf,
  awareness,
  carriedIn,
  carriedOf,
  type Command,
  describeCombat,
  effectsOf,
  findOf,
  itemOfFind,
  liesAt,
  type Pace,
  type Point,
  type Sim,
  simOf,
  step,
  TICKS_PER_SECOND,
  treasureOf,
} from '@mastema/sim';
import { handOver } from '@mastema/sim/testing';

import type { PlayerClass } from '../src/classes';
import {
  BURNABLES,
  CHARACTERS,
  CONTENT,
  EFFECTS,
  entry,
  ITEMS,
  PIECES,
  POTION,
} from '../src/content';
import { type FightContent, setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import type { LevelName } from '../src/level';
import { thrownOf } from '../src/flight';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { withPotions } from './rooms';
import { walking } from './walker';

/** One thing that he sets out to do, at one place. */
export interface Errand {
  /** What it is, for a failure. */
  readonly what: string;
  readonly at: Point;
  /** To come by the place, to take the treasure of this number or the find there, or to leave. */
  readonly work: 'pass' | 'leave' | number | { readonly find: number };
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

/** What lies in a room to be picked up. */
function findsIn({ plan, room }: Dungeon, placed: number): Errand[] {
  return plan.marks.flatMap((mark) => {
    if (mark.placed !== placed || mark.mark !== 'find') return [];
    const find = room.finds.findIndex(({ position }) => position === mark.position);
    const item = room.finds[find]?.item;
    if (item === undefined) return [];
    const where = `${plan.templates[placed]?.template ?? ''} ${String(placed)}`;
    const what = `the ${entry(ITEMS, item).name.toLowerCase()} of the ${where}`;
    return [{ what, at: mark.position, work: { find } }];
  });
}

/** The healing potions of a room. */
function potionsIn(dungeon: Dungeon, placed: number): Errand[] {
  return findsIn(dungeon, placed).filter(
    ({ work }) => typeof work === 'object' && dungeon.room.finds[work.find]?.item === POTION,
  );
}

/**
 * Every room of the dungeon, each side room with its treasure, and then the way out: down the joins
 * from the entrance, the part that leads to the exit last. `inRoom` gives what there is to do in one.
 */
export function everyRoom(dungeon: Dungeon, inRoom = errandsIn): Errand[] {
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
  return [...rooms.flatMap((placed) => inRoom(dungeon, placed)), ...wayOut(dungeon)];
}

/** What the guards hold. Where each lies, `goThrough` asks once its holder has fallen. */
function drops({ room }: Dungeon): Errand[] {
  return room.finds.flatMap(({ item, position, heldBy }, find) => {
    if (heldBy === null) return [];
    const whose = `the ${room.spawns[heldBy]?.character ?? ''} ${String(heldBy)}`;
    const what = `the ${entry(ITEMS, item).name.toLowerCase()} of ${whose}`;
    return [{ what, at: position, work: { find } }];
  });
}

/**
 * `everyRoom`, with each find taken after all else of its room, and before the way out what those who
 * are dead by then have dropped. It is the proof's alone: the way that is measured stays as it was.
 */
export function everyRoomAndFinds(dungeon: Dungeon): Errand[] {
  const way = everyRoom(dungeon, (of, placed) => [
    ...errandsIn(of, placed),
    ...findsIn(of, placed),
  ]);
  return [...way.slice(0, -1), ...drops(dungeon), ...way.slice(-1)];
}

/**
 * The healing potions, room by room as in `everyRoom`, and then the way out. The treasure and the
 * elixirs stay where they are.
 */
export const byThePotions = (dungeon: Dungeon): Errand[] => everyRoom(dungeon, potionsIn);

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
export type Doing = Generator<readonly Command[], void, void>;

/** After each tick of a way. `hunters` went into it, and `brain` says who had him. */
export type Seen = (sim: Sim, hunters: readonly number[], brain: boolean) => void;

/**
 * A `Seen` of the way alone, told as well what the way itself gave the tick. While the brain has
 * him, `commandsOf` tells the rest.
 */
export type Watched = (
  sim: Sim,
  hunters: readonly number[],
  brain: boolean,
  commands: readonly Command[],
) => void;

/** What one of another class does on his way beside what the Warrior does. Each may be left out. */
export interface Habits {
  /** The pace at which he walks now. */
  readonly pace?: () => Pace;
  /** Whether he picks his torch up again where it lies. He does unless this says no. */
  readonly keepsTorch?: boolean;
  /** Whether he drinks his potions, between his fights. He does not unless this says so. */
  readonly drinks?: boolean;
  /** What he breaks off his way for, asked on each tick that is his, free and on the way. */
  readonly detour?: () => Doing | null;
  /** What breaks in on all that he does, asked on each tick that is his and on which he is free. */
  readonly breaksIn?: () => Doing | null;
  /** Whether the bot has him now, though nobody hunts him. */
  readonly keeps?: () => boolean;
  readonly seen?: Seen;
}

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
export function* comeBy(sim: Sim, to: Point, within: number, pace?: () => Pace): Doing {
  const { position } = he(sim);
  const way = walking(sim, to, pace);
  for (let next = way.next(); !next.done; next = way.next()) {
    if (isNear(position, to, within)) break;
    yield next.value;
  }
  yield [stand];
}

/**
 * Stands, turns to the thing and puts his hand to it, until it is done or he gives it up. A web over
 * the thing takes the first press, and the next takes what is under it.
 */
export function* putHandTo(sim: Sim, thing: Point, done: () => boolean): Doing {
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

/** Whether he has a potion, and so much health is missing that nothing of it would be wasted. */
function wantsPotion(sim: Sim): boolean {
  const heals = entry(ITEMS, POTION).drink?.heals ?? 0;
  const missing = he(sim).stats.health - describeCombat(sim, 0).health;
  return carriedOf(sim, 0, POTION) > 0 && missing >= heals;
}

/**
 * What he has to drink before he has room for the find of this errand, or `null`: the elixir that he
 * carries, or one of as many potions as he can carry, which in full health he cannot. A weapon is
 * not drunk, and he keeps his own in hand.
 */
function drinkForRoom(sim: Sim, { work }: Errand): string | null {
  if (typeof work !== 'object') return null;
  const item = itemOfFind(sim, work.find);
  if (item === null) return null;
  const { slot, most } = entry(ITEMS, item);
  if (slot === 'weapon') return null;
  if (slot === 'elixir') return carriedIn(sim, 0, 'elixir');
  const hurt = describeCombat(sim, 0).health < he(sim).stats.health;
  return hurt && carriedOf(sim, 0, item) >= most ? item : null;
}

/** Whether the find of this errand lies nowhere for now: its holder lives, or falls. */
function isHeld(sim: Sim, { work }: Errand): boolean {
  if (typeof work !== 'object') return false;
  return findOf(sim, work.find) === -1 && !liesAt(sim, work.find, { x: 0, y: 0, z: 0 });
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

/**
 * Takes him through the errands in their order, in a run at tick 0. It ends when he has left, when
 * the run is over, or when an errand, a fight or the whole way has taken longer than it may. What
 * his habits have him do is no part of an errand, and so not of its time.
 */
export function goThrough(
  sim: Sim,
  errands: readonly Errand[],
  seen: Watched = () => undefined,
  habits: Habits = {},
): Way {
  const self = he(sim);
  const { position } = self;
  const passed = new Set<Errand>();
  const missed = new Set<Errand>();
  const isDone = (errand: Errand): boolean => {
    const { work } = errand;
    if (work === 'leave') return false;
    if (work === 'pass') return passed.has(errand);
    return typeof work === 'number' ? treasureOf(sim, work) !== -1 : findOf(sim, work.find) !== -1;
  };
  let tries = 0;
  let spent = 0;
  let current: Errand | undefined;
  let torchGivenUp = false;
  // Whether what he is at is a habit of his, and not on the way to his errand; and whether that is
  // one that broke in.
  let aside = false;
  let broken = false;

  let left = false;
  const wantsToDrink = (): boolean => habits.drinks === true && wantsPotion(sim);
  function* doErrand(errand: Errand): Doing {
    if (errand.work === 'pass') {
      yield* comeBy(sim, errand.at, BY, habits.pace);
      if (isNear(position, errand.at, BY)) passed.add(errand);
    } else if (errand.work === 'leave') {
      yield* comeBy(sim, errand.at, 0, habits.pace);
      yield* putHandTo(sim, errand.grate ?? errand.at, () => left);
    } else {
      // A drop lies where its holder fell.
      const at = { ...errand.at };
      if (typeof errand.work === 'object') liesAt(sim, errand.work.find, at);
      yield* comeBy(sim, at, 0, habits.pace);
      yield* putHandTo(sim, at, () => isDone(errand));
    }
    // Only a try that was not broken off counts.
    if (!isDone(errand) && ++tries >= TRIES) missed.add(errand);
  }

  /** What he does next of his own, or `null` when nothing is left. */
  function choose(): Doing | null {
    if (wantsBandage(sim)) return use(sim, 'bandage');
    if (wantsToDrink()) return use(sim, POTION);
    const torch = habits.keepsTorch === false ? undefined : lostTorch(sim);
    if (torch && !torchGivenUp) {
      return (function* fetch() {
        yield* comeBy(sim, torch.position, AT_THE_TORCH, habits.pace);
        yield* putHandTo(sim, torch.position, () => torch.carriedBy === 0);
        torchGivenUp = torch.carriedBy !== 0;
      })();
    }
    const errand = errands.find((each) => !isDone(each) && !missed.has(each) && !isHeld(sim, each));
    if (!errand) return null;
    if (errand !== current) {
      current = errand;
      tries = 0;
      spent = 0;
    }
    const drink = drinkForRoom(sim, errand);
    return drink === null ? doErrand(errand) : use(sim, drink);
  }

  let doing: Doing | null = null;
  let brain = false;
  let fought = 0;
  // The way that he walks, as his last move said; 0, 0 while he stands.
  const heading = { x: 0, z: 0 };
  let end = '';

  /** The commands of one tick of his own, or `null` when there is nothing left to do. */
  const own = (): readonly Command[] | null => {
    if (actionOf(sim, 0).kind === 'free' && !wantsBandage(sim) && !wantsToDrink()) {
      const breaking = broken ? null : habits.breaksIn?.();
      const habit = breaking ?? (aside ? null : habits.detour?.());
      if (habit) {
        doing = habit;
        aside = true;
        broken = Boolean(breaking);
      }
    }
    if (current && !aside && ++spent > FOR_AN_ERRAND) end = `did not get to ${current.what}`;
    let next = doing?.next();
    while (!next || next.done) {
      aside = false;
      broken = false;
      doing = choose();
      if (!doing) return null;
      next = doing.next();
    }
    return next.value;
  };

  while (end === '') {
    const hunters = huntersOf(sim);
    const commands: Command[] = [];
    const busy = brain && actionOf(sim, 0).kind !== 'free';
    if (hunters.length > 0 || busy || habits.keeps?.()) {
      if (!brain) handOver(sim, 0, 'brain');
      brain = true;
      doing = null;
      aside = false;
      broken = false;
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
    habits.seen?.(sim, hunters, brain);
    seen(sim, hunters, brain, commands);
    if (left) end = 'left';
    else if (self.dead) end = 'dead';
    else if (end === '' && sim.tick >= FOR_THE_WAY) end = 'the way took too long';
  }
  return {
    end: end || 'nothing left to do, and still inside',
    ticks: sim.tick,
    missed: errands
      .filter((each) => !isDone(each) && each.work !== 'leave' && !isHeld(sim, each))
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
  /** How many potions he starts with, in place of what his level has him carry. */
  readonly potions?: number;
  readonly seen?: (dungeon: Dungeon) => Watched;
  /** Left out, he is the Warrior. */
  readonly playerClass?: PlayerClass;
  readonly habits?: (dungeon: Dungeon, sim: Sim) => Habits;
  /** Told of the run before its first tick. */
  readonly begun?: (sim: Sim) => void;
  /** Left out, Normal. */
  readonly level?: LevelName | undefined;
}

/** The dungeon of a seed with everyone in it awake, in the game's own world, from start to end. */
export async function playDungeon(
  seed: number,
  { errands, undying = false, potions = 0, seen, playerClass, habits, begun, level }: Setting,
): Promise<Journey> {
  const dungeon = dungeonOf(seed, playerClass);
  const world = await createWorld(worldBoxesOf(dungeon.room, PIECES, BURNABLES));
  try {
    const content = undying ? undyingContent() : CONTENT;
    const setup = setupOf(dungeon.room, seed, content, level);
    const sim = simOf(potions > 0 ? withPotions(potions)(setup) : setup, world);
    begun?.(sim);
    const way = goThrough(sim, errands(dungeon), seen?.(dungeon), habits?.(dungeon, sim));
    return { dungeon, sim, way };
  } finally {
    world.destroy();
  }
}
