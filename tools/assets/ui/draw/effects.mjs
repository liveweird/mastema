// The icons of the effects: two to four pieces each, for they are shown at 26 pixels.
import { circle, icon, pane, ribbon } from './shapes.mjs';

export const EFFECTS = {
  'head-wound': icon(
    80,
    pane(
      'straw',
      'M59 29C59 42 52 46 48 48V62H18V49C10 46 5 40 5 29C5 12 16 2 32 2S59 12 59 29Z',
      1.15,
    ),
    pane('soot', circle(21, 35, 8.5), 0.7),
    pane('soot', circle(44, 35, 8.5), 0.7),
    pane('ruby', 'M29 -1L49 8L41 15L49 26L31 19L35 11L26 6Z', 1.4),
  ),
  'arm-wound': icon(
    81,
    pane(
      'flesh',
      'M20 62V42L4 27C1 22 7 18 11 21L20 27L16 8C16 3 23 2 25 7L29 21V4C30 -1 37 -1 38 4V21L43 7C45 3 52 4 51 9L46 28C46 34 45 38 44 42V62Z',
      1.15,
    ),
    pane('ruby', 'M18 48L36 38L34 44L48 40L30 54L31 48L18 56Z', 1.45),
  ),
  'leg-wound': icon(
    82,
    pane('flesh', 'M8 1H32L47 27L36 48L61 55V63H16V46L25 29L8 17Z', 1.15),
    pane('ruby', 'M14 26L34 14L32 21L54 16L30 37L31 29L15 36Z', 1.45),
  ),
  bleeding: icon(
    83,
    pane(
      'ruby',
      'M26 1C36 17 47 28 47 41C47 54 38 62 26 62C14 62 5 54 5 41C5 28 16 17 26 1Z',
      1.25,
    ),
    pane(
      'ruby',
      'M53 2C58 10 62 15 62 20C62 26 58 29 53 29C48 29 44 26 44 20C44 15 48 10 53 2Z',
      1.4,
    ),
  ),
  blinded: icon(
    84,
    pane('white', 'M0 34C14 10 50 10 64 34C50 58 14 58 0 34Z', 1.1),
    pane('cobalt', circle(32, 34, 12), 1.5),
    pane('flame', 'M8 52L52 2L62 11L18 61Z', 1.1),
  ),
  'hold-ground': icon(
    85,
    pane('pale', 'M16 1H42V24L60 33V48H14Z', 1.15),
    pane('gold', 'M2 48H63V62H2Z', 1.15),
  ),
  'owls-eyes': icon(
    86,
    pane('gold', circle(16, 28, 17), 1.25),
    pane('gold', circle(48, 28, 17), 1.25),
    pane('soot', circle(16, 28, 7), 0.7),
    pane('soot', circle(48, 28, 7), 0.7),
    pane('flame', 'M23 42H41L32 60Z', 1.1),
  ),
  poison: icon(
    87,
    pane('green', circle(23, 42, 20), 1.9),
    pane('moss', circle(48, 22, 13), 1.9),
    pane('green', circle(21, 9, 8.5), 2),
  ),
  scorched: icon(
    88,
    pane(
      'flame',
      'M34 0C36 14 56 24 56 42C56 55 46 63 32 63C18 63 8 55 8 42C8 32 14 26 17 16C22 20 24 22 25 26C31 20 34 12 34 0Z',
      1.15,
    ),
    pane(
      'gold',
      'M34 28C36 36 44 40 44 48C44 57 39 62 32 62C25 62 20 57 20 49C20 42 30 38 34 28Z',
      1.3,
    ),
  ),
  // An arrow with a flame at its head.
  'lit-arrow': icon(
    93,
    pane('straw', 'M1 56L8 63L44 28L37 21Z', 1.25),
    // Its two feathers, swept back from the shaft.
    pane(
      'steel',
      '<path d="M19 36L7 32L-1 40L4 52Z"/><path d="M28 45L32 57L24 65L12 60Z"/>',
      1.2,
    ),
    pane(
      'flame',
      'M47 -1C48 9 63 14 64 28C65 40 56 46 47 45C36 44 29 37 29 27C29 20 34 16 36 10C38 15 40 17 43 18C47 13 49 7 47 -1Z',
      1.2,
    ),
    pane(
      'gold',
      'M47 17C49 24 56 27 56 34C56 40 52 43 47 43C41 43 38 39 38 34C38 28 45 25 47 17Z',
      1.3,
    ),
  ),
  // Somebody in the flames, where the fire alone is what scorches.
  burning: icon(
    92,
    pane(
      'flame',
      'M31 -1C33 9 43 13 46 23C50 19 51 14 49 6C59 17 64 30 62 42C60 56 50 64 32 64C14 64 4 56 2 42C0 30 6 19 13 10C13 18 15 23 19 26C21 16 29 11 31 -1Z',
      1.2,
    ),
    pane('soot', 'M12 65C12 50 20 43 32 43C44 43 52 50 52 65Z', 0.7),
    pane('soot', circle(32, 31, 8.5), 0.7),
  ),
  stoneskin: icon(
    89,
    pane('slate', 'M3 2H38V25H4Z', 1.7),
    pane('steel', 'M38 2H61L60 25H38Z', 1.1),
    pane('steel', 'M4 25H26V60C13 53 5 42 4 25Z', 0.95),
    pane('slate', 'M26 25H60C59 42 50 56 32 63L26 60Z', 1.4),
  ),
  swiftness: icon(
    90,
    pane('white', ribbon('60 44 8, 48 26 15, 28 14 14, 2 6 2'), 1.2),
    pane('teal', ribbon('60 47 8, 46 36 14, 28 30 13, 6 27 2'), 2),
    pane('white', ribbon('60 52 8, 47 49 14, 33 47 13, 14 46 2'), 1.1),
  ),
  venom: icon(
    91,
    pane(
      'green',
      ribbon('22 14 13, 38 12 13, 50 22 13, 36 32 13, 20 40 13, 27 54 12, 44 57 10, 61 49 4'),
      1.9,
    ),
    pane('green', 'M26 1V26L12 28L1 19V9L12 0Z', 2.2),
    pane('gold', circle(14, 13, 4), 1.3),
  ),
};
