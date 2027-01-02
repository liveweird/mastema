// Puts the trial spider (`spider=`) into a running game: its script moves it tick by tick, its feet
// follow, and each frame poses it. It reads the run only for the tick and the light, and writes none
// of it.
import { lightLevelAt } from '@mastema/sim';
import type * as pc from 'playcanvas';

import type { Duel } from '../duel';
import { createGait, type Gait, type Place, stepGait } from '../render/spider/gait';
import { createPose, poseSpider, type SpiderPose } from '../render/spider/pose';
import { LEGS } from '../render/spider/shape';
import { buildSpider } from '../render/spider/view';
import { type SpiderAct, spiderAt } from './trial-spider';

/** Where the light on the spider is counted, above the floor. */
const MIDDLE = 0.35;

/** What a test or a script reads of the trial spider, on `window.__spider`. */
export interface SpiderReport {
  /** For each leg, where its tip is as the engine has it, and whether it stands. */
  readonly feet: () => { x: number; y: number; z: number; planted: boolean; reached: boolean }[];
  readonly level: () => number;
  readonly triangles: number;
  /** Shows or hides it, for counting what it costs. */
  readonly show: (on: boolean) => void;
  /**
   * For close pictures: holds the camera this far from the spider, by the spider's own sides (x to
   * its left, z ahead), looking at it. `null` gives the camera back.
   */
  readonly closeUp: (from: { x: number; y: number; z: number } | null) => void;
}

declare global {
  interface Window {
    __spider?: SpiderReport;
  }
}

/** Builds the spider and has it follow the run. Returns what draws it, `part` through the tick. */
export async function attachTrialSpider(
  app: pc.AppBase,
  duel: Duel,
  act: SpiderAct,
  glow: number,
): Promise<(part: number) => void> {
  const view = await buildSpider(app, glow);
  const place: Place = { x: 0, z: 0, heading: 0 };
  const pose: SpiderPose = createPose();
  let struck = spiderAt(act, 0, place);
  let gait: Gait = createGait(place);
  duel.listen({
    ticked: (sim) => {
      struck = spiderAt(act, sim.tick, place);
      stepGait(gait, place, sim.tick, struck !== null);
    },
    restarted: () => {
      struck = spiderAt(act, 0, place);
      gait = createGait(place);
    },
  });
  const middle = { x: 0, y: MIDDLE, z: 0 };
  let level = 0;
  const tip = view.root.getPosition().clone();
  let close: { x: number; y: number; z: number } | null = null;
  // The last word on the camera, after the game has placed its own.
  app.on('prerender', () => {
    const camera = app.root.findComponent('camera');
    if (!close || !camera) return;
    const { at } = pose.body;
    const cos = Math.cos(place.heading);
    const sin = Math.sin(place.heading);
    camera.entity.setPosition(
      at.x + close.x * cos + close.z * sin,
      close.y,
      at.z - close.x * sin + close.z * cos,
    );
    camera.entity.lookAt(at.x, 0.33, at.z);
  });
  window.__spider = {
    closeUp: (from) => {
      close = from;
    },
    level: () => level,
    triangles: view.root
      .findComponents('render')
      .flatMap((each) => each.meshInstances)
      .reduce((sum, { mesh }) => sum + (mesh?.primitive[0]?.count ?? 0) / 3, 0),
    feet: () =>
      LEGS.map(({ lengths }, leg) => {
        const { x, y, z } = view.tipOf(leg, lengths[2], tip);
        const posed = pose.legs[leg];
        return { x, y, z, planted: posed?.planted === true, reached: posed?.reached === true };
      }),
    show: (on) => {
      view.root.enabled = on;
    },
  };
  return (part) => {
    poseSpider(gait, duel.sim.tick, part, struck, pose);
    middle.x = pose.body.at.x;
    middle.z = pose.body.at.z;
    level = lightLevelAt(duel.sim, middle);
    view.draw(pose, level);
  };
}
