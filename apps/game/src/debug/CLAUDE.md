# Rules for the debug tools

Read `apps/game/CLAUDE.md` too.

- The debug panel (Backquote) changes content while the game runs. Read a number of `content/feel` where it is used and keep no copy. What is built from a number of the fight is rebuilt at a restart, as `render/markings` is.
- The overlay reads the copies that `debug/reading.ts` gives it, never a brain's own state. It is a canvas: a browser test reads it by listening to `fillText`, as `e2e/group.spec.ts` does.
- `bench=1` takes a `fight=`, and `crowd=8` fills it to 8 figures (`debug/crowd.ts`).
- `fires=3` (`debug/trial-fires.ts`, the trial of [step 1 of M8](../../../../docs/milestones/m8.md)) adds spare fire lights at the end of the list, dark until a test (`__mastema.fire`) or the panel lights one. It writes the run itself, which no command does, so such a run is not saved and its recording does not run again. The run takes a lit one for a brazier: guards who see it come and put it out. Nothing else may write a run: a fire of the rules is lit by the simulation.
- `spider=walk` (`debug/trial-spider.ts`, the trial of step 1 of M9; also `stand`, `run`, `strike`, `turn` and `lurk`) draws a spider that nobody fights and that the run knows nothing of. It moves the Warrior and the goblin of the room beside its stage, for the catacomb, so such a run is not saved. `lurk` puts out every light but his torch. `window.__spider` tells where its feet are and holds a close camera. Its file is `tools/assets/spider/spider.glb`, outside `assets/`: `node tools/assets/spider/build.mjs` writes it, in the container.
- `bench=1` with a `shot=` runs the game along the shot's way: `?shot=dungeon-nave&bench=1` measures a dungeon. Those who stand in it have no brain at work, so that is no fight.
- The readout (`debug/readout.ts`) takes its draw calls from `app.stats.drawCalls.total`, and `e2e/readout.spec.ts` holds them to WebGPU's own count: run it after an upgrade of PlayCanvas.
- lil-gui, the schemas, the panel and the overlay are reached only through the dynamic import of `debug/index.ts`.
- A shot (`apps/game/src/debug/shots.ts`) is data and imports no content, for the browser tests import it. In a shot nobody notices a flame, and in a shot of a dungeon those who stand in it have no brain at work (`setupOfShot`). `stands` puts one of its room elsewhere. Whatever follows the ticks listens before `boot.ts` plays a shot.
- A shot of a dungeon walks from a copy of its start mark (`debug/shots.ts`): a moved mark moves the shots and `e2e/dungeon.spec.ts`.
