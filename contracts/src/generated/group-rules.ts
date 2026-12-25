// Generated from schemas/group-rules.schema.json by `make contracts`. Do not edit.

/**
 * The numbers of fighting in a group that are the same for every character.
 */
export interface GroupRules {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * How near an ally or a foe must be to count as at the fight, in metres.
   */
  near: number;
  /**
   * A call to allies.
   */
  call: {
    /**
     * How far it is heard by a listener of normal hearing, in metres.
     */
    reach: number;
    /**
     * For how long one who heard it goes by it, in seconds.
     */
    heeded: number;
  };
  /**
   * How long a brain holds to what it has chosen, so that it does not waver.
   */
  keeps: {
    /**
     * How long it keeps the foe it fights, unless that foe falls or is lost, in seconds.
     */
    foe: number;
    /**
     * How long it keeps its role in the group, in seconds.
     */
    role: number;
  };
  /**
   * What fear is made of. A character takes flight when its fear passes its courage.
   */
  fear: {
    /**
     * Added for all of its health lost, and in proportion for a part. No unit.
     */
    lostHealth: number;
    /**
     * Added while no ally is near. No unit.
     */
    alone: number;
    /**
     * Added for each ally that it saw fall a short time ago. No unit.
     */
    fallen: number;
    /**
     * For how long the fall of an ally is held in mind, in seconds.
     */
    fallenWithin: number;
    /**
     * Added for each wound it has. No unit.
     */
    wound: number;
    /**
     * Taken away for each ally near. No unit.
     */
    ally: number;
  };
  /**
   * Running away.
   */
  flight: {
    /**
     * How long one flight lasts, in seconds.
     */
    seconds: number;
    /**
     * One who cannot get away and has a foe this near fights on, in metres.
     */
    cornered: number;
  };
  /**
   * An archer does not begin a shot while the body of an ally that it knows of comes this near to the line of it, in metres.
   */
  clearOfAllies: number;
}
