// What "How to play" says (`src/page/how-to.ts`).
import { describe, expect, it } from 'vitest';

import { CLASSES } from '../src/classes';
import { BURNABLES, CHARACTERS, COMBAT_RULES, SKILLS, entry } from '../src/content';
import { bindingsOf } from '../src/input/bindings';
import { byKey, KEYS } from '../src/input/keys';
import { howToOf } from '../src/page/how-to';

const PLAYED = Object.keys(CLASSES) as (keyof typeof CLASSES)[];

const skillsOf = (played: keyof typeof CLASSES): readonly string[] =>
  entry(CHARACTERS, CLASSES[played].character).skills;

describe.each(PLAYED)('how to play the %s', (played) => {
  const howTo = howToOf(KEYS, played);

  it('lists every bound key, and each once', () => {
    const listed = [...howTo.keys, ...howTo.skills].flatMap(({ codes }) => codes);

    expect(listed.sort()).toEqual(Object.keys(KEYS).sort());
  });

  it('has a row and a line for each of its skills, in the order of their keys', () => {
    expect(howTo.skills.map(({ name }) => name)).toEqual(
      byKey(skillsOf(played)).flatMap((id) => (id === undefined ? [] : [entry(SKILLS, id).name])),
    );
    for (const skill of howTo.skills) {
      expect(skill.does, skill.name).not.toBe('');
      expect(skill.keys, skill.name).not.toBe('');
    }
  });

  it('says of every key what it does', () => {
    for (const { keys, does } of howTo.keys) {
      expect(does, keys).not.toBe('');
      expect(keys).not.toMatch(/Key|Digit|Mouse/);
    }
  });
});

describe('how to play', () => {
  it('writes keys that do one thing in one row, as the keyboard has them', () => {
    const rows = howToOf(KEYS, 'warrior').keys.map(({ keys }) => keys);

    expect(rows).toContain('W A S D');
    expect(rows).toContain('Shift');
    expect(rows).toContain('Esc P');
    expect(rows).toContain('`');
  });

  it('follows the keys that it is given', () => {
    // The hand and letting the torch fall, the other way round.
    const rebound = { ...KEYS, KeyF: entry(KEYS, 'KeyG'), KeyG: entry(KEYS, 'KeyF') };
    const rowOf = (bindings: typeof KEYS, keys: string) =>
      howToOf(bindings, 'warrior').keys.find((row) => row.keys === keys)?.does;

    expect(rowOf(rebound, 'G')).toBe(rowOf(KEYS, 'F'));
  });

  it.each(PLAYED)('shows the %s the keys that he has chosen, for acts and skills', (played) => {
    const chosen = { up: 'ArrowUp', pause: 'KeyX', 'skill-6': 'KeyV', dodge: 'Mouse1' };
    const bindings = bindingsOf(chosen);
    const howTo = howToOf(bindings, played);
    const rows = howTo.keys.map(({ keys }) => keys);

    expect(rows).toContain('↑ A S D');
    expect(rows).toContain('Esc X');
    expect(rows).toContain('MMB');
    expect(howTo.skills.at(-1)).toMatchObject({ name: 'Bandage', keys: 'V' });
    expect([...howTo.keys, ...howTo.skills].flatMap(({ codes }) => codes).sort()).toEqual(
      Object.keys(bindings).sort(),
    );
  });

  it('names the key of the potion, and what ends a draught', () => {
    const row = howToOf(KEYS, 'hunter').keys.find((each) => each.codes.includes('Digit3'));

    expect(row?.keys).toBe('3');
    expect(row?.does).toMatch(/potion.*stand still.*dodge/i);
  });

  it('names the skills of the axe at the keys of those that they replace, for the Warrior', () => {
    const { wielded, skills, keys } = howToOf(KEYS, 'warrior');

    expect(wielded.map(({ name, keys: printed }) => [name, printed])).toEqual([
      ['Chop', 'LMB'],
      ['Sunder', 'E'],
      ['Hamstring', '1'],
    ]);
    for (const { does } of wielded) expect(does).toMatch(/^With the axe\. [A-Z].*\.$/);
    expect(skills.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Cleave', 'Overhead Smash', 'Whirlwind']),
    );
    expect(keys.find((row) => row.keys === 'X')?.does).toMatch(/weapon.*stand still/i);
  });

  it.each(['rogue', 'hunter'])(
    'names no skill of a weapon to the %s, and names its key',
    (played) => {
      const { wielded, keys } = howToOf(KEYS, played);

      expect(wielded).toEqual([]);
      expect(keys.some((row) => row.codes.includes('KeyX'))).toBe(true);
    },
  );

  it.each(PLAYED)('tells the %s how to set things alight, and how to roll fire off', (played) => {
    const { keys, rules } = howToOf(KEYS, played);
    const rowOf = (code: string) => keys.find((row) => row.codes.includes(code))?.does;

    expect(rowOf('KeyF')).toMatch(/set a barrel or a crate alight with your torch/);
    expect(rowOf('KeyT')).toMatch(/sets alight a barrel or a crate that it lands beside/);
    expect(keys.map(({ does }) => does).join(' ')).toMatch(/torch fall\. It too sets alight/);
    expect(rowOf('Space')).toMatch(/rolls out the flames on you/);
    // Not all fire: a brazier and a torch on the floor burn nobody.
    expect(rules.join(' ')).toContain(
      'The flames of a pyre, a barrel, a crate or a door set alight whoever touches them, your foes as well: 5 health a second in them and for 5 s after. A dodge rolls it out.',
    );
  });

  it('names the key of the elixir', () => {
    const row = howToOf(KEYS, 'hunter').keys.find((each) => each.codes.includes('Digit4'));

    expect(row?.keys).toBe('4');
    expect(row?.does).toMatch(/elixir.*stand still/i);
  });

  it('says how near one who sneaks comes, and that a lit torch in the hand undoes it', () => {
    const line = howToOf(KEYS, 'warrior').rules.find((rule) => /sneak/i.test(rule));

    expect(line).toMatch(/nearly silent.*1\.8 m.*Hunter at 1\.4 m.*Rogue at 1 m/);
    expect(line).toMatch(/lit torch in your hand.*let it fall first/);
  });

  it('says where it speaks of energy that foes tire too, and what one sees then', () => {
    const line = howToOf(KEYS, 'warrior').rules.find((rule) => /energy/i.test(rule));

    expect(line).toMatch(/foes tire too.*stoops and pants/i);
  });

  it('says that a harder guard keeps the richer treasure', () => {
    expect(howToOf(KEYS, 'hunter').rules.join(' ')).toMatch(
      /harder guard keeps the richer treasure/,
    );
  });

  it('says that the Hunter lights an arrow at a fire, and what it then does', () => {
    const { keys, rules } = howToOf(KEYS, 'hunter');
    const hand = keys.find((each) => each.codes.includes('KeyF'));

    expect(hand?.does).toMatch(/light an arrow at a fire \(the Hunter\)/);
    expect(rules.join(' ')).toMatch(
      /The Hunter lights an arrow at any fire\. For 10 s his next shot burns/,
    );
  });

  it.each(PLAYED)('tells the %s how a wooden door is burnt, and what then', (played) => {
    const { keys, rules } = howToOf(KEYS, played);
    const rowOf = (code: string) => keys.find((row) => row.codes.includes(code))?.does;
    const lasts = String(entry(BURNABLES, 'door').lasts);

    expect(rowOf('KeyF')).toMatch(/or a wooden door while you hold the guard key/);
    expect(rowOf('KeyT')).toMatch(/and a shut door$/);
    expect(rules.join(' ')).toContain(
      `A wooden door burns for ${lasts} s and is then open for good: nobody opens it meanwhile, and its fire shows on both sides.`,
    );
  });

  it.each(PLAYED)('tells the %s of his flint, and how long it takes', (played) => {
    const { keys, rules } = howToOf(KEYS, played);
    const { seconds } = entry(COMBAT_RULES, 'rules').torch.flint;

    expect(keys.find((row) => row.codes.includes('KeyF'))?.does).toMatch(
      /stand still: it strikes your flint at a dark torch or brazier, or at your own torch$/,
    );
    expect(rules.join(' ')).toContain(`with your flint: ${String(seconds)} s, standing still`);
  });

  it.each(PLAYED)('tells the %s that G puts the torch away, which puts it out', (played) => {
    const { keys, rules } = howToOf(KEYS, played);

    expect(keys.find((row) => row.codes.includes('KeyG'))?.does).toMatch(
      /^Put your torch away, which puts it out/,
    );
    expect(keys.find((row) => row.codes.includes('KeyH'))?.does).toMatch(/^Let your torch fall/);
    expect(rules.join(' ')).toContain('put it away or let it fall first');
  });

  it('says which foes keep off a fire, and which light again what is put out', () => {
    const line = howToOf(KEYS, 'rogue').rules.find((rule) => /hear/i.test(rule));
    const keepOff = Object.values(CHARACTERS)
      .filter(({ fearsFire }) => fearsFire.keeps > 0)
      .map(({ id }) => id);

    expect(line).toMatch(/Goblins keep away from a fire that they see, orcs only step out of it/);
    expect(line).toMatch(
      /goblin with a torch lights again a wall torch or a brazier that you put out/,
    );
    expect(keepOff.sort()).toEqual(['goblin-archer', 'goblin-skirmisher']);
  });

  it('names the class and tells a newcomer no more than six things', () => {
    const { playerClass, rules } = howToOf(KEYS, 'rogue');

    expect(playerClass).toBe('Rogue');
    expect(rules.length).toBeLessThanOrEqual(6);
    for (const word of [/light/i, /guard/i, /sneak/i, /energy/i, /hear/i, /grate.*for good/i]) {
      expect(rules.join(' ')).toMatch(word);
    }
  });
});
