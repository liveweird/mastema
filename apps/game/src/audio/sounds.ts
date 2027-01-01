// The shape of every sound: layers of noise and tones, filtered and shaped. They are meant to be
// heavy, dry and close: steel, wood, leather, breath and stone. Loudness by distance and by side
// is not here. No Web Audio here either: audio/synth.ts builds these.

/** A frequency at the start of a layer and at its end, in hertz. It glides from one to the other. */
type Glide = readonly [number, number];

export interface Layer {
  /** `noise` is white noise. The others are tones, and have a pitch. */
  readonly wave: 'noise' | 'sine' | 'triangle' | 'sawtooth';
  /** When it starts, in seconds from the start of the sound. */
  readonly at: number;
  /** From its start to its loudest, in seconds. */
  readonly attack: number;
  /** From its start to silence, in seconds. */
  readonly length: number;
  /** Its loudest. A narrow filter takes much away, so a filtered layer may need far more than 1. */
  readonly gain: number;
  readonly pitch?: Glide;
  readonly filter?: {
    readonly type: 'lowpass' | 'highpass' | 'bandpass';
    readonly sweep: Glide;
    /** As the browser takes it: a width for a bandpass, a peak in decibels for the others. */
    readonly q: number;
  };
  /** Takes off the hiss above this frequency, in hertz. */
  readonly ceiling?: number;
  /** A flutter of the loudness, `rate` times a second, `depth` deep from 0 to 1. */
  readonly flutter?: { readonly rate: number; readonly depth: number };
}

export interface Shape {
  /** When too many sounds play, those with the least are dropped first. */
  readonly priority: 0 | 1 | 2;
  readonly layers: readonly Layer[];
}

type Filter = NonNullable<Layer['filter']>;
const band = (from: number, to: number, q: number): Filter => ({
  type: 'bandpass',
  sweep: [from, to],
  q,
});
const low = (from: number, to: number): Filter => ({ type: 'lowpass', sweep: [from, to], q: 0 });
const high = (from: number): Filter => ({ type: 'highpass', sweep: [from, from], q: 0 });

const noise = (
  at: number,
  attack: number,
  length: number,
  gain: number,
  filter: Filter,
): Layer => ({ wave: 'noise', at, attack, length, gain, filter });

const tone = (
  wave: Exclude<Layer['wave'], 'noise'>,
  pitch: Glide,
  at: number,
  attack: number,
  length: number,
  gain: number,
  filter?: Filter,
): Layer => ({ wave, pitch, at, attack, length, gain, ...(filter && { filter }) });

/** The layer without the hiss above `ceiling` hertz. */
const dull = (ceiling: number, layer: Layer): Layer => ({ ...layer, ceiling });

const flutter = (layer: Layer, rate: number, depth: number): Layer => ({
  ...layer,
  flutter: { rate, depth },
});

/** The spits of wood or wax that has taken, the last `at` this many seconds. */
const spits = (at: number): Layer[] => [
  dull(3200, noise(at, 0.002, 0.08, 1, band(1500, 1400, 2))),
  dull(3600, noise(at + 0.23, 0.002, 0.08, 1.1, band(1700, 1500, 2))),
  dull(3000, noise(at + 0.47, 0.002, 0.1, 0.9, band(1350, 1250, 2))),
];

/** One tooth of a ratchet or one latch of iron, `at` this many seconds. */
const click = (at: number, gain: number, pitch: number): Layer[] => [
  dull(6000, noise(at, 0.001, 0.035, gain, band(pitch, pitch * 0.9, 4))),
  tone('triangle', [pitch * 0.24, pitch * 0.2], at, 0.001, 0.045, gain * 0.07),
];

export const SOUNDS = {
  // Leather creaks and a breath is drawn.
  windup: {
    priority: 1,
    layers: [
      dull(900, flutter(noise(0, 0.05, 0.22, 3.2, band(260, 420, 9)), 38, 0.9)),
      dull(1400, noise(0.04, 0.1, 0.24, 0.3, low(900, 500))),
    ],
  },
  // Two short, sharp yaps.
  callStab: {
    priority: 2,
    layers: [
      tone('sawtooth', [470, 310], 0, 0.008, 0.08, 1, band(1350, 1150, 4)),
      dull(5000, noise(0, 0.004, 0.05, 0.6, band(3100, 2300, 1.5))),
      tone('sawtooth', [540, 330], 0.11, 0.008, 0.1, 1, band(1500, 1250, 4)),
      tone('sawtooth', [540, 330], 0.11, 0.008, 0.1, 0.7, band(2700, 2400, 6)),
    ],
  },
  // A long growl that rises into a snarl.
  callLunge: {
    priority: 2,
    layers: [
      flutter(tone('sawtooth', [85, 225], 0, 0.28, 0.66, 1, band(380, 950, 2.5)), 27, 0.7),
      dull(1600, flutter(noise(0, 0.34, 0.64, 0.6, band(450, 1200, 2)), 31, 0.5)),
      tone('sawtooth', [82, 218], 0, 0.3, 0.62, 0.22, low(600, 900)),
    ],
  },
  // Air parted by a blade.
  swing: {
    priority: 1,
    layers: [dull(2600, noise(0, 0.08, 0.2, 0.9, band(380, 1700, 1.6)))],
  },
  // A dry, heavy thud.
  hit: {
    priority: 2,
    layers: [
      tone('sine', [165, 45], 0, 0.002, 0.2, 0.75),
      dull(900, noise(0, 0.002, 0.13, 0.75, low(800, 150))),
      dull(3000, noise(0, 0.001, 0.02, 0.35, band(1900, 1400, 1))),
    ],
  },
  // A shield takes it: wood, and a knock on the iron boss that rings on.
  block: {
    priority: 2,
    layers: [
      dull(1800, noise(0, 0.001, 0.2, 3, band(440, 400, 7))),
      tone('sine', [235, 175], 0, 0.002, 0.12, 0.25),
      dull(3500, noise(0, 0.001, 0.07, 1.1, band(1500, 1400, 3))),
      tone('triangle', [645, 625], 0, 0.002, 0.36, 0.26),
      tone('sine', [1710, 1690], 0, 0.002, 0.3, 0.1),
    ],
  },
  // Blade on blade: a clash, a scrape and a ring.
  parry: {
    priority: 2,
    layers: [
      dull(9000, noise(0, 0.001, 0.035, 0.45, high(3500))),
      dull(8000, noise(0, 0.01, 0.17, 0.45, band(4200, 6000, 5))),
      tone('sine', [1870, 1860], 0, 0.001, 1.1, 0.22),
      tone('sine', [2795, 2780], 0, 0.001, 0.9, 0.17),
      tone('sine', [4120, 4095], 0, 0.001, 0.6, 0.12),
      tone('sine', [5430, 5400], 0, 0.001, 0.35, 0.08),
    ],
  },
  // Splintering, a low blow and the long rattle of what is left.
  guardBreak: {
    priority: 2,
    layers: [
      dull(4500, noise(0, 0.001, 0.1, 1, band(1800, 1200, 0.8))),
      dull(3500, noise(0.1, 0.001, 0.12, 0.85, band(1500, 900, 0.8))),
      tone('sine', [115, 34], 0.02, 0.005, 0.85, 0.5),
      dull(2200, flutter(noise(0.06, 0.25, 1.04, 2.2, band(850, 350, 3)), 19, 1)),
      tone('triangle', [430, 250], 0.22, 0.002, 0.3, 0.16),
    ],
  },
  // Cloth and leather rushing past.
  dodge: {
    priority: 1,
    layers: [
      dull(2000, noise(0, 0.06, 0.28, 0.45, low(1800, 400))),
      dull(2200, noise(0.17, 0.005, 0.08, 0.5, band(900, 700, 1.2))),
    ],
  },
  // A blow caught short.
  feint: {
    priority: 1,
    layers: [dull(2500, noise(0, 0.01, 0.13, 1.1, band(1500, 600, 3)))],
  },
  // A blow that leaves a wound: a wet crack, and a grunt behind it. It comes with the thud of the
  // hit, a little after it.
  wound: {
    priority: 2,
    layers: [
      dull(3200, noise(0, 0.002, 0.14, 1.4, band(1700, 900, 2.5))),
      dull(2200, flutter(noise(0.1, 0.02, 0.36, 2.6, band(1100, 420, 4)), 41, 1)),
      tone('sawtooth', [190, 92], 0.14, 0.03, 0.46, 0.55, band(520, 320, 3)),
    ],
  },
  // Cloth torn, then wound round and pulled tight twice.
  bandage: {
    priority: 1,
    layers: [
      dull(7000, flutter(noise(0, 0.03, 0.3, 1.5, band(2300, 4200, 2)), 57, 1)),
      dull(2600, noise(0.42, 0.06, 0.2, 1.3, band(800, 1500, 3))),
      dull(2600, noise(0.72, 0.05, 0.24, 1.6, band(900, 1700, 3))),
      tone('sine', [130, 100], 0.9, 0.01, 0.1, 0.12),
    ],
  },
  // Two swallows from a flask, and a breath let out.
  drink: {
    priority: 1,
    layers: [
      tone('sine', [135, 322], 0, 0.02, 0.121, 0.4),
      dull(1350, noise(0, 0.01, 0.132, 0.8, band(390, 675, 5))),
      tone('sine', [124, 292], 0.192, 0.02, 0.121, 0.35),
      dull(1350, noise(0.192, 0.01, 0.132, 0.7, band(352, 630, 5))),
      dull(1650, noise(0.4, 0.12, 0.462, 1.1, band(712, 375, 1.4))),
    ],
  },
  // The air torn round and round: a long rush that swells and falls.
  whirlwind: {
    priority: 2,
    layers: [
      dull(2400, flutter(noise(0, 0.45, 1.15, 2, band(320, 1000, 1.4)), 4.5, 0.85)),
      dull(900, flutter(noise(0.05, 0.3, 1.1, 0.6, low(500, 700)), 4.5, 0.7)),
      tone('triangle', [105, 165], 0.1, 0.4, 1, 0.14, low(500, 700)),
    ],
  },
  // A heel driven down, mail settling, and a low note that holds.
  holdGround: {
    priority: 1,
    layers: [
      tone('sine', [105, 38], 0, 0.004, 0.3, 0.6),
      dull(700, noise(0, 0.003, 0.14, 0.7, low(500, 130))),
      dull(4200, flutter(noise(0.08, 0.02, 0.26, 0.6, band(2200, 1800, 2)), 23, 1)),
      tone('triangle', [146, 144], 0.12, 0.18, 0.72, 0.22),
      tone('sine', [219, 217], 0.12, 0.2, 0.68, 0.12),
    ],
  },
  // A bow drawn: wood creaks and the string is wound tighter, low and slow, and holds.
  bowDraw: {
    priority: 2,
    layers: [
      flutter(tone('sawtooth', [58, 104], 0, 0.5, 0.82, 0.55, band(330, 560, 5)), 17, 0.9),
      dull(1000, flutter(noise(0.1, 0.46, 0.72, 1.4, band(380, 640, 8)), 23, 1)),
    ],
  },
  // The string let go: a dry slap and the hiss of the shaft leaving.
  bowLoose: {
    priority: 2,
    layers: [
      tone('triangle', [240, 150], 0, 0.002, 0.2, 0.5),
      tone('sawtooth', [330, 300], 0, 0.002, 0.07, 0.18, low(1800, 700)),
      dull(7000, noise(0, 0.001, 0.025, 0.7, band(2600, 2200, 1.2))),
      dull(5000, noise(0.03, 0.08, 0.4, 0.8, band(3600, 1500, 3))),
    ],
  },
  // Iron on stone: a hard tick, and the shaft rattles against it twice.
  arrowStone: {
    priority: 1,
    layers: [
      dull(11000, noise(0, 0.001, 0.05, 1, high(3800))),
      tone('sine', [3300, 3250], 0, 0.001, 0.09, 0.22),
      dull(8000, noise(0.1, 0.001, 0.045, 0.9, band(3000, 2800, 2))),
      dull(7000, noise(0.19, 0.001, 0.05, 0.6, band(2600, 2400, 2))),
    ],
  },
  // An arrow goes in: short, wet and low.
  arrowBody: {
    priority: 2,
    layers: [
      tone('sine', [210, 80], 0, 0.002, 0.11, 0.6),
      dull(1500, noise(0, 0.003, 0.07, 1.2, band(620, 300, 1.8))),
      dull(3000, noise(0, 0.001, 0.018, 0.4, band(1800, 1500, 1.5))),
    ],
  },
  // It stops in the wood of a shield, and the shaft quivers on.
  arrowShield: {
    priority: 2,
    layers: [
      dull(2600, noise(0, 0.001, 0.09, 2.6, band(720, 640, 6))),
      flutter(tone('triangle', [172, 160], 0, 0.02, 0.48, 0.34), 29, 1),
      flutter(tone('sawtooth', [344, 322], 0.02, 0.03, 0.4, 0.12, low(1100, 500)), 29, 1),
    ],
  },
  // A stick of wood strikes stone, hops and lies, and its flame flutters.
  torchFall: {
    priority: 2,
    layers: [
      dull(3200, noise(0, 0.001, 0.08, 3, band(860, 720, 5))),
      tone('sine', [190, 120], 0, 0.002, 0.1, 0.3),
      dull(2800, noise(0.17, 0.001, 0.07, 2.4, band(1040, 960, 5))),
      dull(2600, noise(0.3, 0.001, 0.06, 1.9, band(980, 920, 5))),
      dull(2400, noise(0.41, 0.001, 0.06, 1.4, band(940, 900, 5))),
      dull(1300, flutter(noise(0.04, 0.05, 0.6, 0.5, low(900, 350)), 21, 0.9)),
    ],
  },
  // A flame trodden out: a scrape, and a long hiss that dies.
  quench: {
    priority: 2,
    layers: [
      dull(3000, noise(0, 0.004, 0.09, 0.8, band(900, 600, 1.5))),
      dull(9000, noise(0.03, 0.02, 0.62, 0.7, high(4200))),
      dull(7000, flutter(noise(0.05, 0.03, 0.7, 0.9, band(3800, 2400, 2)), 33, 0.8)),
    ],
  },
  // A flame takes: a soft rush that swells, and it crackles.
  kindle: {
    priority: 1,
    layers: [
      dull(1500, noise(0, 0.22, 0.75, 1.1, band(240, 720, 1.2))),
      dull(1000, flutter(noise(0.1, 0.22, 0.7, 0.5, low(300, 800)), 9, 0.7)),
      ...spits(0.55),
    ],
  },
  // A cask of pitch takes all at once: a deep thump of air that roars up low, and spits after it.
  catchFire: {
    priority: 2,
    layers: [
      tone('sine', [92, 46], 0, 0.02, 0.45, 0.8),
      dull(500, noise(0, 0.07, 0.8, 1.5, low(500, 200))),
      dull(900, noise(0, 0.05, 0.42, 0.8, band(200, 600, 1.2))),
      dull(1800, noise(0.22, 0.002, 0.07, 0.7, band(900, 800, 2))),
      dull(1600, noise(0.45, 0.002, 0.09, 0.6, band(750, 700, 2))),
    ],
  },
  // What burns, while one looks at it: a short low flutter and two spits.
  crackle: {
    priority: 0,
    layers: [
      dull(900, flutter(noise(0, 0.03, 0.14, 0.35, low(400, 300)), 9, 0.7)),
      dull(3200, noise(0.01, 0.002, 0.04, 0.7, band(1500, 1400, 2))),
      dull(3600, noise(0.09, 0.001, 0.03, 0.45, band(1900, 1700, 2))),
    ],
  },
  // The fire takes hold of somebody: a short gust, and cloth and leather that flap and spit in it.
  alight: {
    priority: 2,
    layers: [
      dull(500, noise(0, 0.05, 0.76, 2.8, band(130, 270, 1.1))),
      dull(560, flutter(noise(0.1, 0.12, 0.86, 2.3, band(240, 195, 1.2)), 11, 0.8)),
      dull(2400, noise(0.12, 0.002, 0.05, 0.4, band(1300, 1100, 2))),
      dull(2200, noise(0.45, 0.002, 0.06, 0.32, band(1100, 900, 2))),
    ],
  },
  // He rolls it out: cloth on stone, and the breath of a flame that is smothered.
  smother: {
    priority: 2,
    layers: [
      dull(700, noise(0, 0.03, 0.2, 0.9, low(420, 180))),
      dull(5200, noise(0.08, 0.02, 0.5, 0.8, band(2600, 1500, 1.1))),
      dull(8000, flutter(noise(0.1, 0.03, 0.55, 0.5, band(4600, 3200, 1.6)), 27, 0.8)),
    ],
  },
  // Flesh in the fire: a sharp sizzle that spits.
  scorch: {
    priority: 2,
    layers: [
      dull(9000, flutter(noise(0, 0.004, 0.1, 1.1, band(3900, 3200, 1.5)), 71, 1)),
      dull(9000, flutter(noise(0.14, 0.004, 0.1, 1.1, band(4200, 3400, 1.5)), 67, 1)),
      dull(9000, flutter(noise(0.28, 0.004, 0.18, 1, band(3700, 2700, 1.5)), 59, 1)),
      tone('sawtooth', [170, 120], 0.02, 0.02, 0.3, 0.2, band(560, 420, 3)),
    ],
  },
  // A goblin's shout: high and drawn out, up and then breaking.
  shout: {
    priority: 2,
    layers: [
      tone('sawtooth', [430, 720], 0, 0.04, 0.24, 0.9, band(1500, 2100, 3)),
      tone('sawtooth', [720, 380], 0.22, 0.02, 0.36, 0.9, band(2100, 1300, 3)),
      flutter(tone('sawtooth', [640, 360], 0.24, 0.03, 0.34, 0.5, band(3000, 2400, 5)), 37, 0.8),
      dull(5000, noise(0, 0.03, 0.5, 0.35, band(2600, 1800, 1.5))),
    ],
  },
  // One that takes flight: a thin cry that jumps up, breaks and trails off in a second, lower one.
  shriek: {
    priority: 2,
    layers: [
      dull(6000, tone('sawtooth', [880, 1480], 0, 0.02, 0.12, 0.7, band(2200, 2800, 2))),
      dull(6000, tone('sawtooth', [1480, 1100], 0.1, 0.02, 0.3, 0.8, band(2800, 2200, 2))),
      flutter(tone('sawtooth', [1250, 620], 0.34, 0.04, 0.5, 0.85, band(2300, 1400, 2)), 11, 0.7),
      dull(4500, noise(0, 0.03, 0.6, 0.1, band(3000, 2000, 1.5))),
    ],
  },
  // An orc's roar: deep, rough and long.
  roar: {
    priority: 2,
    layers: [
      flutter(tone('sawtooth', [66, 104], 0, 0.36, 1.2, 0.7, band(280, 470, 2)), 24, 0.6),
      tone('sawtooth', [100, 74], 0.1, 0.3, 1.08, 0.35, low(600, 350)),
      dull(900, flutter(noise(0, 0.4, 1.18, 0.9, band(380, 540, 2)), 29, 0.8)),
      tone('sine', [58, 52], 0.05, 0.2, 1.13, 0.25),
    ],
  },
  // Steel struck along a flint: two clipped bright scrapes, and a short spit after the second.
  flint: {
    priority: 1,
    layers: [
      dull(11000, noise(0, 0.001, 0.025, 1.3, band(6000, 4200, 3))),
      tone('triangle', [3100, 3050], 0, 0.001, 0.03, 0.05),
      dull(11000, noise(0.065, 0.001, 0.03, 1.5, band(6800, 4700, 3))),
      tone('triangle', [3400, 3340], 0.065, 0.001, 0.035, 0.06),
      dull(11000, flutter(noise(0.075, 0.003, 0.05, 0.5, high(6500)), 67, 1)),
    ],
  },
  // A dull knock: not now.
  refused: {
    priority: 1,
    layers: [
      tone('sine', [145, 90], 0, 0.004, 0.09, 0.25),
      dull(700, noise(0, 0.004, 0.05, 0.25, low(500, 300))),
    ],
  },
  stepSneak: {
    priority: 0,
    layers: [dull(900, noise(0, 0.006, 0.06, 0.22, low(600, 300)))],
  },
  stepWalk: {
    priority: 0,
    layers: [
      tone('sine', [95, 55], 0, 0.004, 0.08, 0.18),
      dull(1400, noise(0, 0.004, 0.07, 0.28, low(900, 350))),
    ],
  },
  stepRun: {
    priority: 0,
    layers: [
      tone('sine', [115, 50], 0, 0.003, 0.1, 0.3),
      dull(2000, noise(0, 0.003, 0.09, 0.45, low(1400, 400))),
      dull(4000, noise(0, 0.002, 0.03, 0.12, band(2800, 2800, 1))),
    ],
  },
  // Boots and weight meet the stone with a deep thud and a grunt of breath, and the armour settles.
  landing: {
    priority: 2,
    layers: [
      tone('sine', [88, 34], 0, 0.003, 0.26, 0.7),
      dull(600, noise(0, 0.002, 0.14, 1.3, low(520, 140))),
      dull(1100, noise(0.05, 0.03, 0.18, 0.5, band(640, 380, 3))),
      dull(1000, flutter(noise(0.14, 0.004, 0.3, 1.1, band(620, 420, 1.2)), 23, 1)),
    ],
  },
  // His own door opens: the iron latch clacks, and stone grinds as the leaves of old wood slide
  // into the walls, where they stop with a knock.
  doorOpen: {
    priority: 1,
    layers: [
      dull(1500, noise(0, 0.001, 0.05, 1, band(950, 880, 3))),
      tone('triangle', [330, 316], 0, 0.002, 0.18, 0.09),
      flutter(tone('sawtooth', [62, 45], 0.02, 0.1, 0.34, 0.7, band(220, 170, 4)), 23, 0.9),
      dull(800, flutter(noise(0.02, 0.15, 0.34, 1.9, band(420, 300, 1.6)), 34, 0.9)),
      dull(450, noise(0.03, 0.12, 0.36, 1.3, low(300, 160))),
      dull(700, noise(0.27, 0.002, 0.16, 2.1, band(260, 230, 5))),
    ],
  },
  // A door shuts: the same grinding, and as the leaves meet, a deep thud of wood and a clank of
  // iron, and one settles against the other.
  doorShut: {
    priority: 1,
    layers: [
      dull(1200, flutter(noise(0, 0.1, 0.23, 2.4, band(440, 620, 1.4)), 34, 0.9)),
      dull(600, noise(0, 0.1, 0.23, 1.4, low(240, 340))),
      tone('sine', [105, 40], 0.25, 0.003, 0.42, 0.6),
      dull(600, noise(0.25, 0.002, 0.22, 1.1, low(450, 110))),
      dull(1100, noise(0.25, 0.001, 0.16, 1.4, band(300, 260, 6))),
      tone('triangle', [415, 404], 0.25, 0.002, 0.36, 0.08),
      tone('sine', [1130, 1118], 0.25, 0.002, 0.26, 0.02),
      // One leaf settles against the other.
      tone('sine', [180, 140], 0.41, 0.002, 0.1, 0.3),
      dull(1100, noise(0.41, 0.001, 0.1, 1.5, band(340, 320, 5))),
    ],
  },
  // Another heaves a door open: a blow on its iron that rings, then the leaves dragged in two rough
  // jerks, and the fittings rattle.
  doorForced: {
    priority: 2,
    layers: [
      dull(4000, noise(0, 0.001, 0.07, 1.4, band(1900, 1300, 2))),
      tone('triangle', [292, 276], 0, 0.002, 0.34, 0.26),
      tone('sine', [786, 772], 0, 0.002, 0.3, 0.13),
      tone('sine', [2210, 2180], 0, 0.002, 0.22, 0.05),
      dull(2600, flutter(noise(0.13, 0.03, 0.14, 2.1, band(1100, 800, 1.6)), 47, 1)),
      dull(2600, flutter(noise(0.3, 0.03, 0.16, 2.1, band(950, 620, 1.6)), 43, 1)),
      dull(700, noise(0.13, 0.08, 0.4, 0.9, low(320, 150))),
      dull(3600, flutter(noise(0.47, 0.004, 0.15, 1, band(2300, 2100, 4)), 29, 1)),
    ],
  },
  // A web gives way to a blade: a dry tear that falls in pitch, over a soft puff as the silk drops.
  webCut: {
    priority: 1,
    layers: [
      dull(7000, flutter(noise(0, 0.02, 0.35, 0.75, band(5000, 2000, 1.4)), 57, 0.9)),
      tone('sine', [125, 110], 0, 0.02, 0.2, 0.2),
      dull(400, noise(0, 0.025, 0.24, 2.4, band(120, 120, 1.2))),
    ],
  },
  // A web takes fire: a short soft rush that flares and is gone, and a fine crackle as the silk
  // shrivels.
  webBurn: {
    priority: 1,
    layers: [
      dull(2200, noise(0, 0.09, 1, 1, band(320, 900, 1.2))),
      dull(1000, flutter(noise(0.02, 0.12, 1, 0.6, low(600, 250)), 13, 0.7)),
      dull(4900, flutter(noise(0.08, 0.05, 1, 0.4, band(3100, 1900, 1.5)), 43, 1)),
    ],
  },
  // A small old thing lifted from stone: it drags a little, comes free with a dull click of
  // tarnished metal and is gone. No chime: nothing here is a prize to be glad of.
  treasure: {
    priority: 1,
    layers: [
      dull(2400, flutter(noise(0, 0.05, 0.15, 1.1, band(1150, 850, 3)), 53, 0.9)),
      tone('triangle', [545, 532], 0.14, 0.002, 0.2, 0.11),
      tone('sine', [1290, 1275], 0.14, 0.002, 0.12, 0.035),
      dull(1600, noise(0.14, 0.001, 0.05, 0.9, band(620, 560, 3))),
      tone('sine', [150, 115], 0.14, 0.002, 0.08, 0.1),
    ],
  },
  // A flask lifted from stone: thick glass that grates and comes free with a small clink, and what
  // is in it slops once.
  find: {
    priority: 1,
    layers: [
      dull(3040, noise(0, 0.004, 0.05, 0.7, band(2280, 1805, 3))),
      tone('sine', [1672, 1658], 0.055, 0.001, 0.14, 0.16),
      tone('sine', [2650, 2632], 0.055, 0.001, 0.08, 0.06),
      tone('sine', [228, 370], 0.22, 0.015, 0.11, 0.2),
      dull(1615, noise(0.22, 0.015, 0.14, 0.6, band(590, 950, 5))),
    ],
  },
  // The way out: the old iron of the grate groans as it is forced, clanks against the stone, and
  // falls back with a second, heavier clank that rings low.
  grate: {
    priority: 2,
    layers: [
      flutter(tone('sawtooth', [74, 112], 0, 0.16, 0.3, 0.55, band(420, 620, 5)), 31, 0.9),
      dull(1200, flutter(noise(0, 0.14, 0.3, 1.1, band(560, 760, 6)), 43, 1)),
      dull(2000, noise(0.32, 0.001, 0.07, 1.6, band(950, 780, 2))),
      tone('triangle', [392, 384], 0.32, 0.002, 0.16, 0.24),
      tone('sine', [1012, 1003], 0.32, 0.002, 0.12, 0.05),
      dull(1800, noise(0.66, 0.001, 0.08, 1.4, band(820, 640, 2))),
      tone('sine', [92, 48], 0.66, 0.003, 0.38, 0.45),
      tone('triangle', [233, 228], 0.66, 0.002, 0.5, 0.22),
      tone('sine', [611, 604], 0.66, 0.002, 0.42, 0.09),
      dull(700, flutter(noise(0.72, 0.02, 0.3, 0.8, band(420, 300, 2)), 19, 1)),
    ],
  },
  // The same, held in: a glove that tightens on a grip.
  hushedReady: {
    priority: 1,
    layers: [dull(700, flutter(noise(0, 0.05, 0.15, 0.9, band(280, 400, 9)), 38, 0.9))],
  },
  // A short, low stroke of air: a blade that goes in close.
  hushedSwing: {
    priority: 1,
    layers: [dull(1100, noise(0, 0.05, 0.12, 0.3, band(300, 800, 1.6)))],
  },
  // Steel between the plates: a soft, muffled punch, and no more.
  hushedHit: {
    priority: 2,
    layers: [
      tone('sine', [120, 50], 0, 0.003, 0.13, 0.26),
      dull(500, noise(0, 0.003, 0.09, 0.3, low(440, 130))),
      dull(1200, noise(0.02, 0.006, 0.07, 0.35, band(800, 500, 2))),
    ],
  },
  // One who is eased down: cloth slides, and the weight meets the stone softly.
  hushedDeath: {
    priority: 2,
    layers: [
      dull(1100, flutter(noise(0, 0.08, 0.34, 0.6, band(700, 340, 1.4)), 13, 0.8)),
      tone('sine', [78, 36], 0.28, 0.012, 0.24, 0.2),
      dull(450, noise(0.28, 0.012, 0.18, 0.35, low(380, 150))),
    ],
  },
  // A handful of sand flung: a dry, grainy hiss.
  sand: {
    priority: 2,
    layers: [
      dull(9000, flutter(noise(0, 0.13, 0.46, 0.8, band(5600, 3800, 1.1)), 83, 0.85)),
      dull(9000, noise(0.05, 0.13, 0.36, 0.28, high(5800))),
    ],
  },
  // It finds the face: grit patters on skin and iron.
  grit: {
    priority: 2,
    layers: [
      dull(5000, flutter(noise(0, 0.004, 0.09, 1.3, band(1200, 950, 2)), 61, 1)),
      dull(4500, flutter(noise(0.17, 0.004, 0.18, 0.9, band(950, 750, 2)), 47, 1)),
    ],
  },
  // Venom takes hold: a thin, wet seething that dies away.
  venom: {
    priority: 2,
    layers: [
      dull(5000, flutter(noise(0, 0.14, 0.86, 1.7, band(4500, 2600, 6)), 23, 1)),
      tone('sine', [330, 150], 0, 0.05, 0.3, 0.07),
    ],
  },
  // A crossbow's catch lets go: a short, hard clack of horn and iron and a thump through the
  // stock.
  crossbowLoose: {
    priority: 2,
    layers: [
      dull(4000, noise(0, 0.001, 0.05, 1.1, band(1100, 850, 2.5))),
      tone('triangle', [190, 105], 0, 0.002, 0.09, 0.28),
      tone('sine', [95, 60], 0.01, 0.002, 0.1, 0.2),
      dull(3000, noise(0.015, 0.02, 0.08, 0.45, band(2000, 1300, 3))),
    ],
  },
  // It is spanned again: the string is hauled back tooth by tooth, and the catch takes it with a
  // clack.
  crossbowReload: {
    priority: 1,
    layers: [
      dull(900, flutter(noise(0, 0.2, 0.9, 1.6, band(300, 460, 7)), 29, 0.9)),
      ...click(0.05, 0.8, 1550),
      ...click(0.23, 0.85, 1600),
      ...click(0.4, 0.9, 1650),
      ...click(0.56, 0.95, 1700),
      ...click(0.71, 1, 1750),
      ...click(0.85, 1.05, 1800),
      ...click(1.03, 1.5, 1000),
    ],
  },
  // A bolt is laid in the groove: a rub of wood and the small click as it sits.
  crossbowNock: {
    priority: 1,
    layers: [dull(1800, noise(0, 0.02, 0.1, 0.7, band(900, 700, 3))), ...click(0.17, 0.9, 1700)],
  },
  // A heel driven out: cloth and air thrown hard, and leather that snaps taut.
  kick: {
    priority: 2,
    layers: [
      dull(1500, noise(0, 0.05, 0.28, 2.7, band(180, 560, 1.2))),
      tone('sine', [105, 62], 0, 0.02, 0.22, 0.34),
      dull(1200, noise(0.09, 0.002, 0.09, 1.9, band(550, 420, 2))),
    ],
  },
  // A short blade cuts the air: quick and close, with the grip's creak before it.
  knifeStroke: {
    priority: 1,
    layers: [
      dull(700, flutter(noise(0, 0.01, 0.07, 1.8, band(320, 420, 8)), 44, 0.9)),
      dull(5200, noise(0.02, 0.05, 0.14, 2, band(1100, 3200, 1.8))),
    ],
  },
  // Armour rattles, a body meets the stone and the last breath goes out.
  death: {
    priority: 2,
    layers: [
      dull(2600, flutter(noise(0, 0.004, 0.45, 0.8, band(1600, 900, 1.2)), 17, 1)),
      tone('sine', [95, 30], 0.26, 0.004, 0.42, 0.65),
      dull(700, noise(0.26, 0.004, 0.35, 0.6, low(600, 150))),
      dull(900, noise(0.3, 0.15, 0.8, 0.8, band(520, 230, 2))),
    ],
  },
} as const satisfies Record<string, Shape>;

export type SoundName = keyof typeof SOUNDS;

export const SOUND_NAMES = Object.keys(SOUNDS) as readonly SoundName[];

/** How long a sound lasts, in seconds. */
export function lengthOf({ layers }: Shape): number {
  return Math.max(...layers.map(({ at, length }) => at + length));
}
