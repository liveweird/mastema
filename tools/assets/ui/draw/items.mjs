// The icons of what is carried: items and ammunition. The first number is the seed.
import { at, circle, icon, pane } from './shapes.mjs';

export const ITEMS = {
  'healing-potion': icon(
    10,
    pane('white', 'M25 12H39V24H25Z', 1),
    pane('pale', 'M25 24H39C48 27 54 34 55 41H9C10 34 16 27 25 24Z', 1.1),
    pane('ruby', 'M9 41H32V62C18 62 8 54 9 41Z', 1.3),
    pane('ruby', 'M32 41H55C56 54 46 62 32 62Z', 1),
    pane('gold', 'M22 3H42V12H22Z', 1.1),
  ),
  // A squat jug of dark clay with its neck to one side, a handle and the oil on its belly.
  'oil-flask': icon(
    13,
    pane('earth', 'M22 13H36V24H22Z', 1.25),
    pane('pale', 'M20 5H38V13H20Z', 1),
    pane('slate', 'M36 14H46C54 15 57 22 53 32L47 29C49 24 48 21 43 21H36Z', 1.4),
    pane('earth', 'M22 24H36C50 26 59 35 59 45C59 56 48 62 29 62C10 62 3 56 3 45C3 35 10 26 22 24Z', 1.35),
    pane('gold', 'M29 30C34 38 39 43 39 49C39 55 35 58 29 58C23 58 19 55 19 49C19 43 24 38 29 30Z', 1.5),
  ),
  'elixir-none': icon(
    11,
    pane('earth', 'M25 2H39V11H25Z', 1.2),
    pane('pale', 'M26 11H38V25H26Z', 0.9),
    pane('slate', 'M26 25H38C43 28 45 32 45 37V46H19V37C19 32 21 28 26 25Z', 1.2),
    pane('slate', 'M19 46H45V57C45 61 43 62 40 62H24C21 62 19 61 19 57Z', 0.8),
  ),
  axe: icon(
    12,
    pane('earth', 'M25 2H33V9H25Z', 1.5),
    pane('earth', 'M25 28H33L35 62H26Z', 1.5),
    pane('steel', 'M21 9H40L42 28H21Z', 1.1),
    pane('white', 'M40 9C47 8 53 5 58 1C63 14 62 32 54 45C51 36 47 30 42 28Z', 1.2),
  ),
  'elixir-of-owls-eyes': icon(
    61,
    pane('pale', 'M26 11H38V22H26Z', 1),
    pane('gold', 'M24 2H40V11H24Z', 1.1),
    pane('violet', 'M6 15L21 22H43L58 15C63 32 60 62 32 62C4 62 1 32 6 15Z', 1.6),
    pane('gold', circle(20, 37, 10.5), 1.25),
    pane('gold', circle(44, 37, 10.5), 1.25),
    pane('soot', circle(20, 37, 4.6), 0.8),
    pane('soot', circle(44, 37, 4.6), 0.8),
    pane('flame', 'M27 46H37L32 56Z', 1.1),
  ),
  'elixir-of-stoneskin': icon(
    62,
    pane('earth', 'M22 2H42V11H22Z', 1.6),
    pane('pale', 'M25 11H39V22H25Z', 0.9),
    pane('slate', 'M14 22H36L34 35H6Z', 1.7),
    pane('steel', 'M36 22H50L58 35H34Z', 1),
    pane('steel', 'M6 35H22L24 49H4Z', 0.95),
    pane('slate', 'M22 35H46L45 49H24Z', 1.3),
    pane('earth', 'M46 35H58L60 49H45Z', 1.2),
    pane('earth', 'M4 49H34L33 62H9Z', 1.1),
    pane('slate', 'M34 49H60L55 62H33Z', 1.7),
  ),
  'elixir-of-swiftness': icon(
    63,
    pane('white', 'M27 31C22 18 14 11 1 9C1 16 4 21 9 25C6 25 5 26 5 28C8 36 16 42 27 42Z', 1.2),
    pane(
      'white',
      'M37 31C42 18 50 11 63 9C63 16 60 21 55 25C58 25 59 26 59 28C56 36 48 42 37 42Z',
      1.05,
    ),
    pane('pale', 'M27 10H37V22L41 32H23L27 22Z', 1.1),
    pane('teal', 'M23 32H41L42 44C42 54 38 59 32 62C26 59 22 54 22 44Z', 1.75),
    pane('gold', 'M25 1H39V10H25Z', 1.15),
  ),
  'weapon-none': icon(
    64,
    ...at(42, 30, 32, 0.8, [
      pane('earth', 'M-4 -27H4V41H-4Z', 0.95),
      pane('slate', 'M-8 -21H12L14 -2H-8Z', 0.85),
      pane('steel', 'M12 -21C19 -22 25 -25 29 -29C34 -16 32 1 25 12C22 4 18 0 14 -2Z', 0.7),
    ]),
    ...at(-42, 38, 41, 0.86, [
      pane('slate', 'M-5 0V-36L0 -44L5 -36V0Z', 1.3),
      pane('earth', 'M-12 0H12V7H-12Z', 1.1),
      pane('slate', 'M-3.5 7H3.5V20H-3.5Z', 0.8),
    ]),
  ),
};

// A stick, the rag bound round its head and the flame over it, leaning as it is carried.
ITEMS.torch = icon(
  65,
  ...at(18, 32, 33, 1, [
    pane('earth', 'M-4 4H4L3 30H-3Z', 1.4),
    pane('slate', 'M-9 -7H9L6 7H-6Z', 1.2),
    pane('flame', 'M1 -33C6 -25 14 -20 13 -13C12 -8 7 -6 0 -6C-7 -6 -13 -9 -12 -15C-11 -22 -2 -23 1 -33Z', 1.3),
    pane('gold', 'M0 -22C3 -18 7 -15 6 -11C5 -8 -5 -8 -6 -12C-6 -16 -2 -17 0 -22Z', 1.5),
  ]),
);

export const AMMUNITION = {
  arrow: icon(
    71,
    ...at(45, 32, 32, 0.92, [
      pane('gold', 'M-4 34V-20H4V34Z', 1.2),
      pane('ruby', 'M0 20L11 10V29L0 39L-11 29V10Z', 1.3),
      pane('white', 'M0 -40L15 -12L0 -18L-15 -12Z', 1.25),
    ]),
  ),
  bolt: icon(
    72,
    ...at(45, 33, 31, 1, [
      pane('earth', 'M-5.5 -14H5.5V16H-5.5Z', 1.9),
      pane('green', 'M-5.5 3L-14 13V34L0 25L14 34V13L5.5 3Z', 2),
      pane('white', 'M0 -36L12 -12H-12Z', 1.2),
    ]),
  ),
};
