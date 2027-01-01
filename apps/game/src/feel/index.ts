// What the game does about each thing that happens: how long it holds still, how hard it shakes,
// who flashes and what is heard. The numbers are in content/feel. Which sound an event makes is
// here. docs/design/feel.md says the same in words. No engine here.
import type { Feel, SensesRules } from '@mastema/contracts';
import {
  awareness,
  burnableOf,
  type BurnableState,
  isAlight,
  secondsToTicks,
  seesPlace,
  type Sim,
  type SimEvent,
  type SimEventKind,
} from '@mastema/sim';

import type { SoundPlayer } from '../audio/engine';
import type { SoundName } from '../audio/sounds';
import { COMBAT_RULES, EFFECTS, entry, GROUP_RULES, SKILLS } from '../content';
import { isKeyToADoor } from '../door-key';
import type { Duel } from '../duel';
import { landedOn, thrownOf } from '../flight';
import type { HitPause } from './hit-pause';
import { placeSound, type Source } from './heard';
import { createMotion, type Reloads, type Emit } from './motion';
import { createShake, type Offset } from './shake';

/**
 * What a skill sounds like as it starts, such as the call of a goblin. A skill with no row makes the
 * sound of making ready.
 */
const STARTS: Readonly<Record<string, SoundName>> = {
  'goblin-stab': 'callStab',
  'goblin-lunge': 'callLunge',
  bandage: 'bandage',
  // A crossbow is brought up already spanned: it has no draw.
  'crippling-bolt': 'windup',
};

/** What a skill sounds like as it begins to act, where that is not a swing. */
const SWINGS: Readonly<Record<string, SoundName>> = {
  whirlwind: 'whirlwind',
  backstab: 'hushedSwing',
  'throw-sand': 'sand',
  kick: 'kick',
  knife: 'knifeStroke',
};

/** What looses with another sound than a bow's. */
const LOOSES: Readonly<Record<string, SoundName>> = { 'crippling-bolt': 'crossbowLoose' };

/** What is loaded again in the recovery, and what that sounds like, over its 1.8 s. */
const RELOADS: Reloads = {
  'crippling-bolt': [
    { after: 0, sound: 'crossbowReload' },
    { after: 1.4, sound: 'crossbowNock' },
  ],
};

/** Whether a skill looses an arrow: it then sounds of a bow, and its blows of an arrow. */
const shoots = (skill: string): boolean => entry(SKILLS, skill).ammunition !== null;

/** Whether the simulation makes no noise of a skill of the hand that does hurt. */
const isQuiet = (skill: string): boolean => entry(SKILLS, skill).quiet;

/**
 * What a skill with no row of its own sounds like as it starts. A drawn bow sounds like a bow, a
 * quiet one too, but softly.
 */
function readying(skill: string): SoundName {
  if (shoots(skill)) return 'bowDraw';
  return isQuiet(skill) ? 'hushedReady' : 'windup';
}

/** What a skill sounds like in a body, or `null` for one that hurts nobody: what it gives sounds. */
function struck(skill: string, dead: boolean): SoundName | null {
  if (shoots(skill)) return 'arrowBody';
  if (entry(SKILLS, skill).harm === 'none') return null;
  // One who lives through a quiet blow cries out (docs/design/combat.md).
  return isQuiet(skill) && dead ? 'hushedHit' : 'hit';
}

/** Whether a quiet blow of this tick was one that it died of. */
const fellQuietly = (sim: Sim, character: number): boolean =>
  sim.events.some(
    (event) => event.kind === 'hit' && event.character === character && isQuiet(event.skill),
  );

/** What an effect that is no wound sounds like as it takes hold. Every wound sounds alike. */
const TAKES_HOLD: Readonly<Record<string, SoundName>> = {
  'hold-ground': 'holdGround',
  venom: 'venom',
  blinded: 'grit',
  'lit-arrow': 'kindle',
  // What a fire gives.
  scorched: 'scorch',
  burning: 'alight',
};

/** How many ticks the crackling of one who burns is behind that of the one before him. */
const APART = 7;

/** What the call for help sounds like, by the skill that sends it. */
const CALLS: Readonly<Record<string, SoundName>> = {
  'goblin-shout': 'shout',
  'orc-roar': 'roar',
};

/** The call that a character has, or `null` for one that calls nobody. */
function callOf(sim: Sim, character: number): SoundName | null {
  const call = sim.characters[character]?.skills.find((skill) => skill.call);
  return (call && CALLS[call.id]) ?? null;
}

type EventOf<K extends SimEventKind> = SimEvent & { readonly kind: K };

/** What tells how far the work was heard: of a door, or of a web across a way or over a thing. */
const tellsNoise = (
  event: SimEvent,
): event is EventOf<'opened' | 'shut' | 'cut' | 'burned' | 'bared'> =>
  event.kind === 'opened' ||
  event.kind === 'shut' ||
  event.kind === 'cut' ||
  event.kind === 'burned' ||
  event.kind === 'bared';

/** A blow that landed somewhere: its skill is the striker's. */
const isBlow = (event: SimEvent): event is EventOf<'hit' | 'blocked' | 'parried' | 'guardBroken'> =>
  event.kind === 'hit' ||
  event.kind === 'blocked' ||
  event.kind === 'parried' ||
  event.kind === 'guardBroken';

/** What names the sound of an event. `listener` is the one whose ears the player has. */
type SoundOf<E extends SimEvent> = (
  event: E,
  sim: Sim,
  listener: number | undefined,
) => SoundName | null;

/** The sound of each kind of event, or `null` for none. A kind without a row does not compile. */
export const SOUND_OF: {
  readonly [K in SimEventKind]: SoundOf<EventOf<K>>;
} = {
  skillStarted: ({ skill }) => STARTS[skill] ?? readying(skill),
  // Commitment does not show, so it is not heard either.
  committed: () => null,
  feinted: () => 'feint',
  // An arrow in a body or on a shield is told by the kinds of a blow, in place of the blow's sound.
  hit: ({ skill, character }, sim) => struck(skill, sim.characters[character]?.dead === true),
  blocked: ({ skill }) => (shoots(skill) ? 'arrowShield' : 'block'),
  parried: ({ skill }) => (shoots(skill) ? 'arrowShield' : 'parry'),
  guardBroken: () => 'guardBreak',
  dodged: () => 'dodge',
  // The blow or the parry that staggers is heard already.
  staggered: () => null,
  refused: () => 'refused',
  noticed: () => null,
  died: ({ character }, sim) => (fellQuietly(sim, character) ? 'hushedDeath' : 'death'),
  ended: () => null,
  afflicted: ({ effect }) =>
    entry(EFFECTS, effect).wound ? 'wound' : (TAKES_HOLD[effect] ?? null),
  // What a dodge has rolled out. What has burnt out is only silent from then on.
  relieved: ({ character, effect }, sim) =>
    entry(EFFECTS, effect).rolledOut &&
    sim.events.some((each) => each.kind === 'dodged' && each.character === character)
      ? 'smother'
      : null,
  hurt: () => null,
  interrupted: () => null,
  loosed: ({ skill }) => LOOSES[skill] ?? 'bowLoose',
  struck: () => 'arrowStone',
  // Heard as far as the work that strikes it.
  sparked: () => 'flint',
  // A hand that picks a thing up is quiet, and picking up makes no noise: so only the treasure and
  // the find that the player takes himself have a sound, which tells him nothing that he has not
  // done.
  took: ({ item, character }, _, listener) => {
    if (character !== listener) return null;
    return item === 'treasure' || item === 'find' ? item : null;
  },
  // As with a treasure, only his own: drinking makes no noise.
  drank: ({ character }, _, listener) => (character === listener ? 'drink' : null),
  // His own change of weapon sounds as a find that he takes: changing makes no noise either.
  wielded: ({ character }, _, listener) => (character === listener ? 'find' : null),
  // His own, for no brain swaps: the hiss of a flame that goes out, or as a thing that he takes up.
  swapped: ({ character, quenched }, _, listener) => {
    if (character !== listener) return null;
    return quenched ? 'quench' : 'find';
  },
  // Only his own hand throws one, for no brain does.
  threw: ({ character }, _, listener) => (character === listener ? 'swing' : null),
  // No sound of its own yet: the knock of what lands.
  spilt: () => 'torchFall',
  left: () => 'grate',
  called: ({ character }, sim) => callOf(sim, character),
  fled: () => 'shriek',
  // That one has got its courage back nobody hears.
  rallied: () => null,
  kindled: () => 'kindle',
  quenched: () => 'quench',
  // A thing that a skill puts out hisses as a light does.
  putOut: () => 'quench',
  // The dodge or the leap that carried it over is heard already.
  fell: () => null,
  // A thud, or for a shallow one no more than a footfall.
  landed: ({ hard }) => (hard ? 'landing' : 'stepRun'),
  // Another's opening, such as that of an enemy behind him, is told from his own. No brain shuts a
  // door.
  opened: ({ character }, _, listener) => (character === listener ? 'doorOpen' : 'doorForced'),
  shut: () => 'doorShut',
  // Silk tears the same way for every hand and blade, and burns the same way off every torch.
  cut: () => 'webCut',
  burned: () => 'webBurn',
  ignited: () => 'catchFire',
  // What was in it bursts out at once: the whoosh of a thing that catches.
  scattered: () => 'catchFire',
  // The old wood gives way: no new sound, and a soft one.
  burntThrough: () => 'doorForced',
  // The boards of a barrel come down as a torch does.
  fellApart: () => 'torchFall',
  bared: ({ burned }) => (burned ? 'webBurn' : 'webCut'),
  // A torch that was thrown is heard where it lands.
  dropped: ({ light }, sim) => {
    const torch = sim.lights[light];
    return torch && thrownOf(torch) ? null : 'torchFall';
  },
};

/** How far the noises carry that no character's noise tells of, in metres, by the rules. */
function reaches() {
  const combat = entry(COMBAT_RULES, 'rules');
  return {
    /** A door that was heard less far than this was worked quietly. */
    loudDoor: combat.door.noise,
    exit: combat.exit.noise,
    landed: combat.torch.throw.noise,
    call: entry(GROUP_RULES, 'rules').call.reach,
  };
}

export interface FeelOptions {
  readonly duel: Pick<Duel, 'sim' | 'ending' | 'listen'>;
  /** The id of the character whose ears the player has. Without one nothing is heard. */
  readonly listener: number | undefined;
  readonly feel: Feel;
  readonly noise: SensesRules['noise'];
  readonly pause: Pick<HitPause, 'hold' | 'clear'>;
  readonly player: SoundPlayer;
  /** How much of the shake the player has chosen, from 0 to 1, asked at each use. */
  readonly shakeShare?: () => number;
}

export interface FightFeel {
  /** Whether a character flashes on the tick that the fight is at. */
  readonly flashing: (id: number) => boolean;
  /** Where the shake moves the camera, `part` of the way through the last tick. */
  readonly shake: (part: number, out: Offset) => Offset;
  /** The names of the sounds heard in this fight, in order. */
  readonly sounds: () => readonly string[];
}

export function createFeel(options: FeelOptions): FightFeel {
  const { duel, listener, feel, noise, pause, player, shakeShare } = options;
  const shake = createShake(feel.shake, shakeShare);
  // The reach of each noise is a rule of the senses: a fight keeps the one it began with, as the
  // simulation does.
  const carried = { ...noise };
  let rules = reaches();
  const motion = createMotion(feel.sound.stride, carried, SWINGS, RELOADS);
  /** By id: the first tick on which the character flashes no more. */
  const flashUntil: number[] = [];
  const heard: SoundName[] = [];
  /** How a thing that burns stands, written into again for each, so that a tick makes nothing. */
  const burnt: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    burned: 0,
    light: -1,
    scattered: false,
    warmth: 0,
    from: null,
  };
  motion.reset(duel.sim);

  /** Plays a sound if the player hears it, at `share` of the loudness that its way gives it. */
  const sound = (sim: Sim, name: SoundName, { from, reach, own }: Source, share = 1): void => {
    const ears = listener === undefined ? undefined : sim.characters[listener];
    if (!ears) return;
    const placed = placeSound(
      sim.world,
      { position: ears.position, hearing: ears.stats.hearing },
      { from, reach, own },
      feel.sound,
    );
    if (!placed) return;
    heard.push(name);
    player.play(name, { gain: placed.gain * share, pan: placed.pan });
  };

  const nameOf = (sim: Sim, event: SimEvent): SoundName | null =>
    (SOUND_OF[event.kind] as SoundOf<SimEvent>)(event, sim, listener);

  /**
   * How far an event of a character carries. A work at a light, a door or a way out makes its noise
   * while it lasts, which is gone on the tick that it is done, and a call carries farther than a
   * fight. A door, a web and a light tell how far they were heard: a flame that a skill put out, not
   * at all.
   */
  const reachOf = (sim: Sim, event: SimEvent & { readonly character: number }): number => {
    if (event.kind === 'called') return rules.call;
    if (tellsNoise(event) || event.kind === 'kindled' || event.kind === 'quenched') {
      return event.noise;
    }
    if (event.kind === 'ignited' || event.kind === 'putOut') return event.noise;
    if (event.kind === 'scattered' || event.kind === 'spilt') return event.noise;
    if (event.kind === 'left') return rules.exit;
    return sim.characters[event.character]?.noise ?? 0;
  };

  /**
   * The share of its loudness that an event sounds at: a door or a web that was worked quietly is
   * softer, and so is the bow of a quiet shot.
   */
  const loudnessOf = (event: SimEvent): number => {
    if (tellsNoise(event)) {
      return event.noise < rules.loudDoor ? feel.sound.quietDoor : 1;
    }
    const bow = event.kind === 'skillStarted' || event.kind === 'loosed';
    if (event.kind === 'burntThrough' || event.kind === 'fellApart') return feel.sound.quietDoor;
    return bow && shoots(event.skill) && isQuiet(event.skill) ? feel.sound.quietDraw : 1;
  };

  /** A thrown torch that came down on this tick, of which no event tells. */
  const landings = (sim: Sim): void => {
    for (const light of sim.lights) {
      if (!landedOn(light, sim.tick)) continue;
      const own = light.lastCarrier === listener;
      sound(sim, 'torchFall', { from: light.position, reach: rules.landed, own });
    }
  };

  /** Whether a hand set this thing alight on this tick, which is heard by its own event. */
  const byHand = (sim: Sim, thing: number): boolean =>
    sim.events.some((event) => event.kind === 'ignited' && event.thing === thing);

  /** Scratch: where the eyes of one who listens are. */
  /**
   * What burns crackles while the player sees its flame, each from when it caught, so that two do not sound
   * as one. One that catches by heat or by a torch is heard to catch, too, by one who sees it. Once
   * he has escaped the fires stand still, and are silent.
   */
  const crackles = (sim: Sim): void => {
    if (listener === undefined || duel.ending?.escaped) return;
    const every = secondsToTicks(feel.burnable.crackle);
    for (let thing = 0; burnableOf(sim, thing, burnt); thing++) {
      const { stage, since, flame } = burnt;
      if (stage !== 'burning' || (sim.tick - since) % every !== 0) continue;
      const caught = sim.tick === since;
      // By the line of light: the flame of a door is inside its box.
      if ((caught && byHand(sim, thing)) || !seesPlace(sim, listener, flame, true)) continue;
      sound(sim, caught ? 'catchFire' : 'crackle', { from: flame, reach: 0, own: true });
    }
    // Whoever burns does too, if the player sees him or it is he: by his id, so that two are apart.
    for (const { id, position, dead } of sim.characters) {
      if (dead || (sim.tick + id * APART) % every !== 0 || !isAlight(sim, id)) continue;
      if (id !== listener && !awareness(sim, listener, id).seen) continue;
      sound(sim, 'crackle', { from: position, reach: 0, own: true });
    }
  };

  // The simulation gives a draw, a loosing and an arrow on stone no noise, or a standing archer's.
  // So the player hears one that he sees, which tells him nothing that he does not know, and one
  // that he does not see only by the noise rule.
  const seesArcher = (sim: Sim, event: SimEvent): boolean =>
    listener !== undefined &&
    (event.kind === 'loosed' || (event.kind === 'skillStarted' && shoots(event.skill))) &&
    awareness(sim, listener, event.character).seen;

  /**
   * Whether this is what the player's own arrow did to another, on the tick on which it did: he is
   * not there to feel it. The blows of the tick say what it was done with.
   */
  const byHisArrow = (sim: Sim, event: SimEvent): boolean => {
    if (!('by' in event) || !('character' in event)) return false;
    const { by, character } = event;
    if (by !== listener || character === listener) return false;
    return sim.events.some(
      (each) =>
        isBlow(each) && each.by === by && each.character === character && shoots(each.skill),
    );
  };

  /**
   * The numbers of the event, as far as they are felt here. A shallow landing is nothing to feel. A
   * deep one shakes only for the player's own, or the shake would tell of a fall that he cannot see,
   * and flashes only one whom it cost health. What his arrow does to another holds and shakes
   * nothing: the flash and the sound tell him.
   */
  const feltOf = (sim: Sim, event: SimEvent): Feel['events']['landed'] => {
    const numbers = feel.events[event.kind];
    if (byHisArrow(sim, event)) return { ...numbers, pause: 0, trauma: 0 };
    if (event.kind !== 'landed') return numbers;
    return {
      pause: event.hard ? numbers.pause : 0,
      trauma: event.hard && event.character === listener ? numbers.trauma : 0,
      flash: event.damage > 0 ? numbers.flash : 0,
    };
  };

  const answer = (sim: Sim, event: SimEvent): void => {
    const { pause: seconds, trauma, flash } = feltOf(sim, event);
    if (seconds > 0) pause.hold(seconds);
    if (trauma > 0) shake.add(trauma, sim.tick);
    // Stone has no noise of its own: the arrow in it is heard by one who sees the place, or shot it.
    if (event.kind === 'struck') {
      const own =
        listener !== undefined && (event.by === listener || seesPlace(sim, listener, event.at));
      const name = nameOf(sim, event);
      if (name) sound(sim, name, { from: event.at, reach: 0, own });
      return;
    }
    // A door that burns through and a barrel that falls apart make no noise: only one who sees the
    // place hears them go.
    if (event.kind === 'burntThrough' || event.kind === 'fellApart') {
      const own = listener !== undefined && seesPlace(sim, listener, event.at);
      const name = nameOf(sim, event);
      if (name) sound(sim, name, { from: event.at, reach: 0, own }, loudnessOf(event));
      return;
    }
    // What has no character has nobody to flash and no place to be heard from.
    if (!('character' in event)) return;
    const { character } = event;
    if (flash > 0) {
      const until = sim.tick + secondsToTicks(flash);
      flashUntil[character] = Math.max(until, flashUntil[character] ?? 0);
    }
    const name = nameOf(sim, event);
    if (!name || !('at' in event)) return;
    const own =
      character === listener || ('by' in event && event.by === listener) || seesArcher(sim, event);
    // Only the player is told what he cannot do, and not of the key that he holds to a door.
    if (event.kind === 'refused' && (!own || isKeyToADoor(sim, event))) return;
    sound(sim, name, { from: event.at, reach: reachOf(sim, event), own }, loudnessOf(event));
  };

  /** A sound of a character that no event tells of. */
  const unannounced: Emit = (name, id, reach) => {
    const from = duel.sim.characters[id]?.position;
    if (from) sound(duel.sim, name, { from, reach, own: id === listener });
  };

  /** Nothing holds, shakes, flashes or sounds on. */
  const quiet = (): void => {
    pause.clear();
    shake.clear();
    flashUntil.length = 0;
    heard.length = 0;
    player.stopAll();
  };

  duel.listen({
    ticked: (sim) => {
      for (const event of sim.events) answer(sim, event);
      landings(sim);
      crackles(sim);
      motion.read(sim, unannounced);
    },
    takenUp: quiet,
    restarted: (sim) => {
      quiet();
      Object.assign(carried, noise);
      rules = reaches();
      motion.reset(sim);
    },
  });

  return {
    flashing: (id) => duel.sim.tick < (flashUntil[id] ?? 0),
    shake: (part, out) => shake.offset(duel.sim.tick - 1 + part, out),
    sounds: () => heard,
  };
}
