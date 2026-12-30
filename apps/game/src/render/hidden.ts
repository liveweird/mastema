// What of a room fades or is not drawn as the run goes: what hides somebody (wall-fade.ts), what is
// in the way of the player's room or in a room far from it (cut.ts), and what lies on a floor that
// is cut or in a far room (loose.ts).
import type { Feel, RoomArea } from '@mastema/contracts';

import type { Switch } from '../debug/picture';
import type { Duel } from '../duel';
import type { BuiltRoom } from '../scene/room';
import type { CameraRig } from './camera-rig';
import { createCut, type Doorway } from './cut';
import { createLooseFade, type Loose } from './loose';
import type { PlayerView } from './view';
import { attachWallFade, createWallFade, type WallFade } from './wall-fade';

export interface Hidden {
  /** The things of the room, and where one of these boxes belongs. */
  readonly room: Pick<BuiltRoom, 'things' | 'place'>;
  /** The lists of what is no thing of the room, as `createLooseFade` takes them. */
  readonly loose: readonly (() => readonly Loose[])[];
  readonly areas: readonly RoomArea[];
  readonly doorways: readonly Doorway[];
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
 * Fades what hides the player or whom he sees, and leaves out what is in the way of his room, what
 * lies on a floor that is cut and the rooms far from his, each while its switch is on. The far rooms
 * are a part of the cut: without it none is left out. Not when the picture is for measuring: a thing
 * drawn in part is drawn with a twin of its material, which keeps the grain.
 */
export function createRoomFade({
  room: { things, place },
  loose,
  areas,
  doorways,
  numbers,
  duel,
  view,
  player,
  isOn,
  calibration,
}: Hidden): Pick<WallFade, 'draw' | 'refresh' | 'warm' | 'look'> {
  if (!player || calibration) {
    const nothing = (): void => undefined;
    return { draw: nothing, refresh: nothing, look: nothing, warm: () => nothing };
  }
  const inTheWay = (): boolean => isOn('cut');
  const isFarOn = (): boolean => isOn('cut') && isOn('far');
  const fade = createWallFade(things, numbers.wallFade, () => isOn('fade'), inTheWay, isFarOn);
  const cut = createCut(things, areas, doorways, numbers);
  const fallen = createLooseFade(loose, {
    place,
    cut,
    numbers: numbers.wallFade,
    isOn: inTheWay,
    isFarOn,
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
    look: fade.look,
    warm: (share) => {
      const leaves = [fade.warm(share), fallen.warm(share)];
      return () => {
        for (const leave of leaves) leave();
      };
    },
  };
}
