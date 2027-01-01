// What a brain is handed: its own body, what its senses showed one reaction ago, and what every
// fighter knows of the skills there are. Never the simulation. docs/design/ai.md says the same in
// words.
import type {
  CombatRules,
  Effect,
  GroupRules,
  Skill,
  UtilityPersonality,
} from '@mastema/contracts';

import { unitOf } from '../angles';
import type { SimCharacter, Stats } from '../characters';
import type { Fighter } from '../combat/actions';
import { isBlow, withinBlowHeight } from '../combat/areas';
import type { Active } from '../effects';
import { effectOf } from '../effects/stats';
import type { Fire } from '../fires';
import { ammunitionOf, shotHarm } from '../projectiles/ammunition';
import type { RunningAwareness } from '../senses/awareness';
import type { SeenFires } from '../senses/fires';
import type { DarkSeen } from '../senses/tending';
import type { SimRules } from '../sim';
import { secondsToTicks, TICKS_PER_SECOND } from '../time';
import type { DoorQuery, IWorldQuery, PathQuery, Point } from '../world-query';

export type { Awareness } from '../senses/awareness';

/**
 * A skill as a brain reckons with it. Times are in ticks. What effects change of one's own blows is
 * written over on every tick; of another's it knows what his kind does unhurt.
 */
export interface Move {
  readonly id: string;
  /** Its place among the skills of its owner. */
  readonly place: number;
  /** From the start to the first tick on which it can hit. */
  windup: number;
  /** From the start to its active phase: a channel first hits one interval later. */
  opens: number;
  /** From the start to commitment. */
  commit: number;
  /** For how long it can hit, from the first time on. */
  readonly active: number;
  readonly recovery: number;
  /** From the middle of its owner to the furthest it can hit, without its leap. */
  readonly reach: number;
  readonly leap: number;
  /** The shape of what it hits: a cone of `arc` degrees, or a circle of radius `spread` that is set
   * down up to `range` away. A cone has no spread, a circle an arc of 360. */
  readonly arc: number;
  readonly range: number;
  readonly spread: number;
  /** How far its owner can walk in a tick of it. */
  creep: number;
  readonly energy: number;
  readonly damage: number;
  readonly guardCost: number;
  readonly stagger: number;
  readonly interrupts: boolean;
  /** Whether it is channelled: it hits time after time, and can be broken off. */
  readonly channelled: boolean;
  /** How far its arrow flies in a tick; 0 for a blow, which hits at once. */
  readonly speed: number;
}

/** A skill that a fighter uses on himself. Times are in ticks. */
export interface Care {
  readonly id: string;
  /** Its place among the skills of its owner. */
  readonly place: number;
  windup: number;
  readonly active: number;
  readonly recovery: number;
  readonly energy: number;
  /** Whether it dresses wounds. */
  readonly treats: boolean;
  /** The effects that it gives its user. */
  readonly gives: readonly string[];
}

/** The part of a brain in a fight that it shares. `roles.ts` works it out. */
export type Role = 'engage' | 'flank' | 'hold';

/** What is known of a fighter before the fight: its kind, not what it does. */
export interface Kind {
  readonly radius: number;
  /** From its feet to the top of its head, in metres. */
  readonly height: number;
  /** Half the angle that its guard covers, in degrees. */
  readonly guardHalf: number;
  readonly moves: readonly Move[];
  readonly cares: readonly Care[];
  /** The skill that calls its company, or `null`. */
  readonly call: Care | null;
}

/** Another character, friend or foe: who it is, its kind, and what the senses showed of it. */
export interface Other extends Kind {
  readonly id: number;
  /** Whether it is of another side. */
  readonly hostile: boolean;
  /** Whether it came with this one: of its side, and begun in its area. Settled at the start. */
  readonly company: boolean;
  /** The tick as of which it knows this. */
  seenAt: number;
  /** What it knew of it one reaction ago. */
  readonly known: RunningAwareness;
}

/** The blow that would land first. `threatOf` in mind.ts writes it. */
export interface Blow {
  /** Who strikes it, and with what; `null` when no blow is coming. */
  foe: Other | null;
  move: Move | null;
  /** The tick on which that attack began, as far as it can tell. */
  since: number;
  /** From its own body to where it last knew the striker: how far, and a unit vector. */
  distance: number;
  readonly towards: { x: number; z: number };
  /** Whether another lands within one guard's time, from where the guard cannot cover both. */
  pinched: boolean;
}

/** The rules that a brain reckons with, in ticks. */
export interface Lore {
  /** How long it only looks at what it has noticed before it goes there. */
  readonly investigateAfter: number;
  /** For how long after its guard came down nobody can parry again. */
  readonly rearm: number;
  /** For how long a guard parries, if a new press has raised it. */
  readonly window: number;
  /** How long a guard that a blow of its own has broken staggers. */
  readonly breakStagger: number;
  /** How long a parry of its own, or a broken guard, staggers: the shorter of the two. */
  readonly longStagger: number;
  /** What a guard that is held costs in a tick, once it has been up for `hold`. */
  readonly drain: number;
  readonly feintEnergy: number;
  /** For how long after a feint its guard is not yet up. */
  readonly feintRecovery: number;
  /** One guard's time: the least that a raised guard stays up. */
  readonly hold: number;
  /** For how long it keeps to the enemy it has chosen, in ticks. */
  readonly keepsFoe: number;
  /** How near to the line of its shot a friend may not stand, in metres. */
  readonly clearOfAllies: number;
  /** Where a hand gets at, and how long it takes to pick something up, in ticks. */
  readonly hand: CombatRules['hand'];
  readonly pickUp: number;
  /** How long it takes to open a door, in ticks. */
  readonly door: number;
  /** How near its enemy another counts as at the fight, in metres. */
  readonly near: number;
  /** For how long it keeps to its part in a fight, in ticks. */
  readonly keepsRole: number;
  /** What fear is made of. `fallenWithin` is in ticks. */
  readonly fear: GroupRules['fear'];
  /** How long one flight lasts, in ticks. */
  readonly fleesFor: number;
  /** One who cannot get away from a foe this near fights on, in metres. */
  readonly cornered: number;
  /** How far above or below the feet of its striker a blow lands, in metres. */
  readonly blowHeight: number;
  /** For how long the longest thing of the run burns, in ticks; 0 with none. */
  readonly burnsFor: number;
  /** The fires that the ways know of, such as pyres. */
  readonly pyres: readonly Fire[];
  /** How near a thing stands to a fire that is seen to be taken to burn with it, and how far above
   * or below, in metres. */
  readonly share: number;
  readonly rise: number;
  /** How much it fears fire, by its character: all 0 for one that does not, and in a run without. */
  readonly fearsFire: NonNullable<Stats['fearsFire']>;
}

/** What a run holds of fire as it begins, for its brains. */
export interface FireLore {
  /** As in `Lore`. */
  readonly burnsFor: number;
  readonly pyres: readonly Fire[];
  /** Each thing that can burn, in the order of where they stand. */
  readonly things: readonly Kindling[];
}

/** A thing that can burn, as the fire that it would be and the height of the floor that it is on. */
export interface Kindling extends Fire {
  readonly foot: number;
  /** Whether it is a wooden door, which has a light of its own. */
  readonly door?: boolean;
  /** Of the pool of a flask: its place among the things. Its own place is written every tick. */
  readonly thing?: number;
  /** Of one too: whether it burns. One that does not is no fire. */
  readonly there?: boolean;
}

/**
 * The fires that it keeps out of beyond the pyres, gathered at most once a tick by `felt.ts`: the one
 * that it felt, written into `felt`, and the things about those that it has seen.
 */
export interface KeptFires {
  /** The tick for which `list` is gathered. */
  tick: number;
  readonly list: Fire[];
  readonly felt: { x: number; y: number; z: number; radius: number; edge: number };
}

/** A brain's own body. It knows this as it is now. */
export interface Own extends Kind {
  /** Its own id, which says on which ticks it takes its turn. */
  readonly id: number;
  /** How high above its feet an arrow leaves its bow, in metres. */
  readonly eyes: number;
  readonly position: Point;
  readonly facing: { readonly x: number; readonly z: number };
  /** What is left of its health and energy, as shares. */
  health: number;
  stamina: number;
  /** What is left of its energy, as a number. */
  energy: number;
  readonly mostEnergy: number;
  /** How far it walks, and how far it runs, in a tick. */
  walk: number;
  run: number;
  action: Fighter['action'];
  /** The place of the skill it is using; -1 when it uses none. */
  using: number;
  committed: boolean;
  /** The tick on which its attack is committed. */
  commitsAt: number;
  /** The first tick of the recovery of its attack. */
  recoversAt: number;
  /** Whether it is free and no guard holds it: what it asks for begins at once. */
  ready: boolean;
  guardUp: boolean;
  /** The first tick after the parry window of the guard that is up; 0 when it opened none. */
  parriesUntil: number;
  /** The first tick on which a guard raised by a new press would open a parry window. */
  armedAt: number;
  /** Whether its last attack has struck the enemy it attends to, and whether it has struck any. */
  struck: boolean;
  landed: boolean;
  /** For each of its skills, by its place, the tick from which it can be used again. */
  readyAt: readonly number[];
  readonly guardFactor: number;
  readonly dodgeEnergy: number;
  dodgeDistance: number;
  /** For how many ticks a dodge of its own moves. */
  dodgeTicks: number;
  /** Whether no effect on it forbids a dodge. */
  canDodge: boolean;
  bandages: number;
  /** For each of its skills, by its place, how many arrows it has for it; 0 for one that looses none. */
  readonly arrows: number[];
  /** Whether it holds a torch, and whether it fights with that hand too: a shield or a skill of its
   * needs it. */
  torch: boolean;
  readonly needsHand: boolean;
  /** How many things lie on it that a bandage takes away, each as often as it is stacked. */
  wounds: number;
  /** The ids of the effects on it. */
  readonly bears: string[];
  /** Whether one of them is taken away by a dodge, as burning is. */
  alight: boolean;
  /** Of one that burns: the tick on which his burning last began anew, in flames or by an arrow. */
  alightAt: number;
  /**
   * Where it last stood in flames, and the last tick on which it did; -1 for never, and once it has
   * rolled them out. `since` is the first of the last row of ticks in them and `felt` the last of
   * them, which no dodge takes back; `from` is the flame that it felt on that one, and `reach` how far
   * that fire reaches it. `first` is the tick since which it knows that fire.
   */
  readonly flames: {
    x: number;
    y: number;
    z: number;
    tick: number;
    since: number;
    felt: number;
    first: number;
    readonly from: { x: number; y: number; z: number };
    reach: number;
  };
}

/** All that a decision is made from. It is written over on every tick. */
export interface View {
  tick: number;
  /** The tick that what it knows of others is from. */
  seenAt: number;
  readonly personality: UtilityPersonality;
  readonly lore: Lore;
  /** The lowest top of the room, or 0 if that is higher: what a fall ends on with nothing below. */
  readonly bottom: number;
  /** What stands in the way, with the doors as it believes them. It holds no characters. */
  world: IWorldQuery;
  /** The doors that it believes shut, or `null` in a place without a doorway. */
  readonly doors: DoorQuery | null;
  /** The ways through it, or `null` where nothing is known of them. */
  paths: PathQuery | null;
  readonly own: Own;
  /** Where it was put, and goes back to. */
  readonly post: Point;
  /** The way that it faced there as the run began, as a unit vector. */
  readonly home: { readonly x: number; readonly z: number };
  /** Everyone else in the run, noticed or not. */
  readonly others: readonly Other[];
  /** The enemy it fights, or `null` when it has none, and what it knew of it one reaction ago. */
  foe: Other | null;
  readonly known: RunningAwareness;
  /** The way from its own body to where it last knew that enemy: how far, and a unit vector. */
  distance: number;
  readonly towards: { x: number; z: number };
  /**
   * Whether that enemy stands higher or lower than a blow of its own reaches, with no line for a shot
   * of it: it has to go to him.
   */
  outOfReach: boolean;
  /** The things that can burn, which it knows as it knows the walls, each with what it keeps off. */
  readonly kindling: readonly Kindling[];
  /** Where the fires are that it has seen, as it knew one reaction ago. */
  readonly seen: SeenFires;
  readonly fires: KeptFires;
  /** Whether a fire that it keeps out of bars its way to that enemy. */
  held: boolean;
  /**
   * Whether it waits before a door on its way that burns, as far as it knows, and where the handle of
   * that door is. Set once a tick with `held`, which then is true.
   */
  readonly atDoor: { waits: boolean; x: number; z: number };
  readonly blow: Blow;
  /**
   * The nearest arrow at rest that it sees and would take, looked for only while it has a bow and no
   * arrow for any shot.
   */
  readonly arrow: { seen: boolean; x: number; y: number; z: number };
  /**
   * The nearest light that it did not expect and could put out, as it knew one reaction ago, and how
   * long that takes.
   */
  readonly light: { seen: boolean; x: number; y: number; z: number; seconds: number };
  /**
   * Whether it bears a torch to light lights with, and the nearest that it knows to be dark, as it
   * knew one reaction ago.
   */
  readonly dark: DarkSeen;
  /** Its part in the fight. */
  role: Role;
  /** How much it fears, from 0 to 1. */
  fear: number;
}

const windupOf = ({ windup }: Skill, { windupFactor }: SimCharacter): number =>
  secondsToTicks(windup * windupFactor);

/** How long after its windup a skill first hits. */
const everyOf = ({ channel }: Skill): number => (channel ? secondsToTicks(channel.every) : 0);

/** What a skill costs in all: a channel is paid for each time that it works. */
const costOf = ({ energy, active, channel }: Skill): number =>
  channel ? energy + channel.energy * Math.floor(active / channel.every + 1e-9) : energy;

const commitOf = (windup: number, { combat }: SimRules): number =>
  Math.round(combat.commitmentShare * windup);

/** From the middle of its user to the furthest that a skill can hit. */
function reachOf(aim: Exclude<Skill['aim'], { kind: 'self' }>): number {
  if (aim.kind === 'circle') return aim.range + aim.radius;
  return aim.kind === 'line' ? aim.length : aim.reach;
}

const creepOf = ({ walkShare }: Skill, { stats }: SimCharacter): number =>
  (walkShare * stats.speed.walk) / TICKS_PER_SECOND;

/** A skill that its user uses on himself, or to call. */
const careOf = (skill: Skill, place: number, character: SimCharacter): Care => ({
  id: skill.id,
  place,
  windup: windupOf(skill, character),
  active: secondsToTicks(skill.active),
  recovery: secondsToTicks(skill.recovery),
  energy: costOf(skill),
  treats: skill.treats,
  gives: skill.gives.filter(({ on }) => on === 'use').map(({ effect }) => effect),
});

function kindOf(character: SimCharacter, rules: SimRules): Kind {
  const { stats, skills } = character;
  const call = skills.findIndex((skill) => skill.call);
  const calling = skills[call];
  return {
    radius: stats.radius,
    height: stats.height,
    guardHalf: stats.guard.arc / 2,
    // Its blows and its shots. What a shot does, it and its arrow do together.
    moves: skills.flatMap((skill, place) => {
      const { aim } = skill;
      if (aim.kind === 'self' || !isBlow(skill)) return [];
      const windup = windupOf(skill, character);
      const arrow = skill.ammunition === null ? null : ammunitionOf(rules, skill.ammunition);
      const { damage, guardCost, stagger } = arrow ? shotHarm(skill, arrow) : skill;
      return {
        id: skill.id,
        place,
        windup: windup + everyOf(skill),
        opens: windup,
        commit: commitOf(windup, rules),
        active: secondsToTicks(skill.active) - everyOf(skill),
        recovery: secondsToTicks(skill.recovery),
        reach: reachOf(aim),
        leap: skill.leap,
        arc: aim.kind === 'circle' ? 360 : aim.kind === 'line' ? 0 : aim.arc,
        range: aim.kind === 'circle' ? aim.range : 0,
        spread: aim.kind === 'circle' ? aim.radius : 0,
        creep: creepOf(skill, character),
        energy: costOf(skill),
        damage,
        guardCost,
        stagger: secondsToTicks(stagger),
        interrupts: skill.interrupts,
        channelled: skill.channel !== null,
        speed: (arrow?.speed ?? 0) / TICKS_PER_SECOND,
      };
    }),
    // A call is for others.
    cares: skills.flatMap((skill, place) =>
      skill.aim.kind !== 'self' || skill.call ? [] : careOf(skill, place, character),
    ),
    call: calling ? careOf(calling, call, character) : null,
  };
}

/** Whether it fights with the hand of the torch too. */
const needsHandOf = ({ stats, skills }: SimCharacter): boolean =>
  stats.shield || skills.some((skill) => skill.needsHand);

/** What a run without any fire says of a character's fear of one. */
const NO_FEAR: Lore['fearsFire'] = { keeps: 0, near: 0, fear: 0 };

function loreOf(
  { combat, groups, senses }: SimRules,
  { guard, fearsFire = NO_FEAR }: Stats,
  { burnsFor, pyres }: FireLore,
): Lore {
  const breakStagger = secondsToTicks(combat.guard.breakStagger);
  return {
    investigateAfter: secondsToTicks(senses.investigateAfter),
    rearm: secondsToTicks(combat.parry.rearm),
    window: secondsToTicks(combat.parry.window),
    breakStagger,
    longStagger: Math.min(secondsToTicks(guard.parryStagger), breakStagger),
    drain: combat.guard.drain / TICKS_PER_SECOND,
    feintEnergy: combat.feint.energy,
    feintRecovery: secondsToTicks(combat.feint.recovery),
    hold: secondsToTicks(combat.guard.atLeast),
    keepsFoe: secondsToTicks(groups.keeps.foe),
    clearOfAllies: groups.clearOfAllies,
    hand: combat.hand,
    pickUp: secondsToTicks(combat.hand.pickUp),
    // No brain sneaks, so its own door is never the quiet one.
    door: secondsToTicks(combat.door.seconds),
    near: groups.near,
    keepsRole: secondsToTicks(groups.keeps.role),
    fear: { ...groups.fear, fallenWithin: secondsToTicks(groups.fear.fallenWithin) },
    fleesFor: secondsToTicks(groups.flight.seconds),
    cornered: groups.flight.cornered,
    blowHeight: combat.blowHeight,
    burnsFor,
    pyres,
    share: combat.fire?.share ?? 0,
    rise: combat.fire?.rise ?? 0,
    fearsFire,
  };
}

/** What a brain keeps of what does not change, made when the run is. */
export function createView(
  self: SimCharacter,
  others: readonly SimCharacter[],
  personality: UtilityPersonality,
  rules: SimRules,
  world: IWorldQuery,
  /** Makes an empty record, for `recall` to fill in. */
  record: () => RunningAwareness,
  paths: PathQuery | null = null,
  doors: DoorQuery | null = null,
  bottom = 0,
  /** Whether another began in the same area. Left out, all did, as in a room without areas. */
  together: (other: SimCharacter) => boolean = () => true,
  fire: FireLore = { burnsFor: 0, pyres: [], things: [] },
): View {
  const { stats, position, facing } = self;
  const lore = loreOf(rules, stats, fire);
  const { keeps } = lore.fearsFire;
  return {
    tick: 0,
    seenAt: 0,
    personality,
    lore,
    bottom,
    world,
    doors,
    paths,
    own: {
      ...kindOf(self, rules),
      id: self.id,
      eyes: stats.eyeHeight,
      position,
      facing,
      health: 1,
      stamina: 1,
      energy: stats.energy,
      mostEnergy: stats.energy,
      walk: stats.speed.walk / TICKS_PER_SECOND,
      run: stats.speed.run / TICKS_PER_SECOND,
      action: 'free',
      using: -1,
      committed: false,
      commitsAt: 0,
      recoversAt: 0,
      ready: true,
      guardUp: false,
      parriesUntil: 0,
      armedAt: 0,
      struck: false,
      landed: false,
      readyAt: [],
      guardFactor: stats.guard.costFactor,
      dodgeEnergy: stats.dodge.energy,
      dodgeDistance: stats.dodge.distance,
      dodgeTicks: secondsToTicks(stats.dodge.duration),
      canDodge: true,
      bandages: stats.supplies.bandages,
      arrows: self.skills.map(
        ({ ammunition }) =>
          stats.supplies.ammunition.find(({ kind }) => kind === ammunition)?.count ?? 0,
      ),
      torch: false,
      needsHand: needsHandOf(self),
      wounds: 0,
      bears: [],
      alight: false,
      alightAt: -1,
      flames: {
        x: 0,
        y: 0,
        z: 0,
        tick: -1,
        since: -1,
        felt: -1,
        first: -1,
        from: { x: 0, y: 0, z: 0 },
        reach: 0,
      },
    },
    post: { x: position.x, y: position.y, z: position.z },
    home: { x: facing.x, z: facing.z },
    others: others.map((other) => ({
      ...kindOf(other, rules),
      id: other.id,
      hostile: other.stats.side !== stats.side,
      company: other.stats.side === stats.side && together(other),
      seenAt: 0,
      known: record(),
    })),
    foe: null,
    known: record(),
    distance: 0,
    towards: { x: 0, z: 0 },
    outOfReach: false,
    // Copies of its own, made once, with the distance that its character keeps.
    kindling: keeps > 0 ? fire.things.map((thing) => ({ ...thing, keeps })) : fire.things,
    seen: {
      count: 0,
      places: Array.from({ length: rules.combat.fire?.lights ?? 0 }, () => ({ x: 0, y: 0, z: 0 })),
    },
    fires: { tick: -1, list: [], felt: { x: 0, y: 0, z: 0, radius: 0, edge: 0 } },
    held: false,
    atDoor: { waits: false, x: 0, z: 0 },
    blow: {
      foe: null,
      move: null,
      since: 0,
      distance: 0,
      towards: { x: 0, z: 0 },
      pinched: false,
    },
    arrow: { seen: false, x: 0, y: 0, z: 0 },
    light: { seen: false, x: 0, y: 0, z: 0, seconds: 0 },
    dark: { bearer: false, seen: false, x: 0, y: 0, z: 0, seconds: 0 },
    role: 'engage',
    fear: 0,
  };
}

/**
 * Writes anew what a view holds of the kind of one whose skills have changed: its own, or of another
 * what his kind does unhurt.
 */
export function learn(view: View, who: SimCharacter, rules: SimRules): void {
  if (view.own.id === who.id) {
    Object.assign(view.own, kindOf(who, rules), { needsHand: needsHandOf(who) });
    return;
  }
  const unhurt = { ...who, stats: who.base, windupFactor: 1 };
  for (const other of view.others) {
    if (other.id === who.id) Object.assign(other, kindOf(unhurt, rules));
  }
}

/** Writes what lies on its own body. */
function lookAtEffects(
  own: Own,
  active: readonly Readonly<Active>[],
  effects: Readonly<Record<string, Effect>>,
): void {
  own.wounds = 0;
  own.bears.length = 0;
  own.alight = false;
  for (const { effect, count, until } of active) {
    const { bandage, rolledOut, lasts } = effectOf(effects, effect);
    own.bears.push(effect);
    if (bandage) own.wounds += count;
    if (!rolledOut) continue;
    own.alight = true;
    own.alightAt = lasts === null || until === null ? -1 : until - secondsToTicks(lasts);
  }
}

/** Writes its own body, as it is now. */
export function lookAtSelf(
  view: View,
  self: SimCharacter,
  fighter: Readonly<Fighter>,
  active: readonly Readonly<Active>[],
  rules: SimRules,
  tick: number,
): void {
  const { combat } = rules;
  const { own } = view;
  const { guard } = fighter;
  // What ends on this tick is over before anything is begun.
  const busy = fighter.action !== 'free' && tick < fighter.until;
  view.tick = tick;
  // An effect may have changed them.
  own.walk = self.stats.speed.walk / TICKS_PER_SECOND;
  own.run = self.stats.speed.run / TICKS_PER_SECOND;
  own.dodgeDistance = self.stats.dodge.distance;
  own.dodgeTicks = secondsToTicks(self.stats.dodge.duration);
  own.canDodge = self.canDodge;
  own.bandages = fighter.supplies.bandages;
  lookAtEffects(own, active, rules.effects);
  for (const move of own.moves) {
    const skill = self.skills[move.place];
    if (!skill) continue;
    move.opens = windupOf(skill, self);
    move.windup = move.opens + everyOf(skill);
    move.commit = commitOf(move.opens, rules);
    move.creep = creepOf(skill, self);
  }
  for (const care of own.cares) {
    const skill = self.skills[care.place];
    if (skill) care.windup = windupOf(skill, self);
  }
  own.health = fighter.health / self.stats.health;
  own.energy = fighter.energy;
  own.stamina = own.mostEnergy > 0 ? fighter.energy / own.mostEnergy : 0;
  own.action = busy ? fighter.action : 'free';
  own.using = busy ? fighter.skill : -1;
  // Nor can what is committed on this tick still be dropped on it.
  own.committed =
    busy && (fighter.committed || (fighter.action === 'attack' && tick >= fighter.commitsAt));
  own.commitsAt = fighter.commitsAt;
  own.recoversAt = fighter.recoversAt;
  const mayLower = guard.since + secondsToTicks(combat.guard.atLeast);
  own.ready = !busy && !(guard.up && tick < mayLower);
  own.guardUp = guard.up;
  own.parriesUntil = guard.parriesUntil;
  // One that is still up has yet to come down.
  own.armedAt = guard.up ? Math.max(tick, mayLower) + view.lore.rearm : guard.armedAt;
  own.struck = view.foe !== null && fighter.struck.includes(view.foe.id);
  own.landed = fighter.struck.length > 0;
  own.readyAt = fighter.readyAt;
}

/**
 * Writes into `towards` the unit vector from its own body to a place, or the way it faces when it
 * stands there, and returns how far that place is.
 */
export function wayTo(
  { position, facing }: Own,
  place: Point,
  towards: { x: number; z: number },
): number {
  const x = place.x - position.x;
  const z = place.z - position.z;
  if (!unitOf(x, z, towards)) {
    towards.x = facing.x;
    towards.z = facing.z;
  }
  return Math.sqrt(x * x + z * z);
}

/** Whether a blow lands from one of these places on the other, by their heights alone. */
export const levelBetween = (
  { lore }: View,
  one: Pick<Point, 'y'>,
  other: Pick<Point, 'y'>,
): boolean => withinBlowHeight(one.y, other.y, lore.blowHeight);

/** Whether a blow of its own lands on one whose feet are at the place, by its height alone. */
export const isLevel = (view: View, place: Pick<Point, 'y'>): boolean =>
  levelBetween(view, view.own.position, place);

/** Works out how the enemy it attends to stands to its own body. */
export function measure(view: View): void {
  view.distance = wayTo(view.own, view.known.place, view.towards);
}
