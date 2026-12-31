import type { Room } from '@mastema/contracts';
import { awareness, type Command, secondsToTicks, type Stage } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel, type Duel, playerOf } from '../src/duel';
import { createPlayerView } from '../src/render/view';
import { createThreats, type News, type ThreatMark, type Threats } from '../src/render/view/threat';
import { boxesOf } from '../src/world/pieces';
import { withoutBrains } from './rooms';

const WARRIOR = 0;
const GOBLIN = 1;

const NEWS: News = {
  stage: 'unaware',
  live: true,
  dead: false,
  busy: false,
  struck: false,
};

const blank = (): ThreatMark => ({ sign: 'doubt', strength: 0 });

/** The one enemy, told the same for so many ticks. */
function tell(threats: Threats, ticks: number, news: Partial<News>): void {
  for (let tick = 0; tick < ticks; tick++) threats.note(0, { ...NEWS, ...news });
}

/** The sign that is drawn after the last tick, or `null`. */
function signed(threats: Threats): ThreatMark['sign'] | null {
  const mark = blank();
  return threats.mark(0, 1, mark) ? mark.sign : null;
}

function strengthOf(threats: Threats, part = 1): number {
  const mark = blank();
  return threats.mark(0, part, mark) ? mark.strength : 0;
}

/** Told once as unaware, so that he has been in view since before whatever comes. */
function watched(): Threats {
  const threats = createThreats(1);
  tell(threats, 1, {});
  return threats;
}

describe('the threat mark', () => {
  it.each<[Stage, ThreatMark['sign'] | null]>([
    ['unaware', null],
    ['suspicious', 'doubt'],
    ['alerted', 'hunt'],
    ['searching', 'doubt'],
    ['gaveUp', null],
  ])('shows for one who is %s: %s', (stage, sign) => {
    const threats = watched();
    tell(threats, 60, { stage });
    expect(signed(threats)).toBe(sign);
  });

  it('appears quickly and fades out slowly', () => {
    const threats = watched();
    tell(threats, 1, { stage: 'suspicious' });
    expect(strengthOf(threats)).toBeGreaterThan(0);
    expect(strengthOf(threats)).toBeLessThan(1);
    tell(threats, 5, { stage: 'suspicious' });
    expect(strengthOf(threats)).toBe(1);

    tell(threats, 18, { stage: 'unaware' });
    expect(strengthOf(threats)).toBeCloseTo(0.5, 9);
    expect(signed(threats)).toBe('doubt');
    tell(threats, 18, { stage: 'unaware' });
    expect(signed(threats)).toBeNull();
  });

  it('is drawn between two ticks between what it was and what it is', () => {
    const threats = watched();
    tell(threats, 3, { stage: 'suspicious' });
    expect(strengthOf(threats, 0.5)).toBeCloseTo((2 / 6 + 3 / 6) / 2, 9);
  });

  it('changes its shape at once, and does not blink while a stage flips', () => {
    const threats = watched();
    tell(threats, 10, { stage: 'suspicious' });
    tell(threats, 1, { stage: 'alerted' });
    expect(signed(threats)).toBe('hunt');
    expect(strengthOf(threats)).toBe(1);

    for (let flip = 0; flip < 5; flip++) {
      tell(threats, 3, { stage: 'gaveUp' });
      expect(strengthOf(threats)).toBeGreaterThan(0.8);
      tell(threats, 3, { stage: 'suspicious' });
    }
    expect(strengthOf(threats)).toBe(1);
  });

  it('is none for one that is not drawn', () => {
    const threats = createThreats(1);
    tell(threats, 60, { stage: 'alerted', live: false });
    expect(signed(threats)).toBeNull();
    expect(threats.start(0, 1)).toBe(0);
  });

  it('is gone at once from the dead', () => {
    const threats = watched();
    tell(threats, 30, { stage: 'alerted' });
    tell(threats, 1, { stage: 'alerted', dead: true });
    expect(signed(threats)).toBeNull();
    expect(threats.start(0, 1)).toBe(0);
  });

  it('is simply there as one comes into view', () => {
    const threats = createThreats(1);
    tell(threats, 30, { stage: 'alerted', live: false });
    tell(threats, 1, { stage: 'alerted' });
    expect(signed(threats)).toBe('hunt');
    expect(strengthOf(threats, 0)).toBe(1);
    expect(threats.start(0, 1)).toBe(0);
  });

  it('stays as it was while he sees it no more, whatever becomes of it', () => {
    const threats = watched();
    tell(threats, 10, { stage: 'suspicious' });
    tell(threats, 60, { stage: 'alerted', live: false });
    expect(signed(threats)).toBe('doubt');
    expect(strengthOf(threats)).toBe(1);

    // And what it is now is there when he sees it again.
    tell(threats, 1, { stage: 'unaware' });
    expect(signed(threats)).toBeNull();
  });
});

describe('the start', () => {
  const run = (threats: Threats, ticks: number, stage: Stage): number[] =>
    Array.from({ length: ticks }, () => {
      tell(threats, 1, { stage });
      return threats.start(0, 1);
    });

  it('comes as one becomes suspicious, and more strongly as it is alerted', () => {
    const threats = watched();
    const suspicious = run(threats, 40, 'suspicious');
    const alerted = run(threats, 40, 'alerted');

    expect(Math.max(...suspicious)).toBeGreaterThan(0.2);
    expect(Math.max(...alerted)).toBeGreaterThan(2 * Math.max(...suspicious) - 0.01);
    expect(Math.max(...alerted)).toBeLessThanOrEqual(1);
  });

  it('is brief and ends, leaving nothing', () => {
    const threats = watched();
    const after = run(threats, 60, 'alerted');
    expect(after[0]).toBeGreaterThan(0);
    expect(after.findIndex((value) => value === 0)).toBeGreaterThan(10);
    expect(after.findIndex((value) => value === 0)).toBeLessThanOrEqual(secondsToTicks(0.5));
    expect(after.slice(30).every((value) => value === 0)).toBe(true);
  });

  it('is moved by the ticks alone: asking again changes nothing', () => {
    const threats = watched();
    tell(threats, 5, { stage: 'alerted' });
    const first = threats.start(0, 0.3);
    expect(first).toBeGreaterThan(0);
    for (let frame = 0; frame < 100; frame++) threats.start(0, 0.3);
    expect(threats.start(0, 0.3)).toBe(first);
  });

  it('comes again for one who searched and finds him anew', () => {
    const threats = watched();
    run(threats, 40, 'suspicious');
    run(threats, 40, 'searching');
    expect(Math.max(...run(threats, 40, 'suspicious'))).toBeGreaterThan(0);
  });

  it.each<[Stage, Stage]>([
    ['suspicious', 'searching'],
    ['alerted', 'searching'],
    ['searching', 'gaveUp'],
    ['gaveUp', 'unaware'],
  ])('is none from %s to %s', (from, to) => {
    const threats = watched();
    run(threats, 40, from);
    expect(run(threats, 40, to).every((value) => value === 0)).toBe(true);
  });

  it('is none for a change that he did not see', () => {
    const threats = createThreats(1);
    // The change comes on the very tick on which he sees it first.
    expect(run(threats, 40, 'suspicious').every((value) => value === 0)).toBe(true);
    tell(threats, 10, { stage: 'suspicious', live: false });
    tell(threats, 1, { stage: 'alerted' });
    expect(run(threats, 40, 'alerted').every((value) => value === 0)).toBe(true);
  });

  it('is none for one who is at something, and is cut when it begins something', () => {
    const threats = watched();
    tell(threats, 1, { stage: 'alerted', busy: true });
    expect(threats.start(0, 1)).toBe(0);
    // Nor once that is over: the change is past.
    tell(threats, 1, { stage: 'alerted' });
    expect(threats.start(0, 1)).toBe(0);

    const second = watched();
    tell(second, 6, { stage: 'alerted' });
    expect(second.start(0, 1)).toBeGreaterThan(0);
    tell(second, 1, { stage: 'alerted', busy: true });
    expect(second.start(0, 1)).toBe(0);
    tell(second, 1, { stage: 'alerted' });
    expect(second.start(0, 1)).toBe(0);
  });

  it('is none on the tick on which a blow reaches it, for that has its own sign', () => {
    const threats = watched();
    tell(threats, 1, { stage: 'alerted', struck: true });
    expect(threats.start(0, 1)).toBe(0);
  });

  it('is cut when he sees it no more', () => {
    const threats = watched();
    tell(threats, 6, { stage: 'alerted' });
    tell(threats, 1, { stage: 'alerted', live: false });
    expect(threats.start(0, 1)).toBe(0);
  });
});

describe('a new fight and a saved run', () => {
  it('has nothing left after it is cleared', () => {
    const threats = watched();
    tell(threats, 6, { stage: 'alerted' });
    threats.clear();
    expect(signed(threats)).toBeNull();
    expect(threats.start(0, 1)).toBe(0);
    // And all that it then finds, it has not seen change.
    tell(threats, 1, { stage: 'suspicious' });
    expect(threats.start(0, 1)).toBe(0);
    expect(strengthOf(threats, 0)).toBe(1);
  });

  it('has every mark there, and no start, where a run was taken up', () => {
    const threats = createThreats(2);
    threats.snap(0, { ...NEWS, stage: 'alerted' });
    threats.snap(1, { ...NEWS, stage: 'alerted', live: false });
    const mark = blank();
    expect(threats.mark(0, 0, mark)).toBe(true);
    expect(mark).toEqual({ sign: 'hunt', strength: 1 });
    expect(threats.mark(1, 0, mark)).toBe(false);
    expect(threats.start(0, 1)).toBe(0);

    // What happens next is seen to happen.
    threats.note(0, { ...NEWS, stage: 'alerted' });
    expect(threats.start(0, 1)).toBe(0);
  });
});

describe('what the player is shown of being noticed', () => {
  const NUMBERS = entry(FEEL, 'standard').view;

  function rig(room: Room) {
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    return { duel, view: createPlayerView(duel, playerOf(room), NUMBERS) };
  }

  /** The goblin of the practice room, who sees the Warrior and does nothing. */
  const practice = () => rig(withoutBrains(entry(ROOMS, 'practice')));

  const stageOf = ({ sim }: Duel): Stage => awareness(sim, GOBLIN, WARRIOR).stage;

  function run(duel: Duel, ticks: number, ...commands: Command[]): void {
    duel.play(commands);
    for (let tick = 0; tick < ticks; tick++) duel.tick();
  }

  it('follows the stage of the enemy, from the first tick that he is drawn', () => {
    const { duel, view } = practice();
    const mark = blank();
    expect(view.threats.mark(GOBLIN, 1, mark)).toBe(false);
    let strongest = 0;
    for (let tick = 0; tick < 90; tick++) {
      run(duel, 1);
      strongest = Math.max(strongest, view.threats.start(GOBLIN, 1));
      const stage = stageOf(duel);
      expect(view.threats.mark(GOBLIN, 1, mark)).toBe(true);
      expect(mark.sign).toBe(stage === 'alerted' ? 'hunt' : 'doubt');
    }
    expect(stageOf(duel)).toBe('alerted');
    // It was seen to turn from the one into the other.
    expect(strongest).toBeGreaterThan(0.9);
  });

  it('comes in with the body', () => {
    const { duel, view } = practice();
    run(duel, 1);
    const mark = blank();
    expect(view.threats.mark(GOBLIN, 1, mark)).toBe(true);
    expect(mark.strength).toBeCloseTo(view.share(GOBLIN, 1), 9);
    expect(mark.strength).toBeLessThan(1);
  });

  it('is never of the Warrior himself', () => {
    const { duel, view } = practice();
    run(duel, 90);
    expect(view.threats.mark(WARRIOR, 1, blank())).toBe(false);
    expect(view.threats.start(WARRIOR, 1)).toBe(0);
  });

  it('is nothing of one that he does not see', () => {
    const { duel, view } = rig(entry(ROOMS, 'duel'));
    // The goblin hears him long before he sees it.
    for (let tick = 0; tick < 200; tick++) {
      run(duel, 1, { kind: 'move', character: WARRIOR, x: -1, z: 0, pace: 'run' });
      if (view.live(GOBLIN)) break;
      expect(view.threats.mark(GOBLIN, 1, blank())).toBe(false);
    }
    expect(stageOf(duel)).not.toBe('unaware');
  });

  it('is nothing of anyone once his own is dead', () => {
    const { duel, view } = rig(entry(ROOMS, 'practice'));
    for (let tick = 0; tick < 3000 && duel.diedAt(WARRIOR) === null; tick++) duel.tick();
    expect(duel.diedAt(WARRIOR)).not.toBeNull();
    expect(view.threats.mark(GOBLIN, 1, blank())).toBe(false);
    expect(view.threats.start(GOBLIN, 1)).toBe(0);
  });

  it('is forgotten by a restart', () => {
    const { duel, view } = practice();
    run(duel, 40);
    expect(view.threats.mark(GOBLIN, 1, blank())).toBe(true);

    duel.restart();
    expect(view.threats.mark(GOBLIN, 1, blank())).toBe(false);
    expect(view.threats.start(GOBLIN, 1)).toBe(0);
  });

  it('is there with no start where a saved run was taken up', () => {
    const { duel, view } = practice();
    // As the catch-up does it: the commands of the run are given to the ticks.
    for (let tick = 0; tick < 40; tick++) duel.tick([]);
    duel.takenUp();

    const mark = blank();
    expect(view.threats.mark(GOBLIN, 1, mark)).toBe(true);
    expect(mark.sign).toBe('hunt');
    expect(mark.strength).toBe(view.share(GOBLIN, 1));
    expect(view.threats.start(GOBLIN, 1)).toBe(0);
    run(duel, 1);
    expect(view.threats.start(GOBLIN, 1)).toBe(0);
  });

  it('is nothing in a room without a player', () => {
    const { duel, view } = rig(entry(ROOMS, 'torch-room'));
    run(duel, 5);
    expect(view.player).toBeUndefined();
  });

  it('takes its times from the ticks, and needs no time of its own to stand', () => {
    const { duel, view } = practice();
    run(duel, 3);
    const mark = blank();
    view.threats.mark(GOBLIN, 0.5, mark);
    const before = mark.strength;
    // Halted: frames are drawn and no tick runs.
    for (let frame = 0; frame < 600; frame++) view.threats.mark(GOBLIN, 0.5, mark);
    expect(mark.strength).toBe(before);
    expect(NUMBERS.fadeIn).toBeGreaterThan(0);
  });
});
