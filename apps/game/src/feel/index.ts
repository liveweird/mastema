// What the game does about each thing that happens: how long it holds still, how hard it shakes,
// who flashes and what is heard. The numbers are in content/feel. Which sound an event makes is
// here. docs/design/feel.md says the same in words. No engine here.
import type { Feel, SensesRules } from '@mastema/contracts';
import { secondsToTicks, type Sim, type SimEvent, type SimEventKind } from '@mastema/sim';

import type { SoundPlayer } from '../audio/engine';
import type { SoundName } from '../audio/sounds';
import { EFFECTS, entry } from '../content';
import type { Duel } from '../duel';
import type { HitPause } from './hit-pause';
import { placeSound, type Source } from './heard';
import { createMotion, type Emit } from './motion';
import { createShake, type Offset } from './shake';

/**
 * What a skill sounds like as it starts, such as the call of a goblin. A skill with no row makes the
 * sound of making ready.
 */
const STARTS: Readonly<Record<string, SoundName>> = {
  'goblin-stab': 'callStab',
  'goblin-lunge': 'callLunge',
  bandage: 'bandage',
};

/** What a skill sounds like as it begins to hurt, where that is not a swing. */
const SWINGS: Readonly<Record<string, SoundName>> = {
  whirlwind: 'whirlwind',
};

/** What an effect that is no wound sounds like as it takes hold. Every wound sounds alike. */
const TAKES_HOLD: Readonly<Record<string, SoundName>> = {
  'hold-ground': 'holdGround',
};

type EventOf<K extends SimEventKind> = SimEvent & { readonly kind: K };

/** The sound of each kind of event, or `null` for none. A kind without a row does not compile. */
export const SOUND_OF: {
  readonly [K in SimEventKind]: (event: EventOf<K>) => SoundName | null;
} = {
  skillStarted: ({ skill }) => STARTS[skill] ?? 'windup',
  // Commitment does not show, so it is not heard either.
  committed: () => null,
  feinted: () => 'feint',
  hit: () => 'hit',
  blocked: () => 'block',
  parried: () => 'parry',
  guardBroken: () => 'guardBreak',
  dodged: () => 'dodge',
  // The blow or the parry that staggers is heard already.
  staggered: () => null,
  refused: () => 'refused',
  noticed: () => null,
  died: () => 'death',
  ended: () => null,
  afflicted: ({ effect }) =>
    entry(EFFECTS, effect).wound ? 'wound' : (TAKES_HOLD[effect] ?? null),
  relieved: () => null,
  hurt: () => null,
  interrupted: () => null,
  // Each gets its sound with its rule, or with its picture: arrows are not drawn yet either.
  loosed: () => null,
  struck: () => null,
  took: () => null,
  called: () => null,
  fled: () => null,
  rallied: () => null,
  kindled: () => null,
  quenched: () => null,
  dropped: () => null,
};

export interface FeelOptions {
  readonly duel: Pick<Duel, 'sim' | 'listen'>;
  /** The id of the character whose ears the player has. Without one nothing is heard. */
  readonly listener: number | undefined;
  readonly feel: Feel;
  readonly noise: SensesRules['noise'];
  readonly pause: Pick<HitPause, 'hold' | 'clear'>;
  readonly player: SoundPlayer;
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
  const { duel, listener, feel, noise, pause, player } = options;
  const shake = createShake(feel.shake);
  // The reach of each noise is a rule of the senses: a fight keeps the one it began with, as the
  // simulation does.
  const carried = { ...noise };
  const motion = createMotion(feel.sound.stride, carried, SWINGS);
  /** By id: the first tick on which the character flashes no more. */
  const flashUntil: number[] = [];
  const heard: SoundName[] = [];
  motion.reset(duel.sim);

  /** Plays a sound if the player hears it. */
  const sound = (sim: Sim, name: SoundName, { from, reach, own }: Source): void => {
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
    player.play(name, placed);
  };

  const answer = (sim: Sim, event: SimEvent): void => {
    const { pause: seconds, trauma, flash } = feel.events[event.kind];
    if (seconds > 0) pause.hold(seconds);
    if (trauma > 0) shake.add(trauma, sim.tick);
    // What has no character has nobody to flash and no place to be heard from.
    if (!('character' in event)) return;
    const { character } = event;
    if (flash > 0) {
      const until = sim.tick + secondsToTicks(flash);
      flashUntil[character] = Math.max(until, flashUntil[character] ?? 0);
    }
    const name = (SOUND_OF[event.kind] as (of: SimEvent) => SoundName | null)(event);
    if (!name || !('at' in event)) return;
    const own = character === listener || ('by' in event && event.by === listener);
    // Only the player is told what he cannot do.
    if (event.kind === 'refused' && !own) return;
    sound(sim, name, { from: event.at, reach: sim.characters[character]?.noise ?? 0, own });
  };

  /** A sound of a character that no event tells of. */
  const unannounced: Emit = (name, id, reach) => {
    const from = duel.sim.characters[id]?.position;
    if (from) sound(duel.sim, name, { from, reach, own: id === listener });
  };

  duel.listen({
    ticked: (sim) => {
      for (const event of sim.events) answer(sim, event);
      motion.read(sim, unannounced);
    },
    restarted: (sim) => {
      pause.clear();
      shake.clear();
      flashUntil.length = 0;
      heard.length = 0;
      player.stopAll();
      Object.assign(carried, noise);
      motion.reset(sim);
    },
  });

  return {
    flashing: (id) => duel.sim.tick < (flashUntil[id] ?? 0),
    shake: (part, out) => shake.offset(duel.sim.tick - 1 + part, out),
    sounds: () => heard,
  };
}
