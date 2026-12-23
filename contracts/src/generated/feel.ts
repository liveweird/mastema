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
