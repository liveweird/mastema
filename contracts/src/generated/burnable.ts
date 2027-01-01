// Generated from schemas/burnable.schema.json by `make contracts`. Do not edit.

/**
 * A kind of thing that burns, such as a barrel. The hand of one who holds a lit torch, a torch that lands beside it or the heat of a fire sets it alight, it burns for a while, and then it is burnt. A skill that quenches puts it out: then it can be set alight again, and burns for what was left.
 */
export interface Burnable {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The word the player reads for it, as in 'Set the barrel alight'.
   */
  name: string;
  /**
   * The id of the piece by which it is drawn and by whose boxes it is solid while it stands.
   */
  piece: string;
  /**
   * The id of the piece that is drawn in its place once it is burnt. Its boxes then leave the world: nothing stops at what is left, which has none of its own. null for one that leaves nothing of its own: it stays as it is drawn and as solid as it was, and a door burns through.
   */
  remains: null | string;
  /**
   * Setting it alight with a lit torch in the hand, at any pace. It is all or nothing, at the end.
   */
  kindle: {
    /**
     * How long it takes, in seconds.
     */
    seconds: number;
    /**
     * How far it is heard while it lasts, in metres.
     */
    noise: number;
  };
  /**
   * How long it must stand in the heat of a fire before it catches, in seconds. It cools as fast as it warms.
   */
  warms: number;
  /**
   * How long it burns, in seconds.
   */
  lasts: number;
  /**
   * The fire of it, while it burns.
   */
  light: {
    /**
     * The id of its light source. It burns, and no hand can put it out or kindle it: what that burns is what this thing does to whoever stands in it.
     */
    source: string;
    /**
     * How far over the top of the thing its flame is, in metres. Its light shines from there and it scorches around there.
     */
    above: number;
  };
  /**
   * What a blow that harms and looses nothing does to it while it burns: it is burnt out at once, and everyone near its flame catches fire. null for one that no blow scatters.
   */
  scatter: null | {
    /**
     * How near its flame one catches fire, seen from above and in height, in metres.
     */
    radius: number;
  };
}
