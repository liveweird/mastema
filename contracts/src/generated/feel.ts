// Generated from schemas/feel.schema.json by `make contracts`. Do not edit.

/**
 * How the game answers each thing that happens, for the player to feel it. The simulation knows none of this.
 */
export interface Feel {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The camera shake.
   */
  shake: {
    /**
     * The farthest the camera moves, at full trauma, in metres.
     */
    maxOffset: number;
    /**
     * How long full trauma takes to fade away, in seconds.
     */
    fade: number;
    /**
     * How many times a second the shake changes its direction.
     */
    perSecond: number;
  };
  /**
   * How time slows down while the player holds an attack to place it.
   */
  slowAim: {
    /**
     * How fast the game then runs, as a share of its usual speed. 1 does not slow it.
     */
    speed: number;
    /**
     * How long it lasts at most, in seconds of the clock.
     */
    most: number;
    /**
     * How long it takes until all of it is there again, in seconds of the clock.
     */
    refill: number;
    /**
     * How long time takes to slow down, and to come back, in seconds of the clock.
     */
    ease: number;
  };
  /**
   * How the cursor takes hold of what it is put on.
   */
  aim: {
    /**
     * How near the cursor has to be, on the screen, to a thing that a skill aims at, such as a flame that it can put out, to aim at its place: as a share of the height of the picture. 0 for never.
     */
    near: number;
  };
  /**
   * How a flash looks. How long one lasts is said for each kind of event.
   */
  flash: {
    /**
     * Red, green and blue, each from 0 to 1.
     *
     * @minItems 3
     * @maxItems 3
     */
    colour: [number, number, number];
    /**
     * How strongly the figure gives off that colour. No unit.
     */
    glow: number;
  };
  /**
   * The sparks where a blow meets a guard, by the event that makes them.
   */
  sparks: {
    /**
     * When a hit is parried.
     */
    parried: Spark;
    /**
     * When a hit is blocked.
     */
    blocked: Spark;
    /**
     * When a guard breaks.
     */
    guardBroken: Spark;
  };
  /**
   * How the player is shown what the Warrior sees, hears and remembers.
   */
  view: {
    /**
     * How long a body takes to appear when it is first seen, in seconds.
     */
    fadeIn: number;
    /**
     * How long a body takes to go when it is no longer seen, in seconds.
     */
    fadeOut: number;
    /**
     * How long the mark stays where a body was last noticed, in seconds.
     */
    lastSeen: number;
    /**
     * The ring on the floor where an enemy is heard and not seen.
     */
    ring: {
      /**
       * How long after the start of one ring the next one starts, in seconds.
       */
      every: number;
      /**
       * How long one ring takes to open and be gone, in seconds.
       */
      lasts: number;
    };
    /**
     * How strongly a body that is seen gives off a colour of its own, to be made out in the dark. It lights nothing. No unit.
     */
    glow: number;
    /**
     * How a piece fades when it hides the Warrior, or an enemy he sees, from the camera.
     */
    wallFade: {
      /**
       * How long it takes, in seconds.
       */
      duration: number;
      /**
       * What is left of it, from 0 (nothing) to 1 (all).
       */
      opacity: number;
      /**
       * How near a box of the piece the line from the camera may pass before the piece counts as hiding, in metres.
       */
      margin: number;
      /**
       * What is left at the least of a door while the player stands no further from its doorway than his hand reaches, so that it reads as a door: from 0 (nothing) to 1 (all).
       */
      door: number;
    };
    /**
     * What is not drawn for being in the way of the room that the Warrior is in, and which rooms are not drawn for being far from it. It goes and comes as fast as a wall fades, and a neighbour's wall keeps the opacity of a faded one.
     */
    cut: {
      /**
       * How far over the Warrior's feet the floor of a thing is at the least for the thing to stand above him, in metres.
       */
      above: number;
      /**
       * How far in from the border of his area something must hide the floor to be in the way, in metres.
       */
      inset: number;
      /**
       * How many doorways from the Warrior's area a room is at the least to be far, and then it is not drawn unless he sees into it.
       */
      far: number;
      /**
       * How long a room is still drawn after it was last near him or seen into, in seconds.
       */
      stays: number;
    };
    /**
     * What shows while a wound narrows the Warrior's own sight. No rule reads it.
     */
    lostSight: {
      /**
       * How far what is out of focus is blurred: the radius in pixels of a picture 540 pixels high.
       */
      blur: number;
      /**
       * The depth about the Warrior, towards the camera and away, that stays sharp, in metres. The blur is full this far beyond it on either side.
       */
      sharp: number;
      /**
       * How much is added to the vignette of the room's atmosphere, from 0 to 1.
       */
      darken: number;
      /**
       * How far from the Warrior the fan on the floor goes where he is blind, in metres.
       */
      fanReach: number;
      /**
       * How strongly the fan darkens the floor, from 0 to 1.
       */
      fanOpacity: number;
    };
  };
  /**
   * How a door is drawn. The simulation opens and shuts it on one tick.
   */
  door: {
    /**
     * How long its leaves take to slide into the walls beside it, or out of them, in seconds.
     */
    slide: number;
  };
  /**
   * How a thing that burns is heard and drawn.
   */
  burnable: {
    /**
     * How often one that burns crackles while the player sees it, in seconds.
     */
    crackle: number;
    /**
     * How long it takes to turn black once it has caught, in seconds.
     */
    chars: number;
    /**
     * What the colour of a charred one is multiplied by: red, green and blue.
     *
     * @minItems 3
     * @maxItems 3
     */
    charred: [number, number, number];
    /**
     * How a whole thing that warms shows it: a patch of it chars and glows, from the side of the flame that warms it, and it throws up a few embers, more of all the nearer it is to catching.
     */
    smoulder: {
      /**
       * What the embers of its patch give off of the colour of its fire when it is about to catch. No unit.
       */
      glow: number;
      /**
       * How many embers it has over it at the most, as a count. The picture makes room for them at the load: save and reload after a change.
       */
      embers: number;
    };
    /**
     * How one that a blow scatters shows it: its flames are gone at once, and embers burst out of it as far as it sets others alight.
     */
    burst: {
      /**
       * How long they take to fly out and go dark, in seconds.
       */
      seconds: number;
      /**
       * How many there are, as a count. The picture makes room for them at the load: save and reload after a change.
       */
      embers: number;
    };
  };
  /**
   * The sparks at a light that a flint strikes at, a burst for each strike.
   */
  flint: {
    /**
     * The colour of the sparks: red, green and blue.
     *
     * @minItems 3
     * @maxItems 3
     */
    colour: [number, number, number];
    /**
     * How long a burst of them flies before it is dark, in seconds.
     */
    life: number;
    /**
     * How many there are in a burst, as a count. The picture makes room for them at the load: save and reload after a change.
     */
    sparks: number;
    /**
     * How far from the light they fly, and how high over it, at the most, in metres.
     */
    reach: number;
  };
  /**
   * How a web is drawn, across a doorway or over a thing. The simulation takes it on one tick.
   */
  web: {
    /**
     * How long a cut one takes to tear apart and shrink to its tatters, in seconds.
     */
    falls: number;
    /**
     * How long a burnt one blazes and shrivels to its stubs, in seconds.
     */
    burns: number;
  };
  /**
   * How sounds are placed and played. The shape of each sound is code.
   */
  sound: {
    /**
     * The loudness of everything, from 0 (silent) to 1. No unit.
     */
    volume: number;
    /**
     * Up to this distance a sound is at its loudest, in metres. Beyond it, it is as loud as this distance divided by its own.
     */
    fullWithin: number;
    /**
     * How far to the side of the listener, across the screen, a sound leans as far as it can, in metres.
     */
    panWidth: number;
    /**
     * How far a sound leans to one side at the most, from 0 (not at all) to 1 (one ear only).
     */
    panMost: number;
    /**
     * The share of its loudness at which a door sounds that was worked quietly, by one who sneaked, from 0 (silent) to 1. No unit.
     */
    quietDoor: number;
    /**
     * The share of its loudness at which a bow is drawn and loosed by a skill that is quiet, from 0 (silent) to 1. No unit.
     */
    quietDraw: number;
    /**
     * The most sounds that play at once.
     */
    voices: number;
    /**
     * The largest share by which the pitch and the loudness of a sound differ from one play to the next.
     */
    vary: number;
    /**
     * How far a character goes from one footfall to the next, in metres, for each pace.
     */
    stride: {
      /**
       * The stride when sneaking, in metres.
       */
      sneak: number;
      /**
       * The stride when walking, in metres.
       */
      walk: number;
      /**
       * The stride when running, in metres.
       */
      run: number;
    };
  };
  /**
   * What each kind of event does.
   */
  events: {
    /**
     * When a skill starts.
     */
    skillStarted: Answer;
    /**
     * When an attack is committed.
     */
    committed: Answer;
    /**
     * When an attack is dropped.
     */
    feinted: Answer;
    /**
     * When a hit lands.
     */
    hit: Answer;
    /**
     * When a hit is blocked.
     */
    blocked: Answer;
    /**
     * When a hit is parried.
     */
    parried: Answer;
    /**
     * When a guard breaks.
     */
    guardBroken: Answer;
    /**
     * When a dodge starts.
     */
    dodged: Answer;
    /**
     * When a character is staggered.
     */
    staggered: Answer;
    /**
     * When a skill cannot be used.
     */
    refused: Answer;
    /**
     * When an observer changes its awareness.
     */
    noticed: Answer;
    /**
     * When a character dies.
     */
    died: Answer;
    /**
     * When the fight ends, because one side has nobody left alive.
     */
    ended: Answer;
    /**
     * When an effect begins on a character, or begins anew.
     */
    afflicted: Answer;
    /**
     * When an effect ends.
     */
    relieved: Answer;
    /**
     * When harm over time takes health.
     */
    hurt: Answer;
    /**
     * When a channelled skill is broken off.
     */
    interrupted: Answer;
    /**
     * When an arrow leaves the bow.
     */
    loosed: Answer;
    /**
     * When a flint strikes sparks.
     */
    sparked: Answer;
    /**
     * When an arrow strikes stone.
     */
    struck: Answer;
    /**
     * When a character picks a thing up.
     */
    took: Answer;
    /**
     * When a character has drunk an item.
     */
    drank: Answer;
    /**
     * When a character has changed to a weapon, or from it back to his own.
     */
    wielded: Answer;
    /**
     * When a character calls its allies.
     */
    called: Answer;
    /**
     * When a character takes flight.
     */
    fled: Answer;
    /**
     * When a character that fled turns to fight again.
     */
    rallied: Answer;
    /**
     * When a light is lit.
     */
    kindled: Answer;
    /**
     * When a light is put out.
     */
    quenched: Answer;
    /**
     * When a thing that burns has been put out.
     */
    putOut: Answer;
    /**
     * When a torch leaves a hand.
     */
    dropped: Answer;
    /**
     * When a fall begins.
     */
    fell: Answer;
    /**
     * When a fall ends. Only a landing from deeper than the safe depth holds still, shakes or flashes: it shakes only for the player's own, and flashes one who lost health.
     */
    landed: Answer;
    /**
     * When a hand has opened a door.
     */
    opened: Answer;
    /**
     * When a hand has shut a door.
     */
    shut: Answer;
    /**
     * When a web has been cut.
     */
    cut: Answer;
    /**
     * When a web across a way has been burnt.
     */
    burned: Answer;
    /**
     * When a web over a thing is gone, cut or burnt.
     */
    bared: Answer;
    /**
     * When a blow has scattered a thing that burned.
     */
    scattered: Answer;
    /**
     * When a character puts its torch away, or takes it again.
     */
    swapped: Answer;
    /**
     * When a flask of oil leaves a hand.
     */
    threw: Answer;
    /**
     * When a flask of oil breaks.
     */
    spilt: Answer;
    /**
     * When a wooden door has burnt through.
     */
    burntThrough: Answer;
    /**
     * When a barrel or a crate that has burnt out has fallen apart.
     */
    fellApart: Answer;
    /**
     * When a thing that burns has caught fire.
     */
    ignited: Answer;
    /**
     * When a character has left a run by an exit.
     */
    left: Answer;
  };
}
/**
 * How one spark looks.
 */
export interface Spark {
  /**
   * Red, green and blue, each from 0 to 1.
   *
   * @minItems 3
   * @maxItems 3
   */
  colour: [number, number, number];
  /**
   * How strongly it gives off that colour. No unit.
   */
  glow: number;
  /**
   * Its radius when it has grown, in metres.
   */
  size: number;
  /**
   * How long it shows, in seconds.
   */
  life: number;
}
/**
 * The answer to one kind of event.
 */
export interface Answer {
  /**
   * How long the game holds still, in seconds.
   */
  pause: number;
  /**
   * The trauma it adds to the camera shake, up to a total of 1. No unit.
   */
  trauma: number;
  /**
   * How long the character that was struck flashes, in seconds.
   */
  flash: number;
}
