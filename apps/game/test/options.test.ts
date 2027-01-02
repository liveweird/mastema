import { describe, expect, it } from 'vitest';
import type { Settings } from '@mastema/contracts';
import { CLASSES } from '../src/classes';
import { SWITCHES } from '../src/debug/picture';
import { type Shot, SHOTS } from '../src/debug/shots';
import { KEYS } from '../src/input/keys';
import { readOptions } from '../src/options';
import { QUALITY } from '../src/render/quality';
import { DEFAULT_SETTINGS } from '../src/store/settings';

describe('readOptions', () => {
  it('draws at 1440p and runs when the URL says nothing', () => {
    expect(readOptions('')).toEqual({
      width: 2560,
      height: 1440,
      paused: false,
      hud: true,
      seed: 1,
      room: 'duel',
      fight: null,
      calibration: false,
      off: [],
      atlas: null,
      figures: 'models',
      shot: null,
      bench: false,
      crowd: null,
      dungeon: null,
      playerClass: 'warrior',
      level: 'normal',
      loudness: 100,
      shake: 100,
      zoom: 100,
      fires: 0,
      spider: null,
      readout: false,
      resume: false,
      models: null,
      bindings: KEYS,
    });
  });

  it('takes the resolution, pause, seed and room from the URL', () => {
    expect(readOptions('?width=640&height=360&paused=1&seed=42&room=torch-room')).toEqual({
      width: 640,
      height: 360,
      paused: true,
      hud: false,
      seed: 42,
      room: 'torch-room',
      fight: null,
      calibration: false,
      off: [],
      atlas: null,
      figures: 'models',
      shot: null,
      bench: false,
      crowd: null,
      dungeon: null,
      playerClass: 'warrior',
      level: 'normal',
      loudness: 100,
      shake: 100,
      zoom: 100,
      fires: 0,
      spider: null,
      readout: false,
      resume: false,
      models: null,
      bindings: KEYS,
    });
  });

  it.each(['0', '4294967295'])('takes a seed of %s', (seed) => {
    expect(readOptions(`?seed=${seed}`).seed).toBe(Number(seed));
  });

  // Above 32 bits the generator would take it for another, smaller seed.
  it.each(['', '-1', '1.5', '1e3', '0x10', 'dark', '4294967296'])(
    'ignores a seed of "%s"',
    (seed) => {
      expect(readOptions(`?seed=${seed}`).seed).toBe(1);
    },
  );

  it.each(['0', '-640', '640.5', 'wide', ''])('ignores a width of "%s"', (width) => {
    expect(readOptions(`?width=${width}`).width).toBe(2560);
  });

  /** A second class, for the game has one so far. */
  const classes = { ...CLASSES, other: { character: 'other', personality: 'other' } };

  it('takes the class that the URL names', () => {
    expect(readOptions('?class=other', { shots, classes }).playerClass).toBe('other');
    expect(readOptions('?class=warrior').playerClass).toBe('warrior');
  });

  it.each(['', 'wizard', 'Warrior', 'constructor', '__proto__'])(
    'plays the Warrior for a class of "%s"',
    (name) => {
      expect(readOptions(`?class=${name}`).playerClass).toBe('warrior');
    },
  );

  it('takes the level that the URL names, and Normal for any other', () => {
    expect(readOptions('').level).toBe('normal');
    expect(readOptions('?level=easy').level).toBe('easy');
    expect(readOptions('?level=hard&paused=1').level).toBe('hard');
    expect(readOptions('?level=hard&bench=1').level).toBe('hard');
    expect(readOptions('?level=Hard').level).toBe('normal');
    expect(readOptions('?level=brutal').level).toBe('normal');
  });

  it('takes no level along with a shot, measured or not', () => {
    const [name] = Object.keys(SHOTS);
    expect(readOptions(`?shot=${String(name)}&level=hard`).level).toBe('normal');
    expect(readOptions(`?shot=${String(name)}&level=hard&bench=1`).level).toBe('normal');
  });

  it('takes no class along with a shot, measured or not', () => {
    expect(readOptions('?shot=still&class=other', { shots, classes }).playerClass).toBe('warrior');
    expect(readOptions('?bench=1&shot=still&class=other', { shots, classes }).playerClass).toBe(
      'warrior',
    );
  });

  it('draws the characters with shapes when the URL asks for them', () => {
    expect(readOptions('?figures=shapes').figures).toBe('shapes');
  });

  it.each(['', 'models', 'Shapes', 'constructor'])(
    'draws models for figures of "%s"',
    (figures) => {
      expect(readOptions(`?figures=${figures}`).figures).toBe('models');
    },
  );

  it.each(['duel', 'practice', 'torch-room'])('takes the room %s', (room) => {
    expect(readOptions(`?room=${room}`).room).toBe(room);
  });

  it.each(['', 'cellar', 'Duel', 'constructor', '__proto__'])('ignores a room of "%s"', (room) => {
    expect(readOptions(`?room=${room}`).room).toBe('duel');
  });

  it.each(['two-skirmishers', 'three-skirmishers'])('takes the fight %s, in its room', (fight) => {
    expect(readOptions(`?fight=${fight}&room=torch-room`)).toMatchObject({ fight, room: 'duel' });
  });

  it.each(['', 'brawl', 'constructor', '__proto__'])('ignores a fight of "%s"', (fight) => {
    expect(readOptions(`?fight=${fight}&room=practice`)).toMatchObject({
      fight: null,
      room: 'practice',
    });
  });

  // Reference pictures are taken paused, so the HUD stays out of them unless asked for.
  it('hides the HUD while paused, unless hud is 1', () => {
    expect(readOptions('?paused=1').hud).toBe(false);
    expect(readOptions('?paused=1&hud=1').hud).toBe(true);
    expect(readOptions('?paused=1&hud=0').hud).toBe(false);
    expect(readOptions('?hud=0').hud).toBe(true);
  });

  it('draws for measuring only when calibration is 1', () => {
    expect(readOptions('?calibration=1').calibration).toBe(true);
    expect(readOptions('?calibration=0').calibration).toBe(false);
  });

  it('turns off the effects of the picture that the URL names, and ignores other names', () => {
    expect(readOptions('?off=fog,bloom').off).toEqual(['fog', 'bloom']);
    expect(readOptions('?off=cone').off).toEqual(['cone']);
    expect(readOptions('?off=fade').off).toEqual(['fade']);
    expect(readOptions('?off=bloom,sky,constructor,,bloom').off).toEqual(['bloom']);
    expect(readOptions('?off=').off).toEqual([]);
  });

  it('takes the size of the shadow atlas from the URL, if it is one', () => {
    expect(readOptions('?atlas=1024').atlas).toBe(1024);
    for (const atlas of ['0', '-1', '20.5', 'large', '']) {
      expect(readOptions(`?atlas=${atlas}`).atlas, atlas).toBeNull();
    }
  });

  it('stays running unless paused is 1', () => {
    expect(readOptions('?paused=0').paused).toBe(false);
  });

  const shot: Shot = { room: 'practice', seed: 9, tick: 40, script: [], places: [] };
  const shots = { still: shot, shown: { ...shot, hud: true, off: ['fog'] as const } };

  it('takes the room and the seed of a named shot, which it holds with no HUD', () => {
    const options = readOptions('?shot=still&room=bay&seed=3&hud=1&width=1280&height=720', {
      shots,
    });

    expect(options).toMatchObject({
      shot,
      room: 'practice',
      seed: 9,
      paused: true,
      hud: false,
      width: 1280,
      height: 720,
    });
  });

  // A shot is a picture of its room with those who stand in it.
  it('takes no fight along with a shot', () => {
    expect(readOptions('?shot=still&fight=two-skirmishers', { shots })).toMatchObject({
      room: 'practice',
      fight: null,
    });
  });

  it('takes the fight that a shot names, and its room', () => {
    const fought: Shot = { fight: 'torch-one-goblin', seed: 1, tick: 40, script: [], places: [] };

    expect(
      readOptions('?shot=fought&fight=two-skirmishers&room=bay', { shots: { fought } }),
    ).toMatchObject({ fight: 'torch-one-goblin', room: 'duel', dungeon: null });
  });

  it('shows the HUD and leaves effects out where the shot asks', () => {
    expect(readOptions('?shot=shown&off=bloom', { shots })).toMatchObject({
      hud: true,
      off: ['fog', 'bloom'],
    });
  });

  it.each(['', 'nothing', 'Still', 'constructor', '__proto__'])(
    'ignores a shot of "%s"',
    (name) => {
      expect(readOptions(`?shot=${name}&seed=3`, { shots })).toMatchObject({
        shot: null,
        seed: 3,
        paused: false,
      });
    },
  );

  it('opens the dungeon of a seed, and the run has the same seed', () => {
    expect(readOptions('?dungeon=7')).toMatchObject({ dungeon: 7, seed: 7 });
    expect(readOptions('?dungeon=0')).toMatchObject({ dungeon: 0, seed: 0 });
    expect(readOptions('?dungeon=4294967295').dungeon).toBe(4_294_967_295);
  });

  // `R` and `N` keep the dungeon: the dungeon's seed is not the run's.
  it('gives the run the seed of seed= over that of the dungeon', () => {
    expect(readOptions('?dungeon=7&seed=3')).toMatchObject({ dungeon: 7, seed: 3 });
  });

  it.each(['', '-1', '1.5', '1e3', '0x10', 'deep', '4294967296'])(
    'ignores a dungeon of "%s"',
    (dungeon) => {
      expect(readOptions(`?dungeon=${dungeon}&room=practice`)).toMatchObject({
        dungeon: null,
        room: 'practice',
        seed: 1,
      });
    },
  );

  it('takes a fight over a dungeon, for a fight names its room', () => {
    expect(readOptions('?dungeon=7&fight=two-skirmishers')).toMatchObject({
      dungeon: null,
      fight: 'two-skirmishers',
      seed: 1,
    });
  });

  it('opens the dungeon that a shot names, whatever the URL says', () => {
    const deep: Record<string, Shot> = {
      deep: { dungeon: 5, seed: 2, script: [], tick: 1, places: [] },
    };

    expect(readOptions('?shot=deep&dungeon=9&seed=4', { shots: deep })).toMatchObject({
      dungeon: 5,
      seed: 2,
    });
    expect(readOptions('?shot=duel-start&dungeon=9')).toMatchObject({ dungeon: null });
  });

  it('knows the shots of the game when it is given none', () => {
    expect(readOptions('?shot=duel-start').shot).toBe(SHOTS['duel-start']);
  });

  it('measures when bench is 1, and then the game runs', () => {
    expect(readOptions('?bench=1&paused=1')).toMatchObject({ bench: true, paused: false });
    expect(readOptions('?bench=0')).toMatchObject({ bench: false });
  });

  // A shot holds still by itself. With the benchmark its way is walked while the game runs.
  it('runs the game in the place of a shot, with its seed, when the benchmark measures it', () => {
    expect(readOptions('?bench=1&shot=still&paused=1', { shots })).toMatchObject({
      shot,
      bench: true,
      paused: false,
      room: 'practice',
      seed: 9,
      hud: false,
    });
    expect(readOptions('?shot=dungeon-nave&bench=1&dungeon=9&seed=4')).toMatchObject({
      shot: SHOTS['dungeon-nave'],
      bench: true,
      paused: false,
      dungeon: 1,
      seed: 1,
    });
  });

  // A shot's way goes past those who stand in its room, and nobody else.
  it('fills no room of a shot', () => {
    expect(readOptions('?bench=1&shot=still&crowd=8', { shots })).toMatchObject({ crowd: null });
  });

  it('measures a fight, with figures put in to make so many', () => {
    expect(readOptions('?bench=1&fight=three-skirmishers&crowd=8')).toMatchObject({
      bench: true,
      fight: 'three-skirmishers',
      room: 'duel',
      crowd: 8,
    });
  });

  // Nobody but the benchmark fills a room.
  it.each(['?crowd=8', '?bench=1&crowd=0', '?bench=1&crowd=few', '?bench=1&crowd=2.5'])(
    'puts nobody in for %s',
    (query) => {
      expect(readOptions(query).crowd).toBeNull();
    },
  );
});

describe('readOptions with stored settings', () => {
  const stored = { ...DEFAULT_SETTINGS, resolution: { width: 1280, height: 720 } };
  /** Every setting other than what the game does with an empty store. */
  const other = {
    loudness: 40,
    resolution: { width: 640, height: 360 },
    quality: 'low' as const,
    shake: 0,
    zoom: 60,
    readout: true,
    keys: { dodge: 'KeyX' },
  };
  const small = { width: 1920, height: 1080 };
  const still: Shot = { room: 'practice', seed: 9, tick: 40, script: [], places: [] };
  const shots = { still };
  const read = (query: string, settings: Readonly<Settings> = stored) =>
    readOptions(query, { shots, settings, screen: small });
  /** What a picture or a measurement is taken of, whoever takes it. */
  const HELD = [
    '?paused=1',
    '?paused=1&hud=1',
    '?shot=still',
    '?bench=1',
    '?bench=1&shot=still',
    '?dungeon=1&bench=1',
  ];

  it('takes the stored resolution where the URL names no size', () => {
    expect(read('')).toMatchObject({ width: 1280, height: 720 });
    expect(read('?dungeon=1&class=warrior')).toMatchObject({ width: 1280, height: 720 });
  });

  it('takes the size of the screen where no resolution is stored', () => {
    expect(read('', DEFAULT_SETTINGS)).toMatchObject(small);
    expect(readOptions('', { screen: { width: 3840, height: 2160 } })).toMatchObject({
      width: 2560,
      height: 1440,
    });
    expect(readOptions('', { screen: { width: 800, height: 600 } })).toMatchObject({
      width: 1280,
      height: 720,
    });
  });

  it('lets the URL win over the stored resolution', () => {
    expect(read('?width=640&height=360')).toMatchObject({ width: 640, height: 360 });
  });

  // A side from the URL and one from the store would be a shape that nobody chose, and one from the
  // screen would make the same address another picture on another machine.
  it('takes nothing of the stored resolution or the screen where the URL names one side', () => {
    expect(read('?width=640')).toMatchObject({ width: 640, height: 1440 });
    expect(read('?height=360')).toMatchObject({ width: 2560, height: 360 });
  });

  it('keeps the stored resolution where the URL names no size that counts', () => {
    expect(read('?width=wide&height=0')).toMatchObject({ width: 1280, height: 720 });
  });

  // Pictures and measurements must be the same on every machine.
  it.each(HELD)('takes nothing from the settings or the screen for %s', (query) => {
    const taken = readOptions(query, { shots, settings: other, screen: small });

    expect(taken).toEqual(readOptions(query, { shots }));
    expect(taken).toMatchObject({ width: 2560, height: 1440, atlas: null, off: [] });
  });

  it('takes the stored loudness, shake and frame-time line', () => {
    expect(read('?dungeon=1', other)).toMatchObject({ loudness: 40, shake: 0, readout: true });
  });

  it('takes the stored zoom, unless the URL names one', () => {
    expect(read('?dungeon=1', other).zoom).toBe(60);
    expect(read('?dungeon=1&zoom=120', other).zoom).toBe(120);
    expect(read('?dungeon=1&zoom=near', other).zoom).toBe(60);
    // No picture hangs on what somebody has stored, but one may be asked for.
    expect(read('?dungeon=1&paused=1', other).zoom).toBe(100);
    expect(read('?dungeon=1&paused=1&zoom=40', other).zoom).toBe(40);
  });

  it('takes the stored keys in the place of the table’s', () => {
    const { bindings } = read('?dungeon=1', other);

    expect(bindings['KeyX']).toEqual({ act: 'dodge' });
    expect(bindings['Space']).toBeUndefined();
  });

  it('takes what the stored quality leaves out, and its shadow texture', () => {
    for (const quality of ['high', 'medium', 'low'] as const) {
      const options = read('?dungeon=1', { ...stored, quality });

      expect(options.off).toEqual(SWITCHES.filter((name) => QUALITY[quality].off.includes(name)));
      expect(options.atlas).toBe(QUALITY[quality].atlas);
    }
  });

  it('adds what off= names to what the quality leaves out, each once', () => {
    const { off } = read('?off=flames,soft', other);

    expect(off).toEqual(
      SWITCHES.filter((name) => ['flames', 'soft', ...QUALITY.low.off].includes(name)),
    );
  });

  it('lets atlas= win over the shadow texture of the quality', () => {
    expect(read('?atlas=4096', other).atlas).toBe(4096);
    expect(read('?atlas=large', other).atlas).toBe(QUALITY.low.atlas);
  });
});

describe('the frame-time line', () => {
  const on = { ...DEFAULT_SETTINGS, readout: true };

  it('does not show unless it is asked for', () => {
    expect(readOptions('?dungeon=1').readout).toBe(false);
    expect(readOptions('?dungeon=1&readout=yes').readout).toBe(false);
  });

  it('shows with readout=1, or with the setting', () => {
    expect(readOptions('?readout=1').readout).toBe(true);
    expect(readOptions('', { settings: on }).readout).toBe(true);
  });

  it('is left out with readout=0, whatever is stored', () => {
    expect(readOptions('?readout=0', { settings: on }).readout).toBe(false);
  });

  it('shows with the benchmark as ever', () => {
    expect(readOptions('?bench=1').readout).toBe(true);
    expect(readOptions('?bench=1&readout=0').readout).toBe(false);
  });

  it('is in no paused picture', () => {
    expect(readOptions('?paused=1&readout=1').readout).toBe(false);
    expect(readOptions('?shot=duel-start&readout=1').readout).toBe(false);
  });
});
