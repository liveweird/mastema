// The icons of the skills: a few large pieces each, in a box of 64. Every one has a seed of its own.
import {
  arc,
  at,
  axe,
  burst,
  circle,
  dagger,
  icon,
  pane,
  ribbon,
  ring,
  shield,
  sword,
} from './shapes.mjs';

export const SKILLS = {
  cleave: icon(
    2,
    ...[0, 1, 2].map((i) =>
      pane(
        ['wine', 'ruby', 'flame'][i],
        arc((a) => 27.5 - (a + 175) / 9, 31.5, -175 + i * 42, -133 + i * 42, 32, 36),
        1.15,
      ),
    ),
    ...at(54, 27, 43, 1, sword(36)),
  ),
  'shield-bash': icon(
    3,
    ...at(-13, 24, 32, 1.08, shield('steel', 'pale')),
    ...at(-13, 24, 32, 1, [pane('gold', circle(0, -5, 7), 1.2)]),
    ...burst(38, 31, 9, 26, [-52, -18, 16, 50], ['gold', 'flame']),
  ),
  'overhead-smash': icon(
    4,
    ...burst(32, 52, 8, 31, [-172, -140, -40, -8], ['flame', 'gold', 'gold', 'flame']),
    pane('earth', 'M2 54H62L54 62H10Z', 1.3),
    ...at(180, 32, 19, 1.02, sword(37)),
  ),
  whirlwind: icon(
    5,
    ...[0, 120, 240].flatMap((a) =>
      at(a, 32, 32, 1, [
        pane('white', 'M-4 -5C-12 -13 -8 -28 8 -30L6 -19C0 -17 0 -10 4 -5Z', 1.15),
        pane('teal', 'M8 -30C18 -31 27 -24 29 -13C22 -19 13 -21 6 -19Z', 1.6),
      ]),
    ),
    pane('gold', circle(32, 32, 6), 1.25),
  ),
  'hold-ground': icon(
    6,
    pane('steel', 'M20 3H42L41 14H20Z', 1.2),
    pane('pale', 'M20 14H41L40 26C40 30 41 32 43 34L22 36C20 32 20 20 20 14Z', 1.05),
    pane('steel', 'M22 36L43 34C52 37 60 40 61 51H38C37 44 33 40 22 36Z', 1.25),
    pane('white', 'M22 36C33 40 37 44 38 51H15C15 45 18 40 22 36Z', 1),
    pane('gold', 'M3 52H32V62H9Z', 1),
    pane('straw', 'M32 52H61L56 62H32Z', 0.95),
  ),
  bandage: icon(
    7,
    ...at(40, 32, 32, 1, [
      pane('straw', 'M-6 -20C-14 -20 -15 -31 -7 -32C-3 -36 5 -36 7 -31C15 -30 14 -20 6 -20Z', 1.1),
      pane('straw', 'M-6 20C-14 20 -15 31 -7 32C-3 36 5 36 7 31C15 30 14 20 6 20Z', 1.1),
      pane('white', 'M-9 -19L10 -21V-9L-10 -5Z', 1.15),
      pane('ruby', 'M-10 -5L10 -9V3L-10 7Z', 1.2),
      pane('white', 'M-10 7L10 3V18L-9 20Z', 1.05),
    ]),
  ),
  guard: icon(
    8,
    ...at(0, 32, 32, 1.16, shield()),
    pane('gold', 'M28.6 2H35.4V25H46V31.5H35.4V63H28.6V31.5H18V25H28.6Z', 1.2),
  ),
  dodge: icon(
    9,
    pane('teal', 'M2 16C14 10 22 12 30 18L26 27C18 21 10 21 0 26Z', 1.5),
    pane('green', 'M0 36C10 31 18 33 24 38L20 46C14 42 8 42 1 46Z', 1.7),
    pane('gold', 'M33 17C42 14 49 20 47 28L39 39L27 33Z', 1.15),
    pane('straw', 'M27 33L39 39L35 47L17 60L9 55L25 43Z', 1.05),
    pane('gold', 'M39 39L52 48L50 62H41L42 51L35 47Z', 1.1),
    pane('straw', 'M47 24L61 32L57 39L44 32Z', 1),
    pane('flesh', circle(48, 9.5, 8), 1.2),
  ),
  // The Rogue's.
  stab: icon(
    41,
    pane('ruby', 'M3 6L40 23L3 17Z', 1.2),
    pane('flame', 'M3 58L40 41L3 47Z', 1.15),
    ...at(90, 26, 32, 1.12, dagger(33)),
  ),
  backstab: icon(
    42,
    pane('moss', 'M25 26C10 28 2 38 1 62H25Z', 1.7),
    pane('moss', 'M25 26C40 28 48 38 49 62H25Z', 1.25),
    pane('flesh', 'M19 20H31V28L25 32L19 28Z', 0.9),
    pane('earth', circle(25, 13, 11), 1.35),
    pane('ruby', 'M23 38C29 45 33 50 30 56C26 61 18 60 16 54C16 48 19 43 23 38Z', 1.4),
    ...at(-133, 43, 31, 1.08, dagger(29)),
  ),
  'poisoned-blade': icon(
    43,
    pane('green', ribbon('49 29 9, 44 35 9, 32 37 9, 20 39 9, 14 45 9'), 1.1),
    ...at(180, 32, 21, 0.9, dagger(47)),
    pane('green', ribbon('14 26 9, 22 27 10, 32 25 10, 43 24 10, 49 29 9'), 1.9),
    pane('green', ribbon('14 45 9, 20 50 9, 32 50 8, 44 51 6, 56 59 2'), 1.7),
    pane('green', 'M20 20L22 32L12 35L1 30L3 23L12 18Z', 2.1),
    pane('gold', circle(12, 26, 2.6), 1.3, 1.4),
  ),
  'throw-sand': icon(
    44,
    ...[-92, -66, -40, -14].map((a, i) =>
      pane(i % 2 ? 'earth' : 'straw', arc(10, 28 + 2 * i, a - 8, a + 8, 23, 39), i % 2 ? 2.1 : 1.1),
    ),
    pane('earth', 'M11 5L17 1L20 8L14 11Z', 2.1),
    pane('straw', 'M34 3L41 1L43 8L37 10Z', 1.15),
    pane('earth', 'M53 8L60 5L62 12L56 14Z', 2.1),
    pane('straw', 'M56 22L63 20L64 27L58 28Z', 1.15),
    pane('violet', 'M1 46L13 42L21 57L11 62H1Z', 1.7),
    pane(
      'flesh',
      'M13 42L10 29C12 24 18 25 20 31L23 39L48 44C54 46 53 52 48 52L38 55C33 59 28 60 21 57Z',
      1.15,
    ),
  ),
  snuff: icon(
    45,
    pane('steel', ribbon('32 30 3, 26 24 7, 33 17 10, 42 11 9, 38 3 5'), 1.2),
    pane('white', 'M24 34H40V55H24Z', 1.15),
    pane('gold', 'M10 55H54L47 63H17Z', 1.1),
    pane('ruby', circle(32, 31, 4), 1.4),
  ),
  // The Hunter's.
  'quick-shot': icon(
    46,
    pane('white', 'M31 3L8 32L31 61L28 62L4 32L28 2Z', 1.1, 1.6),
    pane('gold', 'M27 1C56 8 60 22 58 32H50C51 24 46 14 27 8Z', 1),
    pane('earth', 'M27 63C56 56 60 42 58 32H50C51 40 46 50 27 56Z', 1.7),
    pane('straw', 'M6 29.5H50V34.5H6Z', 1.1),
    pane('white', 'M48 22L63 32L48 42Z', 1.25),
    pane('ruby', 'M2 24H14L20 32L14 40H2L7 32Z', 1.2),
  ),
  'aimed-shot': icon(
    47,
    ...ring(13, 25, 4, ['white', 'pale'], 27, 37),
    pane('ruby', circle(27, 37, 13), 1.1),
    ...at(45, 27, 37, 1, [
      pane('straw', 'M-2.7 0V-32H2.7V0Z', 1.15),
      pane('gold', 'M0 -21L8 -28V-42L0 -35L-8 -42V-28Z', 1.2),
    ]),
  ),
  'crippling-bolt': icon(
    48,
    ...at(45, 32, 32, 0.93, [
      pane('white', 'M-30 -9L0 9L30 -9L30 -5L0 13L-30 -5Z', 1, 1.6),
      pane('earth', 'M-5 -20H5V18L9 36H-9L-5 18Z', 1.6),
      pane('steel', 'M-33 -6C-26 -26 26 -26 33 -6L26 -5C18 -16 -18 -16 -26 -5Z', 1.2),
      pane('ruby', 'M-2.7 8V-28H2.7V8Z', 1.3),
      pane('white', 'M0 -42L8 -27H-8Z', 1.25),
    ]),
  ),
  kick: icon(
    49,
    ...at(-104, 30, 35, 0.95, [
      pane('moss', 'M-9 -29H10L8 -16H-9Z', 1.5),
      pane('earth', 'M-9 -16H8L7 -3L-10 2C-11 -4 -10 -10 -9 -16Z', 1.6),
      pane('earth', 'M-10 2L7 -3C12 2 27 1 29 10H-12C-12 7 -11 4 -10 2Z', 1.25),
      pane('gold', 'M-13 10H30V16H-13Z', 0.8),
    ]),
    ...burst(41, 29, 11, 24, [-66, -31, 5, 41], ['flame', 'gold']),
  ),
  knife: icon(
    50,
    ...at(-38, 37, 40, 0.94, [
      pane('white', 'M-8 0V-36L-4 -46C6 -42 10 -30 10 -16V0Z', 1.25),
      pane('pale', 'M-8 0V-36L-4 -46C-1 -40 0 -30 0 0Z', 0.9),
      pane('gold', 'M-10 0H12V6H-10Z', 1.15),
      pane('earth', 'M-6 6H8L7 14C9 18 9 22 10 26H-7C-5 20 -5 14 -6 6Z', 1.7),
    ]),
  ),
  // With the Warrior's axe.
  chop: icon(
    51,
    pane('ruby', arc(36, 49, -104, -80, 13, 60), 1.15),
    pane('flame', arc(35, 50, -78, -54, 13, 60), 1.15),
    ...at(38, 34, 32, 0.84, axe(43)),
  ),
  sunder: icon(
    52,
    ...at(-13, 25, 40, 0.94, [
      pane('gold', arc(16, 23, 90, 270, 0, 0), 0.95),
      pane('earth', 'M0 -16A16 16 0 0 0 0 16L-6 8L2 2L-5 -6Z', 1.7),
    ]),
    ...at(13, 40, 40, 0.94, [
      pane('gold', arc(16, 23, -90, 90, 0, 0), 0.95),
      pane('earth', 'M0 -16A16 16 0 0 1 0 16L-6 10L2 3L-5 -5Z', 1.4),
    ]),
    ...at(100, 34, 12, 0.76, axe(41)),
  ),
  hamstring: icon(
    53,
    // The leg of the wound that it gives, seen from the other side.
    pane('flesh', 'M46 1H24L9 27L19 48L1 55V63H38V46L30 29L46 17Z', 1.15),
    ...at(196, 53, 36, 0.8, axe(40)),
    pane('ruby', 'M23 20L30 27L41 24L34 32L38 42L29 37L20 41L24 32Z', 1.4),
  ),
};
