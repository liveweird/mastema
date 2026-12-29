// What of a room fades or is not drawn as the run goes: what hides somebody (wall-fade.ts), what is
// in the way of the player's room (cut.ts) and what lies on a floor that is cut (loose.ts).
import type { Feel, RoomArea } from '@mastema/contracts';

import type { Switch } from '../debug/picture';
import type { Duel } from '../duel';
import type { BuiltRoom } from '../scene/room';
import type { CameraRig } from './camera-rig';
import { createCut } from './cut';
import { createLooseFade, type Loose } from './loose';
import type { PlayerView } from './view';
import { attachWallFade, createWallFade, type WallFade } from './wall-fade';

export interface Hidden {
  /** The things of the room, and where one of these boxes belongs. */
  readonly room: Pick<BuiltRoom, 'things' | 'place'>;
  /** The lists of what is no thing of the room, as `createLooseFade` takes them. */
  readonly loose: readonly (() => readonly Loose[])[];
  readonly areas: readonly RoomArea[];
  readonly numbers: Feel['view'];
  readonly duel: Duel;
  readonly view: PlayerView;
  /** The player's id and the camera that follows him. Without him nothing is hidden. */
  readonly player: { readonly id: number; readonly rig: CameraRig } | undefined;
  readonly isOn: (name: Switch) => boolean;
  /** Whether the picture is for measuring. */
  readonly calibration: boolean;
}

/**
 * Fades what hides the player or whom he sees, and leaves out what is in the way of his room and
 * what lies on a floor that is cut, each while its switch is on. Not when the picture is for
 * measuring: a thing drawn in part is drawn with a twin of its material, which keeps the grain.
 */
export function createRoomFade({
  room: { things, place },
  loose,
  areas,
  numbers,
  duel,
  view,
  player,
  isOn,
  calibration,
}: Hidden): Pick<WallFade, 'draw' | 'refresh' | 'warm'> {
  if (!player || calibration) {
    const nothing = (): void => undefined;
    return { draw: nothing, refresh: nothing, warm: () => nothing };
  }
  const inTheWay = (): boolean => isOn('cut');
  const fade = createWallFade(things, numbers.wallFade, () => isOn('fade'), inTheWay);
  const cut = createCut(things, areas, numbers);
  const fallen = createLooseFade(loose, {
    place,
    cut,
    numbers: numbers.wallFade,
    isOn: inTheWay,
  });
  attachWallFade(fade, { duel, view, rig: player.rig, player: player.id, cut, loose: fallen });
  return {
    draw: (part) => {
      fade.draw(part);
      fallen.draw(part);
    },
    refresh: () => {
      fade.refresh();
      fallen.refresh();
    },
    warm: (share) => {
      const leaves = [fade.warm(share), fallen.warm(share)];
      return () => {
        for (const leave of leaves) leave();
      };
    },
  };
}
