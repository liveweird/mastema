# 10. Dungeons are handmade templates on a lattice

Date: 2026-12-26. Status: **accepted** with the plan of [M4](../milestones/m4.md) (decisions 35 to 42 and L).

## Context

Each seed gives another dungeon of rooms on several heights, which must all be got to. It has to be the same in tests, in the game and in a replay, and the camera must see into it.

## Options

1. **Handmade templates on a lattice,** of 4 m cells and 3 m storeys, joined by doorways at set places. What a template looks like and whether it can be walked is tested once. A dungeon is only the question which stands where. Rooms sit on a grid, and it takes many templates before they stop repeating.
2. **Templates at free places, with corridors cut between them.** Less regular. Each corridor would be boxes made at run time, which no test of content has seen, with slits and overlaps to rule out for every seed.
3. **Rooms made from boxes by rule** (cells, splits or caves). Endless variety, and nothing that reads as built by hand. The pieces we have do not fit it.
4. **A graph of rooms first, fitted into space after.** It gives control of the shape, but the fitting can fail, and then the graph has to change anyway.

## Decision

Option 1, in `packages/dungeon-gen`. It takes a seed, a kind of dungeon and templates, and gives an ordinary `Room` and a plan of what stands where (`src/plan.ts`). Since version 4 the room has in it those whom the kind puts there ([filling](#filling)).

- **The graph and the places are made in one go:** the entrance, then the main path room by room, each joined by a passage or a stair to the last, going back a room when nothing fits. Then side rooms on free sockets. Then loops, each a passage through free cells, found breadth-first. Then the plugs.
- **Check, then fall back** (as `grenadiers` does). A layout must have what its kind asks, and a flood over its joins must reach all of it. Attempt `n` of seed `s` draws from a stream of its own, and the first that holds wins. After the last attempt comes a row of `mainRooms.least` rooms along x, and the plan says so. The row has to fit in the 100 m: with cells of 4 m and rooms of 3 cells that is at most 16 rooms. A content test holds that every kind has its row, and `generate` throws where there is none.
- **A loop joins two templates that have no doorway between them yet.** A second doorway beside the first is no loop. Nor does it join two loop passages: it would lie wholly on the loops that they are of. The check asks that again too.
- **No loop leads round the last main room before the exit,** where the brute will stand (the plan's `beforeExit`). Other rooms may be passed by: that is what a loop is for. The loops choose their ends so, and the check asks it again.
- **Two sockets that face each other and are not joined both get their plug:** a wall of twice the thickness, which overlaps as two walls side by side do.
- **A template is taken in the order of its id, a socket in the order of its place,** so the order of a list decides nothing.
- **The room says what the ear and a door need** (version 2, [slice 15a](../milestones/m4-doors.md)). Each placed template is an area: its footprint, over the heights that [rooms over rooms](#rooms-over-rooms) states. Each join is a doorway: the box that its socket towards −x or −z states, moved to the template's place. A socket towards +x or +z states none, and a content test holds both. A plug is then free to be built of several boxes and of pieces ([slice 18b](../milestones/m4-rooms.md); until then the doorway was the plug's one box). A doorway has a door, shut, where the kind's `doors.into` names the part of either side. No chance is drawn, so a kind that names other parts gives the same layouts.

## Filling

Version 4, [slice 20a](../milestones/m4-filling.md). Who stands where is the generator's, by the table `fights` of the kind, so the same seed gives the same enemies and the tests over 1,000 seeds can ask. The game only puts the player before them.

- **Which group.** The halls are the templates of part `main`, in the order of the plan. The room before the exit gets `fights.beforeExit`. The others get `fights.halls` in turn from the entrance, and the last group again where there are more of them. Each side room draws a row of `fights.side`, which names its group.
- **Where.** On the marks `post` of its room in a drawn order, then on its `middle`. A group that is larger than these stands is an error, and a content test holds that there is none.
- **Which way.** To the nearest lit light of its template, or else to the doorway of the first join of its room, to the nearest of eight directions. That is by comparisons, for a package has no `atan2`.
- **A stream of chance of its own,** `streamSeed(streamSeed(seed, attempt), FILL)`, drawn after the layout: a change of the table moves no layout. Rooms go in the order of the plan, a room's group before its posts.
- **The plan says who began where** (`fights`), by places in the spawns of the room that the generator made.

The room's schema did not change, for a spawn was there already.

## The way out

Version 5, [slice 20f](../milestones/m4-filling.md). The room has `exits`, and the generator's is empty. Whose way out the mark `exit` is, the game says, as it puts the player into the room.

## Treasure

Version 6, [slice 20g](../milestones/m4-filling.md). The room has `treasures`, one at each mark `treasure`, in the order of the plan. Only a side room's templates have that mark, which `tests/templates.test.ts` holds. No template, join or mark moved.

Since version 10, [step 7 of M7](../milestones/m7.md), each treasure has a `worth`. A row of `fights.side` is a group and a worth. A side room draws a row where it drew a group, with the same numbers of chance, so no guard moved, and every treasure of the room gets the worth of its row, also of a row with nobody. With no rows the worth is 0. The plan does not hold it.

## Finds

Version 7, [step 2 of M7](../milestones/m7.md), and rows since version 8, [step 5](../milestones/m7.md). The room has `finds`. The kind of dungeon states them as a list of rows, each of items and how many side rooms have one. For each row, the side rooms with a free mark `find`, in the order of the plan, are shuffled, and as many of the first as are drawn get one on their next free mark. The row's items are shuffled and dealt to them in turn, so that two of a row differ where it lists two. Row n draws from a stream of chance of its own, `streamSeed(streamSeed(seed, attempt), FINDS + n)`, so no template, join or group moved, and the potions of row 0 lie where they did. A dungeon of the fallback row has no side room, and so no find that lies.

Since version 9, [step 6](../milestones/m7.md), a find may be [held](../design/combat.md#drops): it names the place of a spawn (`heldBy`), and its position is where that one starts. The kind states `drops`, rows of a character, a chance and items. They are drawn after the finds that lie, from a stream of their own, `streamSeed(streamSeed(seed, attempt), DROPS)`: each spawn, in their order, takes two numbers, whether it holds one and which, whether its character has a row or not. So a change of one row moves no other guard's drop, and no layout, group or find moved.

Version 11, [step 9](../milestones/m7.md#4f-step-9-the-warriors-axe-l): a third row of one axe, and a third mark `find` in each side template, so that a room with a potion and an elixir has one free. No layout, group, potion, elixir, drop or treasure moved.

[Step 10 of M8](../milestones/m8.md): a fourth row of 1 or 2 [flasks of oil](../design/combat.md#oil), and a fourth mark `find` in each side template. No layout, group, potion, elixir, axe, drop or treasure moved. Only the kind and the templates changed, which the generator takes as input, so its version stays.

## Bearers

Version 18, [step 11 of M8](../milestones/m8.md). The kind states `bearers`: which characters may begin with a lit torch in the hand, and how many of a dungeon do (1 or 2 goblin skirmishers in the catacombs). `bear.ts` draws them after the filling from a stream of chance of its own, `streamSeed(streamSeed(seed, attempt), BEAR)`: those who may, in the order of the spawns, are shuffled, and as many of the first as are drawn bear one. None stands in the first hall. Their torches are lights of the room, in the hand of their spawn and after all other lights, so no layout, group, find, drop or light moved. The draw asks nothing of the piles or the doors: a torch may fall where it sets one alight.

## Dressing

Version 12. A template states candidates, `dressing`: glows, which are lights without a shadow such as fungus and runes, shafts of daylight and cobwebs. The kind states how many rooms get a glow and a shaft, and what share of the cobwebs hangs. `dress.ts` draws them after the layout, each of the three from a stream of chance of its own, so no layout, group, find or drop moved.

- **Glows and shafts.** The rooms with a candidate that counts, in the order of the plan, are shuffled, and as many of the first as are drawn get one, each by one number. They go after all the lights of the templates, so no light changed its place in the list.
- **Clear.** A candidate counts only where no other template has a cell within `dressing.clear` metres of it, seen from above, on its storey or the one below. The picture cannot shade a light without a shadow, so there it would shine through the wall or the floor. This is the rule for a glow.
- **Open above.** A shaft casts a shadow and is daylight, so its rule is another: it stands only where no other template takes its cell, on any storey above or below. The catacombs have one shaft at the most, for a dungeon may have 6 lit braziers, and 7 lit casters within sight is the most.
- **Cobwebs.** Each candidate takes one number and hangs with the chance that is the share.
- **Pyres** (version 14). Some halls state where a pyre may burn, and the kind states in how many rooms one does. It is drawn as the glows are, from a fourth stream. It does not stand beside the rest but takes the place of the room's lit brazier, in the same places of the lists of lights and pieces. So there are no more fires that cast a shadow than before, and no light changed its place in the list. Those who stand in the room face where the brazier would be, within a metre of the pyre, so no spawn moved either. A candidate names what it replaces (`instead`), and the tests that go through the templates ask each of them with its pyre too (`tests/every-template.ts`), for it is wider than a brazier and burns.
- **Piles of things that burn** (version 17). A template may state up to four piles of one or two [things](../design/light.md#things-that-burn), and the kind states in how many rooms one stands. It is drawn as the glows are, from a fifth stream. The things are the room's `burnables`, a list of their own, so no layout, group, find, drop, light, piece or web moved. No room is turned, so a thing keeps the turn that its template states. Each hall of the catacombs states two, one thing and two, and each side room one, and two or three rooms of a dungeon get one. `tests/piles.test.ts` holds where a pile may stand.

## Webs

Version 13. A [web](../design/combat.md#webs) hangs across some ways, stated by the kind as `webs.perLoop`, which is 0 or 1. `webs.ts` draws them after the layout from a stream of chance of its own, `streamSeed(streamSeed(seed, attempt), WEBS)`, so no layout, group, find, drop, light or cobweb moved: only a doorway that was `none` may now be `web`.

- **Only on a loop.** A web hangs on a doorway of the way of a loop, from the socket where it leaves to the socket where it arrives. So it is never on the only way to anywhere: who does not want to cut it goes round. A second web on the same loop would shut in what lies between the two, so there is one at the most.
- **Only where there is no door.** A door that the plan calls for stays a door. So a loop of one cell between two templates whose parts have doors gets no web.
- **Not at the entrance or on a stair,** so none hangs right behind the player as he starts.
- **One number for each loop,** in the order in which they were laid, whether it has a doorway for a web or not. It picks among those that it has.
- **The row of the fallback** has no loop, and so no web across a way.

Version 15: a [web over a thing](../design/combat.md#webs-over-things) hangs over some treasures and unlit lights, the share of them that the kind states as `webs.over`. `webs.ts` draws these too after the layout, from a stream of their own (`WEBO`), so nothing moved.

- **In side rooms alone,** where one goes by choice. So a hall has none, whether its brazier burns or its pyre.
- **One number for each thing of a side room,** in the order of the plan, and in each room its treasures first and then its unlit lights. The thing has a web where its number is below the share. Every unlit light of a template can be kindled, and `tests/templates.test.ts` asks it.

## Rooms over rooms

A cell of the lattice is a cell of one storey. A template takes the cells of its footprint on each of its storeys, a stair on two, and no two templates share one. So one template may lie over another, and what is higher may lie towards the camera: what hides the player's room is not drawn ([ADR 0012](0012-the-cut.md)).

- **The boxes stay clear.** A template reaches from 0.3 m under its lowest floor to 0.35 m under the floor above its highest, at the most. So the walls of a room end 5 cm under the floor of one that lies over it, wherever that lies. `tests/templates.test.ts` asks it of every pair.
- **The areas touch.** An area reaches from 0.3 m under its template's lowest floor to 0.3 m under the floor above its highest. So the areas of two templates never overlap, and touch where one lies straight over the other: one who stands on a floor is in the area of that floor alone, and a sound goes from one to the other by the doorways, never through the floor.
- **The band under the next storey.** Where nothing lies straight over a template, what is from 2.7 m over its highest floor is in no area, and a sound from there goes straight. Nobody stands or listens there: a body's feet and eyes stay under it (`tests/rooms-over-rooms.test.ts`), and a torch or an arrow that flies through it makes no sound until it comes down.

### Until slice 19b (decision L)

The picture could not show what lies under a floor. So no two templates shared a cell on any storey, and none was placed higher where the camera would have had it hide a lower one. The camera looks from +x and +z: for each metre that something stands above a floor, it hides 0.83 m of that floor towards −x and 1.05 m towards −z. The kind of dungeon stated that as `hides`, which is gone with the rule.

## What it guarantees

- The same seed, kind and templates give the same dungeon on every engine: whole numbers, one seeded generator and no function whose last bits differ.
- No two templates share a cell of a storey. Boxes overlap by 5 cm or more where they meet, or a third box covers the whole of their contact, and the boxes of templates over one another stand 5 cm clear.
- The footprint is centred on the origin, the lowest floor lies at y = 0 and every coordinate is within the room schema's 100 m: a layout that would be wider than that is not made.
- No stair goes up towards +x or +z, for no template is turned or mirrored.
- The exit is reached only through the room before it.
- Every doorway is held by its walls and floor, is clear of every mark, and could have a door that every body can work from both sides (`apps/game/test/room-rules.ts`, asked of the seeds 0 to 999).
- With the templates of the catacombs, none of the seeds 0 to 999 needs the fallback.

`GENERATOR_VERSION` rises whenever the same input gives another dungeon. Two tests tell a change of the generator from a change of content:

- `packages/dungeon-gen/test/generate.test.ts` pins plans, and digests of whole rooms and plans, with templates of the package's own. A change of content does not trip it.
- `tests/dungeons.test.ts` holds one digest over the seeds 0 to 999 with the real templates and kind. Where it alone fails, content changed.

## What it does not guarantee

- **That a body gets everywhere.** Slice 14 asks the real path query.
- **That something lies under a raised floor.** A template on a storey above 0 is its own boxes and no more. The camera always looks down on it, so its underside is never seen, but past a +x or +z edge that no other template borders, there is nothing under it.

## Measurements

`tests/dungeons.test.ts` prints them:

    docker compose run --build --rm dev npx vitest run tests/dungeons.test.ts

Apple M5 Max, in the arm64 container, on 2026-12-26, with other work running:

| Over the seeds 0 to 999, with the templates of the crypt | |
|---|---|
| Time, without and under coverage, with the first eight templates | 0.9 s and 1.7 s |
| Attempts | 996 seeds took the first, four the second |
| Rooms | 8 to 10 |
| A template over another | 159 seeds, a room over a room in 143 |
| Span along x and along z, median and most | 56 and 120 m, 64 and 132 m |
| Solid boxes, those of pieces too, median and most | 450 and 619 |
| Pieces, median and most | 647 and 851 |

## When to look again

- The handmade rooms (step 6): more templates may need more attempts, or a passage before a side room.
- Loops that pass rooms of the main path let a run spare their fights. Measured for slice 20, that helps the player, who cannot win them all.
- A span that costs the path grid too much (slice 14).
