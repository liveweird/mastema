// The three windows of the title: a lancet each, with the figure of a class.
import { arc, at, circle, mirrored, pane, path, ring, shield, sword } from './shapes.mjs';

/** Both halves of a figure, the right one a little darker. */
const both = (...panes) => [
  ...panes,
  ...mirrored(200, panes).map((p) => ({ ...p, tone: (p.tone ?? 1) * 0.86 })),
];
const halo = (...of) => ring(40, 54, 14, of, 100, 92);

/** `paint`: eyes and folds, painted on the glass before it was fired. `holes`: a stone went through. */
const FIGURES = {
  warrior: {
    ground: ['cobalt', 'night', 'cobalt', 'slate'],
    paint:
      'M54 200L44 262M46 200L38 262M40 290L34 340M54 290L50 356M80 170L82 200M120 170L118 200M82 284V320M86 126L98 140M114 126L102 140',
    holes:
      'M146 60L160 66L172 84L166 96L152 92L148 78L140 72ZM170 128L186 142L188 166L176 170L166 152Z',
    panes: [
      pane('ruby', circle(100, 92, 42), 0.75),
      ...halo('gold', 'straw'),
      ...both(
        pane('ruby', 'M64 156L36 196L30 276L62 270L72 176Z', 1),
        pane('wine', 'M30 276L22 362L40 350L52 376L66 356L62 270Z', 1.25),
        pane('steel', 'M68 262L98 266V328H72Z', 0.95),
        pane('pale', 'M72 328H97L94 384H74Z', 0.9),
        pane('slate', 'M74 384H96V400H54Z', 1.3),
        pane('slate', 'M70 214L100 220V268L64 260Z', 1.25),
        pane('gold', 'M70 200L100 206V221L68 215Z', 0.95),
        pane('steel', 'M74 152L100 162V208L70 201L64 172Z', 1.1),
        pane('pale', 'M74 150C54 146 40 158 38 180L58 190L74 172Z', 1),
        pane('steel', 'M38 180L58 190L54 226L38 222Z', 0.9),
        pane('steel', 'M100 44C82 56 72 76 71 100L70 124L84 130L100 152Z', 1.22),
        pane('soot', 'M75 102L98 111V120L76 112Z', undefined, 1.6),
      ),
      ...at(3, 38, 236, 1.3, sword(116)),
      pane('pale', circle(39, 252, 10), 1),
      ...at(5, 138, 276, 2, shield()),
      ...at(5, 138, 276, 2, [
        pane('gold', 'M-2.6 -27H2.6V-8H12V-3H2.6V28H-2.6V-3H-12V-8H-2.6Z', 1.05),
      ]),
    ],
  },
  rogue: {
    ground: ['violet', 'night', 'night', 'wine'],
    paint:
      'M70 200L56 240M130 200L144 240M46 262L40 316M56 262L52 350M154 262L160 316M144 262L148 350M86 260L82 290M114 260L118 290',
    holes: 'M20 130L34 142L30 166L18 172L12 152ZM168 300L184 312L188 344L176 356L164 330Z',
    panes: [
      pane('night', circle(100, 92, 42), 0.8),
      ...halo('pale', 'steel'),
      ...both(
        pane('earth', 'M76 340H97L95 384H74Z', 1),
        pane('earth', 'M74 384H96V400H54Z', 0.75),
        pane('slate', 'M72 292H100V342H75Z', 1),
        pane('wine', 'M78 238H100V296H68Z', 1.05),
        pane('gold', 'M78 226H100V240H76Z', 0.9),
        pane('earth', 'M84 152H100V228H78L74 190Z', 1.1),
        pane('moss', 'M86 154C58 160 42 190 38 234L70 246L80 196Z', 1.05),
        pane('green', 'M38 234L26 330L44 322L56 372L70 330V246Z', 0.9),
        pane(
          'green',
          'M100 38C72 46 58 80 60 114C61 136 72 154 88 164L90 142C78 130 74 104 84 86C89 78 94 74 100 72Z',
          1.1,
        ),
      ),
      pane('soot', 'M100 72C112 74 124 88 124 106L100 112L76 106C76 88 88 74 100 72Z', 1.6),
      pane('flesh', 'M76 106L100 112L124 106L122 118L100 124L78 118Z', 0.8),
      pane('wine', 'M78 118L100 124L122 118C120 132 112 143 100 150C88 143 80 132 78 118Z', 1.1),
      pane('straw', 'M83 97L95 101L93 105L84 102Z', 1.4, 1.2),
      pane('straw', 'M117 97L105 101L107 105L116 102Z', 1.4, 1.2),
      ...at(-148, 62, 176, 1.25, sword(58)),
      ...at(148, 138, 176, 1.25, sword(58)),
      pane('flesh', circle(56, 170, 9)),
      pane('flesh', circle(144, 170, 9)),
    ],
  },
  hunter: {
    ground: ['teal', 'green', 'night', 'green'],
    paint:
      'M92 128L97 148M108 128L103 148M100 126V150M100 14V84M88 172L90 220M112 172L110 220M60 180L52 222M58 250L50 306M140 180L148 222M84 250L78 288M116 250L122 288',
    holes: 'M150 330L170 338L180 366L168 384L152 372L144 350ZM40 60L52 54L58 70L46 84L36 78Z',
    panes: [
      pane('green', circle(100, 92, 42), 0.7),
      ...halo('straw', 'white'),
      ...[
        [126, 7],
        [135, 15],
        [143, 24],
      ].flatMap(([x, a]) =>
        at(a, x, 160, 1, [
          pane('earth', 'M-2.5 0V-70H2.5V0Z', 1.6, 1.6),
          pane('white', 'M0 -56L8 -64V-86L0 -80L-8 -86V-64Z', 1),
        ]),
      ),
      ...both(
        pane('earth', 'M76 336H97L95 384H74Z', 1.05),
        pane('earth', 'M74 384H96V400H54Z', 0.7),
        pane('moss', 'M72 290H100V338H75Z', 0.85),
        pane('green', 'M78 236H100V294H66Z', 1.15),
        pane('earth', 'M78 224H100V238H76Z', 1.5),
        pane('green', 'M84 152H100V226H78L74 190Z', 1.35),
        pane('earth', 'M86 154C58 160 44 186 40 226L68 240L80 196Z', 1.25),
        pane('earth', 'M40 226L30 316L62 330L68 240Z', 0.9),
        pane(
          'flame',
          'M100 40C76 44 62 76 64 112C65 132 74 148 88 158L90 140C80 126 76 104 84 88H100Z',
          0.72,
        ),
      ),
      pane('flame', 'M84 86H116C121 92 123 98 122 106L100 114L78 106C77 98 79 92 84 86Z', 0.5),
      pane('flesh', 'M80 107L100 114L120 107L117 122H83Z', 0.85),
      pane(
        'earth',
        'M82 119L94 121L100 117L106 121L118 119C118 136 110 148 100 158C90 148 82 136 82 119Z',
        1.2,
      ),
      ...[0, 1, 2, 3, 4].map((i) =>
        pane(
          ['gold', 'straw'][i % 2],
          arc(136, 146, 124 + i * 22.4, 146.4 + i * 22.4, 156, 232),
          1,
        ),
      ),
      pane('white', 'M71 114H74.5L77 350H73.5Z', 1, 1.4),
      pane('flesh', circle(22, 226, 9.5)),
      ...at(62, 116, 262, 1, [
        pane('earth', 'M-6 -34H6V44L10 62H-6Z', 1.7),
        pane('steel', 'M-46 -14C-34 -40 34 -40 46 -14L36 -12C26 -28 -26 -28 -36 -12Z', 1.2),
        pane('white', 'M0 -56L7 -40H-7Z', 1.1),
      ]),
      pane('flesh', circle(140, 250, 9.5)),
    ],
  },
};

const lancet = (i) =>
  path(
    `M${3 + i} ${437 - i}V130C${3 + i} ${74 + i * 0.4} ${46 + i * 0.5} ${30 + i} 100 ${3 + i * 1.4}C${154 - i * 0.5} ${30 + i} ${197 - i} ${74 + i * 0.4} ${197 - i} 130V${437 - i}Z`,
  );
const BAND = pane('straw', 'M8 400H192V433H8Z', 0.95);

export const TITLE = Object.fromEntries(
  Object.entries(FIGURES).map(([name, { ground, paint, holes, panes }]) => [
    `title/${name}`,
    {
      w: 256,
      h: 563,
      box: '0 0 200 440',
      ground: { shapes: lancet(4), of: ground, size: [30, 47] },
      panes: [...panes, BAND],
      holes: path(holes),
      paint: `<g fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round">${path(paint)}</g>`,
      lead: 2.7,
      edge: { shapes: `${lancet(0)}<g fill="#000">${lancet(7)}</g>` },
      sun: [0.5, 0.3, 1.5],
      bright: 0.82,
      seed: name.length,
    },
  ]),
);
