// Generated from schemas/senses-rules.schema.json by `make contracts`. Do not edit.

/**
 * The numbers of sight, hearing and awareness that are the same for every character.
 */
export interface SensesRules {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * How far each noise carries to a listener of normal hearing, in metres.
   */
  noise: {
    /**
     * Standing still, in metres.
     */
    standing: number;
    /**
     * Sneaking, in metres.
     */
    sneaking: number;
    /**
     * Walking, in metres.
     */
    walking: number;
    /**
     * Running, in metres.
     */
    running: number;
    /**
     * A windup, a hit or a block, in metres.
     */
    fighting: number;
  };
  /**
   * How long a suspicious observer must see another to be alerted, in seconds.
   */
  alertAfter: number;
  /**
   * How long a suspicious or alerted observer goes without contact before it searches, in seconds.
   */
  searchAfter: number;
  /**
   * How long a searching observer looks about before it gives up, in seconds.
   */
  searchFor: number;
  /**
   * How long a suspicious observer looks before it goes to see, in seconds.
   */
  investigateAfter: number;
  /**
   * The light level from which nothing is read late, from 0 (dark) to 1 (fully lit). Below it a character reads late by up to its readsLate, at light level 0.
   */
  readsFullFrom: number;
  /**
   * The share of its sight.around within which a character notices one who sneaks outside its cone. 1 is as near as one who walks.
   */
  sneakerAround: number;
  /**
   * What a door does to hearing.
   */
  door: {
    /**
     * What a shut door adds to the way of a sound that passes it, in metres.
     */
    muffles: number;
  };
}
