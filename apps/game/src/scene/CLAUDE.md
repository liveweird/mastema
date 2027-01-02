# Rules for what stands in a room

Read `apps/game/CLAUDE.md` too.

- Every stone box, piece, door and look of a room is a thing with its floor and its area. A new kind of drawn thing joins them, and draws its share through `fadeParts`.
- A piece of the room that repeats is drawn by its group while whole (`instances.ts`), which then holds the `visible` of its mesh and its place as built. So a piece that moves, is switched off or changes its mesh is kept out of `createInstances`, as the reliquaries and flasks are.
- Something that is only drawn, such as a torch stand or the arm of a wall torch, is not among the `boxes` of its room and casts no shadow. The picture then agrees with the light level.
- Embers end under the lowest floor over their fire (`ceilingAt`, `scene/wall.ts`), or they come out of the floor above.
- What stands at a light is in `apps/game/src/scene/light-looks.ts`. A new fire with the mount `none` needs a look there. A look that is `hung` goes with the stone or timber that it hangs from.
- A floor under a fire is a box 1.5 m or more wide along x and along z (`FLOOR_WIDTH`, `packages/sim/src/floor.ts`). A narrower box over it holds the fire, of which only the coals are then drawn.
- The picture reads a door through `doorOf` and draws it as it is (`scene/doors.ts`). Its shadow box is there exactly while it is shut and does not burn. `door-leaf` is never a piece of a room or a template: there it would be solid.
- A web is read through `doorOf` too and drawn by `scene/webs.ts`, with the shadow of a shut door while it is whole. `web-half` is never a piece of a room or a template.
- A web over a thing is read through `webOf` and drawn by `scene/thing-webs.ts`, with no box and no shadow. `web-chest`, `web-brazier` and `web-wall` are never pieces of a room or a template. What burns gives cards and no light (`scene/blaze.ts`).
- `reads` of `buildRoom` (`scene/reads.ts`) has what burns and webs drawn as another says than the run. Only the model browser passes it (`models/states.ts`).
- No model of a room casts a shadow: its boxes do (`scene/shadow-proxies.ts`). Every light gets `LIT_LAYERS`, and one that is carried `CARRIED_LAYERS`.
- The still boxes of a room cast as one mesh for each area (`scene/shadow-proxies.ts`). Each corner is `fround(fround(corner) + fround(centre))`, or the shadow moves by a bit. What comes and goes, as a door, keeps a proxy of its own.
- What comes to rest in stone that is only drawn is drawn on top of it: that stone is listed in `drawn-stone.ts`, and whatever draws a thing at rest asks its `Rise`. A new model with such stone gets a row there.
- The fire of all that burns is drawn by `scene/thing-fire.ts`: `burnables.ts` gives it the things of a room, `doors.ts` the wooden doors, which come after them among the things of a run and are none of `room.burnables`. No line of sight enters the box of a shut door, so what asks whether its flame is seen asks `sim.lightWorld.lineOfSight`.
- A thing that burns is read through `burnableOf` and drawn by `scene/burnables.ts`. Its piece is never a piece of a room or a template. It is drawn by itself, not by a group, for what chars is a colour of its own meshes, and its lent light has nothing drawn at it. That light may be shared, and goes from thing to thing: never take it for the place of one.
- A thing that leaves remains has them and a shadow of its own, built with it and switched as it is `burnt`. So its boxes are kept out of `addShadowProxies`, and neither it nor its remains go into `createInstances`.
- The picture reads treasure through `treasureOf` (`scene/treasures.ts`). A reliquary is a piece without boxes. The HUD counts it only once the run is over.
- A find is drawn in the same way, by the piece of its item, and read through `liesAt` (`scene/finds.ts`). One that does not fit the player (`fits`) is not drawn. One that somebody holds is shown by the rule of a loose arrow, and is not among `things` (`withoutDrops`): no fade takes it, and the cut takes it as a loose thing (`render/loose.ts`).
- A flask of oil in the air and its pool are drawn by `scene/pools.ts`, one of each for each pool of the run (`oil.ts`), and never by a lit or glowing material of their own: the lights draw a dark pool. The pool's fire is `thing-fire.ts`. A pool is none of `room.burnables`, so what goes from a thing to its place in the room asks `flaskOf`.
