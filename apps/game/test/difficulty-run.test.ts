// The harness of the watched run of `make difficulty`: its halls, what is carried from one to the
// next, and what it says in sum. The measure itself is `difficulty/run.measure.ts`.
import { describe, expect, it } from 'vitest';

import { CHARACTERS, CONTENT, DUNGEONS, entry, FIGHTS, ROOMS, SKILLS } from '../src/content';
import {
  type Hall,
  hallRoom,
  lineOfRuns,
  reportRuns,
  rowsOf,
  type RunOptions,
  runRows,
} from './difficulty/run';

const kind = entry(DUNGEONS, 'catacombs');
const member = (character: string) => ({ character, personality: character });
const skirmisher = [member('goblin-skirmisher')];
const archer = [member('goblin-archer')];
const warrior = [member('orc-warrior')];
const brute = [member('orc-brute')];

const he = entry(CHARACTERS, 'warrior');
const whole = { health: he.health, bandages: he.supplies.bandages };

describe('the row of halls', () => {
  it("is the kind's table, the group before the exit last, for each count of its main rooms", () => {
    const side = [{ group: skirmisher, worth: 100 }];
    const fights = { halls: [archer, warrior], beforeExit: brute, side };

    const rows = rowsOf({ ...kind, mainRooms: { least: 5, most: 7 }, fights });

    // Two of the main rooms are the entrance and the exit, and no side room is in the row.
    expect(rows).toEqual([
      [archer, warrior, brute],
      [archer, warrior, warrior, brute],
      [archer, warrior, warrior, warrior, brute],
    ]);
  });

  it('has four halls or five in the catacombs', () => {
    const rows = rowsOf(kind);

    expect(rows.map(({ length }) => length)).toEqual([4, 5]);
    for (const row of rows) expect(row.at(-1)).toEqual(kind.fights.beforeExit);
  });
});

describe('a hall of the row', () => {
  const duel = entry(ROOMS, 'duel');

  it('is the room of the duel, the group where its fights put those against him', () => {
    const alone = hallRoom(brute);

    expect({ ...alone, spawns: duel.spawns }).toEqual(duel);
    expect(alone.spawns).toEqual([duel.spawns[0], { ...duel.spawns[1], ...member('orc-brute') }]);
  });

  it.each([
    { group: [...skirmisher, ...archer], fight: 'skirmisher-and-archer' },
    { group: [...skirmisher, ...skirmisher, ...archer], fight: 'two-skirmishers-and-archer' },
  ])('places a group of its size as the fight $fight does', ({ group, fight }) => {
    const { room, spawns } = entry(FIGHTS, fight);

    expect(room).toBe(duel.id);
    expect(hallRoom(group).spawns).toEqual(spawns);
  });

  it('has no place for more than those fights have', () => {
    expect(() => hallRoom([...archer, ...archer, ...archer, ...archer])).toThrow(
      'No fight in the room of the duel places 4',
    );
  });
});

describe('a run through the row', () => {
  const [row = []] = rowsOf(kind);

  /** The runs through one row. */
  async function through(halls: typeof row, options: RunOptions): Promise<Hall[][]> {
    const [runs = []] = await runRows([halls], options);
    return runs;
  }

  /** The first hall of one run of a row that is this group alone. */
  async function met(group: (typeof row)[number], blow: boolean, content = CONTENT): Promise<Hall> {
    const [[hall] = []] = await through([group], { runs: 1, blow, content });
    if (!hall) throw new Error('A run has a first hall');
    return hall;
  }

  /** That each hall begins with what the one before it left, up to the first that he loses. */
  function expectCarried(runs: readonly Hall[][], halls: number): void {
    for (const run of runs) {
      for (const [place, hall] of run.entries()) {
        const before = run[place - 1];
        if (!before) continue;
        expect(hall.came.health).toBeCloseTo(before.left.health, 9);
        expect(hall.came.bandages).toBe(before.left.bandages);
      }
      expect(run.slice(0, -1).filter(({ won }) => !won)).toEqual([]);
      expect(run.length === halls || run.at(-1)?.won === false).toBe(true);
    }
  }

  it('keeps one health from hall to hall, and ends at the first that he loses', async () => {
    const runs = await through(row, { runs: 12, blow: false });

    expectCarried(runs, row.length);
    expect(runs.map((run) => run[0]?.came)).toEqual(runs.map(() => whole));
    const later = runs.flatMap((run) => run.slice(1));
    expect(later.some(({ came }) => came.health < whole.health)).toBe(true);
  });

  it('takes his bandages from hall to hall', async () => {
    // He cannot fall, so he lives to dress what two goblins and an archer do to him.
    const hardy = { ...he, health: 10_000 };
    const content = { ...CONTENT, characters: { ...CHARACTERS, [he.id]: hardy } };
    const group = [...skirmisher, ...skirmisher, ...archer];
    const halls = [group, group, group];

    const runs = await through(halls, { runs: 2, blow: false, content });

    expectCarried(runs, halls.length);
    const later = runs.flatMap((run) => run.slice(1));
    expect(later.some(({ came }) => came.bandages < whole.bandages)).toBe(true);
  });

  it('says of each of two rows what it would of it alone, though they share halls', async () => {
    const shared = [skirmisher, archer];
    const rows = [
      [...shared, brute],
      [...shared, skirmisher, brute],
    ];
    const options = { runs: 4, blow: true };

    const together = await runRows(rows, options);

    const alone = [];
    for (const halls of rows) alone.push(await through(halls, options));
    expect(together).toEqual(alone);
    // A hall that both come to is the very same fight, and not one like it.
    expect(together[1]?.[0]?.[0]).toBe(together[0]?.[0]?.[0]);
  });

  it('face to face begins everyone whole', async () => {
    expect((await met(brute, false)).first).toBe(entry(CHARACTERS, 'orc-brute').health);
  });

  it.each([
    // 45 of 60, all of 45, and 45 less what the brute takes off a blunt blow from 185.
    { group: skirmisher, first: 15 },
    { group: archer, first: 0 },
    { group: brute, first: 149 },
  ])('with a first blow begins $group.0.character at $first', async ({ group, first }) => {
    const hall = await met(group, true);

    expect(hall.first).toBe(first);
    expect(hall.came).toEqual(whole);
  });

  it('takes an archer alone with the blow, and it costs him nothing', async () => {
    expect(await met(archer, true)).toMatchObject({ won: true, ticks: 1, left: whole });
  });

  it("takes the size of that blow from the Warrior's smash", async () => {
    const smash = { ...entry(SKILLS, 'overhead-smash'), damage: 10 };
    const content = { ...CONTENT, skills: { ...SKILLS, [smash.id]: smash } };

    expect((await met(skirmisher, true, content)).first).toBe(50);
    expect((await met(brute, true, content)).first).toBe(177);
  });

  it('ends where a hall runs out of time', async () => {
    const [run] = await through(row, { runs: 1, blow: false, timeOut: 30 });

    expect(run).toMatchObject([{ won: false, timedOut: true, ticks: 30 }]);
  });
});

describe('what the runs say in sum', () => {
  const hall = (won: boolean, seconds: number, timedOut = false): Hall => ({
    came: whole,
    first: 60,
    left: whole,
    won,
    timedOut,
    ticks: seconds * 60,
  });
  // One gets out, one falls in the second hall, and one runs out of time in the first.
  const runs = [
    [hall(true, 20), hall(true, 30), hall(true, 40)],
    [hall(true, 20), hall(false, 25)],
    [hall(false, 150, true)],
  ];

  it('is who got out, how far they came, where they ended and how long it took', () => {
    expect(reportRuns('first blow', 3, runs)).toEqual({
      way: 'first blow',
      halls: 3,
      runs: 3,
      out: 1,
      rate: 33.3,
      margin: 53.3,
      passed: 1.33,
      endedIn: [1, 1, 0],
      timedOut: 1,
      seconds: { tenth: 45, median: 90, ninetieth: 150 },
    });
  });

  it('is one line for a pull request', () => {
    expect(lineOfRuns(reportRuns('face to face', 3, runs), 12.4)).toBe(
      'run, 3 halls, face to face: 1 of 3 out, 33.3 % ±53.3, 1.33 halls passed, ' +
        'ended in hall 1 to 3: 1 1 0, median 90 s of fighting, 1 timed out, 12 s (watched)',
    );
  });
});
