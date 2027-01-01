# Rules for the content

`content/templates/` is built: its rules are in `tools/templates/CLAUDE.md`.

## Numbers and checks

- Every number of the game has one home, in `content/`. Import a new file in `apps/game/src/content.ts`, the one door to content.
- Content is checked in tests, not while the game runs. Each folder of `content/` is mapped to its schema in `contracts/schema-of.json`, which the tests, the debug panel and the save endpoint read.

## Rooms and pieces

- A room states its `webs` over things too, `[]` where it has none. What one may hang over is checked in `contracts/test/references.test.ts`.
- A room states its `areas` and `doorways`, `[]` for both where it has none. A doorway's box overlaps the walls beside it and the floor by 5 cm or more, and every body can work its door from both sides. The rules are in `apps/game/test/room-rules.ts`, which the content test and `tests/dungeons.test.ts` ask.
- The rules of a room's shape are in `apps/game/test/shape-rules.ts`, asked of content and of generated dungeons.
- What is solid in a room as a run begins comes from `boxesOf(room, PIECES, BURNABLES)`, never from `room.boxes` alone. A world for a run is made of `worldBoxesOf` instead: a kind of thing that burns states its `remains`, and the boxes of one that leaves some are in no list of a run.
- The boxes of a piece are written by hand in `content/pieces/`. `make assets` builds only its model, and `tests/pieces-fit.test.ts` holds the two within 5 cm of each other (`docs/design/look.md`).
- The walls on the +x and +z side of a room are ruins, or they hide it from the camera.
- The thing that burns `door` stands in no room and no template: every wooden doorway is one of it. A `pyre` stands farther than `fire.heat` from a door.
- The room `models` and the light sources `lamp` and `daylight` are the model browser's (`apps/game/src/models/`): no template places them, and the presets take the lights of the room by their places in its list.
- A stair is treads of 0.125 m on 0.3 m, each solid to the foot and overlapping the next by 5 cm. The heights at which each room can be stood on are listed in `STOOD` of `apps/game/test/content-invariants.test.ts`.
- Boxes that meet must overlap, by 5 cm or more. Sight and light slip along the plane between blocks that only touch, unless a third solid box holds the whole of their contact and reaches 5 cm past it.

## Levels

- `content/levels/` says how hard a run is ([levels](../docs/design/levels.md)): factors on the enemies, `harmTaken` on the player and his allies, and `carries`, what he starts with. `normal.json` stays all 1 and carries nothing. A change to another refuses the saved runs of its level.
- Make a level easier or harder for the player by `harmTaken`, never by the damage of an enemy's skill or ammunition: an arrow is the Hunter's too.
- Every number of an enemy is multiplied by it, so a number set here is Normal's. Run `tests/combat-invariants.test.ts`, which asks every level.

## Dungeons

- A row of `fights.side` of a kind of dungeon (`content/dungeons/`) pairs a group with the worth of the treasure that it guards: the harder the guard, the more. A change of a worth alone refuses the saved runs of a dungeon that has such a treasure, for it is in their setup, and moves the first digest of `tests/dungeons.test.ts`.
- Who may bear a torch in a kind of dungeon and how many is its `bearers`, each by the user's word: a change refuses saved runs and moves the first digest and that of the bearers in `tests/dungeons.test.ts`.
- A new row of `finds` goes last: a row draws by its place in the list, so one put before others moves their finds.

## Things that burn

- A character states `fearsFire` ([ai](../docs/design/ai.md#fear-of-fire)), all 0 for one that has none.
- A kind of thing that burns is a file of `content/burnables/`. The one that a flask spills, `oil`, has no boxes, and its own source shines as `wood-fire` does, for they may share a light. How far it burns and what that gives are the `burns` of its light source, which states `putOut` and `kindle` null. Kinds that may stand together share one source, for they share a light.
- A thing within `fire.heat` of another, or of a pyre, catches from it: in a room, what must not catch stands farther off. A room states its `burnables`, `[]` where it has none. No find, treasure or light stands where a thing that burns does (`clearOfThings`).
- An effect with `rolledOut` is one that a dodge takes off, and every brain that may dodge then dodges for it. Flames give the effect that `fire.catches` names: every light source that burns names it as its own, so it has one home (`tests/effects-content.test.ts`). One who burns shines by the source that `fire.catches` names too, which burns nobody itself.
- A round thing fills its box, or light lies on the floor in the corners under it. Its filled box stands 5 cm clear of the floor, on a low unfilled one that reaches into it (`kaykit-barrel`): a filled box that reached into the floor would blacken its foot.

## Lights

- A light with `castsShadows: false` must add under 0.03 wherever a box hides it, for the picture cannot shade it. A test names the light that does not: `shiningThrough` (`apps/game/test/light-rules.ts`) looks in every area, at any height, so also behind a wall and under a floor, and in a room without areas over every floor at 0.
- Light a brazier or a pyre well above its coals: what holds it shades the floor. The piece `brazier` holds flames from 1.3 m up, but there its bowl darkens the floor 2.6 m each way: the templates light it at 1.7 m, where the shade ends at 1.1 m.
- A new class stands in the Warrior's place in `tests/combat-invariants.test.ts`: what enemies do must be answerable by him, but not what he does. Nothing of an enemy is tuned for a class.
- An item is drunk, thrown or, a weapon, wielded. A drunk one gives health, an effect or both, a thrown one spills a kind of thing that burns, which no room or template stands, a weapon's skills are no character's, and the items of one slot state the same `most` (`tests/effects-content.test.ts`).
- A weapon needs, for every character that it fits, a skill for each that it replaces, a clip for each in the look, a `second` there with `wielded`, and a motion in `MOTIONS` (`render/characters/stance.ts`). The invariants of combat are asked with it in hand.
- A find's `heldBy` names a spawn of its room that is no player's, and a dungeon has one row of `drops` for a character at the most (`contracts/test/references.test.ts`).
- A new effect or ammunition moves the setups in `e2e/fights/` and the fingerprint of the one in `apps/game/test/kept/twelve-catacombs.json`, and no checkpoint.
- The fights of the room `watch` keep the Warrior's places, 3 m further back. `away` turns everyone from the way in, `across` turns them over it, and no two face each other.
- A skill with damage 0 states `harm: none`, and then its windup and recovery make no noise. A shot that adds damage states `harm: pierce`, so it needs `quiet` to be as silent.
- A new required key of a schema goes into every file of its folder and into `contracts/test/fixtures/invalid-*.json`.
