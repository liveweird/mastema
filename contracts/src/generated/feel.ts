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
