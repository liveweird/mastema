# M4, step 6: the handmade rooms and the camera's cut

The plan of slices 18 and 19 of `docs/milestones/m4.md`. Written on 2026-12-26 against master at d3f825a. It follows the form of `m4-doors.md`.

## 1. Context

### 1.1 The problem

`?dungeon=<seed>` is built from eight plain templates: grey boxes. The first playtest (2026-12-26) said "dungeons are a good start": stairs, doors and heights work. It left four flaws:

| Flaw                                                             | Answered by                                                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| The torch is the only light                                      | 18d: a lit brazier in each hall and in the exit room                                  |
| Nothing marks the exit                                           | 18d: the stair well of `?room=catacomb` at the mark `exit`. Its trigger is slice 20's |
| A neighbour's full wall towards the camera shows as a black slab | 19a: rule 2 of the cut                                                                |
| Past a rim there is black                                        | In part: 18d draws every rim. The void beyond the outer walls stays: BACKLOG          |

Decision L keeps the generator from laying a room over another, or a higher one towards the camera. It falls only when the cut works.

### 1.2 The outcome

- A dungeon is twelve handmade rooms, three passages and two stairs, from pieces, in the look of `?room=catacomb`.
- What hides the player's room is not drawn: the walls of neighbours towards the camera, and every floor above him that is in the way.
- Rooms may lie over rooms. `GENERATOR_VERSION` becomes 3.
- The simulation does not change. The light level, the paths, the senses and every rule are the same with the cut on and off.

### 1.3 Locked

- Decision 37: cells of 4 m, storeys of 3 m, templates never turned or mirrored, walls on +x and +z low, boxes 5 cm past the footprint.
- Decision 38: a stair goes down towards +x or +z.
- Decision K: treads of 0.125 m on 0.3 m, 24 treads and 7.2 m for a storey.
- Decision 26: the aim lies on the plane at the player's feet.
- Decision L: falls in slice 19b, not before.
- `assets/` stays under 20 MB. The tick stays under 1,000 µs. No threshold moves.
- `packages/sim` changes by one export. `RULES_VERSION` stays. No checkpoint of `e2e/fights/` and no hash of `apps/game/test/kept/` moves in step 6: if one does, stop.
- Slice 20 owns lights in earnest, fights, treasure, the exit's trigger and the brute. Slice 21 owns drawing by room and the frame time.

### 1.4 Measured for this plan

The generator, 1,000 seeds each, on copies in a container. The new templates had the footprints and sockets of section 4 and the plain floors of the test fixtures. So this says that the layouts work, not that the rooms can be walked.

| Templates              | Decision L | Fallbacks | Laid out at the first attempt | Seeds with a cell used on two storeys | Least used template (seeds) |
| ---------------------- | ---------- | --------- | ----------------------------- | ------------------------------------- | --------------------------- |
| The 8 plain            | holds      | 0         | 998                           | 0                                     | stair-x, 716                |
| The 8 plain            | fallen     | 0         | 998                           | 124                                   | not counted                 |
| + 7 of one storey      | holds      | 0         | 995                           | 0                                     | chapel, 497                 |
| + 7 of one storey      | fallen     | 0         | 995                           | 160                                   | chapel, 494                 |
| + gallery hall and pit | holds      | 0         | 992                           | 0                                     | pit, 233                    |
| + gallery hall and pit | fallen     | 0         | 994                           | 214                                   | chapel, 366                 |

A dungeon has 14 to 28 templates (median 20) and 8 to 10 rooms. With the two rooms of two storeys, four storeys are used in about 40 % of the seeds, against 13 % now.

The engine (PlayCanvas 2.25.0, read in the container):

- A mesh instance with `visible = false` casts no shadow (`scene/renderer/shadow-renderer.js:82`). So nothing that casts is ever hidden that way.
- The opacity dither works in the colour pass and the depth prepass, not in the shadow pass (`lit-shader.js:150`, `standard-material-options-builder.js:156`). A dithered thing keeps its whole shadow.
- At opacity 0 the dither discards every fragment (`opacity-dither.js`). So "cut" is the existing fade at a share of 0.

The camera: the eye stands 15.4 m over its target, and the highest thing a dungeon of four storeys can hold ends at 11.65 m. The eye is never inside a room.

## 2. Decisions

### 2.1 Questions for the user

Each has a default, the option marked as recommended. Work began on the defaults on 2026-12-26, before the user had answered. Only question 1 changes work that starts first.

**1. How high are the walls of a dungeon?**

- **Walls of one storey, 2.65 m (recommended).** New pieces, about 0.5 MB. The storey stays 3 m, so stairs, falls and the lattice stay. The arches and the 4 m piers of `?room=catacomb` stay out of dungeons.
- A storey of 4.5 m with the old pieces. Reopens decisions 37 and K: 36 treads and 10.8 m to a stair, 52 health for the fall of a storey.
- The old 4 m pieces on a 3 m storey. Then no room can lie over another, and decision L stays in half.

**2. When is the gallery of the player's own room cut?**

- **While he stands under it (recommended).** From the hall he sees the gallery and who stands on it.
- Whenever he is on the floor below it. Simpler, but a gallery is then never seen from below.

**3. Which lights burn before slice 20?**

- **One lit brazier in each hall and in the exit room. The entrance has an unlit one beside the start. Side rooms have unlit wall torches. Passages and stairs have none (recommended).** At most 7 lit casters in a whole dungeon besides the torch.
- Also a lit brazier in the entrance. Then 8 of 8 are used, and slice 20 has none to add before it measures "within sight".
- None lit: the player lights them all.

### 2.2 Decided from the code

| Decision                                                                                                          | Why                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No box of a template reaches below −0.3 m or above `(rise + 1) × storey − 0.35`                                   | Boxes of stacked templates then stay 5 cm apart wherever they lie. Boxes that only touch are loose pairs                                                           |
| New wall pieces, the old ones untouched                                                                           | `wall-a` ends at 4.05 m. `?room=catacomb` and `bay` are reference pictures                                                                                         |
| Low walls end at 1.0 m                                                                                            | `wall-low-b` and `-c` end at 1.2 m and break the rule of the low side                                                                                              |
| The opening of a doorway is 1.9 m                                                                                 | A wall's box is 2.1 m on a module of 2 m, as `wall-a` is. Decision 37's "middle 2 m" is the module. The brute needs 1.45 m                                         |
| A socket states its doorway                                                                                       | ADR 0010 and `m4-doors.md` section 6 ask for it. A plug of pieces is not one box                                                                                   |
| Templates are written by a tool, not by hand                                                                      | A room is over 1,000 lines of JSON. Walls, corners, plugs, doorways and slabs follow from the footprint and the sockets                                            |
| The first handmade set is the eight plain ones rebuilt: same cells, sockets, roles and marks, ids that sort alike | Every plan of every seed stays. A failing proof then points at the kit, not at a layout. `GENERATOR_VERSION` stays 2                                               |
| The plain templates are deleted in that commit                                                                    | A kind has no list of templates. Two sets cannot stand side by side: their wall bands differ                                                                       |
| The cut is the fade at a share of 0, never `visible`                                                              | Section 1.4                                                                                                                                                        |
| The cut goes by areas                                                                                             | `emit` writes an area for each placed template. So the picture needs no corner of a template in the plan, which `m4.md` left open. Slice 21 can use the same index |
| What is in the way is cut, not all that is higher                                                                 | A higher room away from the camera hides nothing and shows where a stair leads                                                                                     |
| The cut can come first                                                                                            | 19a works on today's plain dungeons and waits for nothing                                                                                                          |
| A pit is one storey deep                                                                                          | The walls of a storey line it and no box goes below −0.3 m. It is a room of two storeys with its sockets above                                                     |
| No fungus and no rune in a template                                                                               | A light without a shadow shines through a floor. Under a floor a fungus adds about 0.1, far over the 0.03 that is allowed                                          |
| No shaft and no pyre                                                                                              | The dust of a shaft ends at height 0 (`scene/lights.ts:171`), and a room may lie above                                                                             |
| No reference picture of a dungeon                                                                                 | Seed 1 changes in 18e, 19b and 19c. Dungeons are looked at in the gallery; browser tests hold facts                                                                |
| No bridge template                                                                                                | Not measured, and two rooms of two storeys are enough to judge. BACKLOG                                                                                            |

## 3. The design, stated once

### 3.1 A storey and its kit

A storey is 3 m. A wall of a storey is six courses (2.40 m, `COURSES` of `tools/assets/pieces/masonry.mjs`) and a coping, with a footing below the floor. The footing covers the rim of the floor from outside.

| Piece                                                                                                        | Box (x × y × z), from to                             | Slice |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | ----- |
| `storey-wall-a`, `-b`, `-c`                                                                                  | 2.1 × 2.95 × 1, −0.3 to 2.65                         | 18a   |
| `storey-loculus`: a wall with burial niches                                                                  | the same                                             | 18a   |
| `storey-corner`                                                                                              | 1.1 × 2.95 × 1.1                                     | 18a   |
| `storey-low-a`, `-b`                                                                                         | 2.1 × 1.3 × 1, −0.3 to 1.0                           | 18a   |
| `storey-low-corner`                                                                                          | 1.1 × 1.3 × 1.1                                      | 18a   |
| `stair-flight-1` to `-4`: six treads each, 0.75 m up on 1.8 m, 2.2 m wide, flight n begins at 0.75 × (n − 1) | six boxes, each solid to −0.3 and 5 cm over the next | 18a   |
| `floor-edge`: the rim of a floor that ends in the air, 3 cm proud                                            | none, `fades: true`                                  | 19c   |

Reused as they are: `pier-broken`, `pier-stump`, `pier-fallen`, `tomb`, `tomb-open`, `sarcophagus-a/b`, `bier`, `brazier`, `fire-basket`, `rubble-a/b`, `ledger-a/b/c`, `bones`, `skulls`, `cinders-a/b`, `floor-slab-a/b/c`, `stair-head`, `stair-down`, `door-leaf`. Not used in dungeons: every piece that ends above 2.65 m.

A flight has a cheek on both sides, so one piece serves the stair towards +x and, turned, the stair towards +z.

### 3.2 A template on the lattice

- The floor is one box of stone `none`, the footprint and 5 cm, from −0.3 to 0. Slabs lie on a grid of 2 m.
- A wall is 1 m thick. Its box lies from 0.05 m outside the border to 0.95 m inside. Modules stand every 2 m, at 2, 4, 6 m along a side. A corner block fills each corner.
- The module at the middle of a cell is its socket's plug. Out, it leaves 1.9 m.
- Full walls on −x and −z, low walls on +x and +z. The corner at +x, +z is low, the other three are full.
- A passage of one cell is 2.1 m wide inside. Every lane between things is 1.5 m or more.
- A stair's walls step with its treads. A full wall stands on the lowest tread beside its module. A low wall stands one tread above the lowest, so it is over 0.3 m above the highest and at most 1.125 m above the lowest. `PARAPET` of `tests/templates.test.ts` does not move.
- The camera sees only faces that look towards +x, +z or up. Each such face that can be seen is drawn: every floor by slabs, and under every floor that ends towards +x or +z a wall or a `floor-edge`. A face towards −x, −z or down needs nothing.
- No two drawn faces lie in one plane.

### 3.3 A socket states its doorway

A socket gets the key `doorway`: a box for a socket towards −x or −z, `null` for one towards +x or +z. The box is a `centre` and a `size`, as a room's doorway has them: it has no stone. `emit` writes that box, moved to the plan's place. In the kit it is 2.0 × 2.95 × 0.3 m, its middle 0.1 m inside the border, from −0.3 to 2.65: it overlaps the walls beside it and the floor by 5 cm, and reaches into both rooms.

### 3.4 The template tool

`tools/templates/` writes `content/templates/*.json`. `make templates` runs it in the container. It follows `tools/assets`: plain `.mjs`, a `.d.mts` for what a test imports, the same bytes on every run, no chance. A variant of a wall or a slab follows from its place.

A room's description holds only what is its own: id, kind, roles, cells, rise, sockets, modules that differ, extra boxes, things, lights and marks on a grid of 0.5 m. The tool derives the floor, the corners, the walls, the plugs, the doorways, the slabs, and for a stair the stepped walls and the fills.

The tool writes compact JSON and passes it through Prettier with the repository's settings. A test compares the files with what the tool gives. `content/templates/` is never edited by hand.

### 3.5 The cut

**A thing** is what is drawn as one and fades as one. Today those are stone walls, pieces with `fades` and doors (`Fadeable`, `render/wall-fade.ts`). Now every stone box, every piece, every door and every light's look is a thing. Each knows, from when the room is built:

- its boxes, or its drawn bounds where it has none;
- **its floor**: the highest top of a solid box under its middle that is no more than 0.35 m above its lowest point. A wall with a footing, a slab and a tomb on one floor all have that floor's height;
- **its area**: the area that holds its middle, by the rule of `areaAt` (`packages/sim/src/sound.ts:102`), or none.

**Above him**: a thing stands above someone when its floor is `cut.above` (2.3 m) or more over his feet.

**In the way**: the camera hides `x = (eye.x + lookAhead) / eye.y` = 0.83 m and `z` = 1.05 m of floor for each metre of height. A box with its top `h` over the player's feet hides the rectangle from `min.x − x × h` to `max.x` and from `min.z − z × h` to `max.z`. It is in the way when that rectangle meets the inside of his area: its bounds less `cut.inset` (1 m) on each side.

Three rules. A thing is drawn at the lowest share that any gives it. It goes there in `wallFade.duration`, by ticks.

| Rule                                    | A thing goes to          | While                                                                                                                             |
| --------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 1. It hides someone (as now)            | `wallFade.opacity`, 0.05 | `hides()` says so for the player or a living enemy the view calls `live`. Only stone walls, pieces with `fades` and doors, as now |
| 2a. Its area is above and in the way    | 0                        | It is of another area, it stands above the player, and that area's bounds are in the way                                          |
| 2b. It is a neighbour's wall in the way | `wallFade.opacity`       | It is of another area, it does not stand above him, it is no door, and its own box is in the way                                  |
| 3. It is over his head                  | 0                        | It is of his own area and stands above him, and some such thing of his area lies over his place                                   |

- Rules 2 and 3 go by the player alone.
- Rule 2a takes a whole storey of a room, so that no room is left half drawn.
- A door fades only by rule 1. It stays whole in a faded wall.
- A room without areas has rule 1 and rule 3 only.
- A look that is cut gets no flame, no embers and no dust. Its light burns on.
- Characters, rings, markings and arrows are drawn as the player's view says.
- Shadow boxes, lights, the world and the simulation are not touched.
- The switch is `cut` (`off=cut`). A picture for measuring cuts nothing, as it fades nothing.
- The fog's base follows the camera's target, so that a higher storey is as hazy as the lowest.

### 3.6 Once a floor lies over the player

| Part                         | What happens                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The picture                  | Rule 3 cuts his area's upper storey once his middle is under it. The camera would hide his head 0.6 m in and all of him 1.8 m in      |
| Shadows                      | The same. Shadow boxes stay enabled, and a dithered stone box casts in full. The floor under a cut gallery is as dark as before       |
| The light level              | The same. The simulation works it out from boxes and never learns of the cut                                                          |
| `hides` of the kind          | Gone with decision L (19b). The slopes come from the camera, in one function                                                          |
| The wall fade                | The same test, in three dimensions as it is. A wall of the storey above that hides him fades                                          |
| The aim                      | On the plane at his feet, as decided. A place on another floor is missed by 0.67 m (x) and 0.88 m (z) for each metre of height. Known |
| Enemies                      | As the view says. One on a cut floor stands in the air. He is rarely `live`, for the floor blocks sight                               |
| Sound, paths, senses, brains | Not touched. The areas of stacked rooms must not overlap: 19b                                                                         |

### 3.7 Lights in step 6

- A template holds at most one lit light and at most two unlit ones. All cast shadows.
- A hall and the exit room have a lit brazier. The entrance has an unlit brazier. Side rooms have one or two unlit wall torches at 1.9 m.
- A brazier has a box under its fire, or bodies walk through it.
- A dungeon then has at most 7 lit casters besides the torch: `tests/dungeons.test.ts` counts them over 1,000 seeds. Slice 20h replaced the count with "within sight" ([look](../design/look.md#shadows)).
- Unlit lights that the player lights can pass 8 near him. That is as in `?room=catacomb`, and slice 20's to measure.

## 4. The rooms

Sockets are given as side and cell; `/1` means storey 1. Walls and slabs are left out of "Pieces".

| Template         | Kind, role     | Cells | Storeys | Sockets                      | In a fight                                                                                                                                                        | Pieces                                                                         | Light                          |
| ---------------- | -------------- | ----- | ------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------ |
| `crypt-entrance` | room, entrance | 2×2   | 1       | −x0 +x1 −z1 +z0              | Open floor, two broken piers as first cover                                                                                                                       | `pier-broken` ×2, `ledger`, `bones`                                            | Brazier unlit, 1 torch unlit   |
| `crypt-hall`     | room, hall     | 3×3   | 1       | −x1 +x1 −z1 +z1              | Four piers round the fire: a ring to circle, sight broken for archers, dark corners                                                                               | `pier-stump` ×2, `pier-broken` ×2, `rubble-a`                                  | Brazier lit                    |
| `crypt-chamber`  | room, hall     | 3×2   | 1       | −x0 +x1 −z2 +z0              | A row of sarcophagi across the middle: bodies go round, arrows fly over                                                                                           | `sarcophagus-a/b` ×3, `ledger` ×2                                              | Brazier lit at one end         |
| `crypt-side`     | room, side     | 2×2   | 1       | −x0 +x0 −z0 +z0              | A tomb in the middle, the treasure behind: two ways round, a place to be caught                                                                                   | `tomb`, `bier`, `skulls`                                                       | 1 torch unlit                  |
| `crypt-exit`     | room, exit     | 3×3   | 1       | −x1 +x1 −z1 +z1              | 6 m of free floor for the brute of slice 20                                                                                                                       | `stair-head` and `stair-down` as `catacomb.json` places them, `pier-broken` ×2 | Brazier lit by the well        |
| `crypt-crossing` | passage        | 1×1   | 1       | all four                     | 2.1 m wide: one at a time, no group surrounds                                                                                                                     | none                                                                           | none                           |
| `crypt-stair-x`  | stair          | 3×1   | 2       | −x0/1 +x0                    | 24 treads between walls: no room to dodge, and ten treads up is out of a blow's height                                                                            | `stair-flight-1..4`                                                            | none                           |
| `crypt-stair-z`  | stair          | 1×3   | 2       | −z0/1 +z0                    | The same                                                                                                                                                          | the same, turned                                                               | none                           |
| `ossuary`        | room, side     | 2×3   | 1       | −x2 +x2 +z0 +z1              | An aisle of 1.5 m between biers to the treasure: one way in and out                                                                                               | `storey-loculus`, `bier` ×2, `bones`, `skulls`                                 | 1 torch unlit                  |
| `nave`           | room, hall     | 4×3   | 1       | −x1 +x1 −z1 −z2 +z1 +z2      | Two rows of piers: 14 m of clear sight down the middle, cover along the aisles                                                                                    | `pier-broken` ×4, `pier-stump` ×2, `pier-fallen`, `rubble-a`, `ledger` ×2                               | Brazier lit beside a stump                    |
| `chapel`         | room, hall     | 3×3   | 2       | +x1 −z2 +z2                  | A dais of 0.75 m with six treads: the higher ground and one easy way onto it                                                                                      | A dais that is a box of stone, `stair-flight-1`, `tomb`, `ledger`                                             | Brazier lit on the dais, before the tomb     |
| `collapse`       | room, hall     | 3×2   | 1       | −x1 +x0 −z0 +z2              | Rubble and fallen piers break every straight line; low cover that arrows clear                                                                                    | `rubble-a` ×3, `rubble-b` ×2, `pier-fallen` ×2, `pier-stump`                   | Brazier lit against the wall at −x, 1.5 m from the corner        |
| `vault`          | room, side     | 3×1   | 1       | +x0 −z2 +z2                  | 12 m long, 2.1 m wide: a fight in a line, nobody gets round                                                                                                       | `storey-loculus`, `skulls`, `bones`. Nothing solid on the floor                | 1 torch unlit                  |
| `corridor-x`     | passage        | 2×1   | 1       | −x0 +x0 −z0 +z1              | A passage with a door in each side: struck from the side                                                                                                          | none                                                                           | none                           |
| `corridor-z`     | passage        | 1×2   | 1       | −z0 +z0 −x0 +x1              | The same                                                                                                                                                          | none                                                                           | none                           |
| `gallery-hall`   | room, hall     | 4×3   | 2       | +x1 +z2 +z3 −z2, −z1/1 −x0/1 | A gallery 3 m up along −x and −z with an open rim, a stair of 24 treads: archers above, dark below it, 30 health for the fall                                     | `storey-corner` as piers, `floor-edge`, `stair-flight-1..4`                    | Brazier lit in the hall        |
| `charnel-pit`    | room, hall     | 4×3   | 2       | −x1/1 −z2/1 +x0/1 +z0/1      | The floor of storey 1 round a pit of about 6 by 8 m, 3 m deep, lanes of 2 m, a stair out: a dodge by the rim costs 30 and the climb, and no brain follows over it | `floor-edge`, `stair-flight-1..4`, `bones`, `skulls`                           | Brazier lit at the rim         |

Built by 18e as above. Every corner cell of `collapse` has a doorway, so its fire is not in a corner. The fire of `chapel` is right before the tomb, and the room takes two storeys (see "As built" in `m4.md`).

Twelve rooms, three passages, two stairs. Every room has one `middle`, the entrance `start`, the exit `exit`, each side room `treasure`, and `post` marks for slice 20. Every mark stands on a floor clear of things.

## 5. Slices

```
18a pieces ───────────┐
18b sockets ──────────┼─> 18d tool and eight rooms ─> 18e seven more ─┐
18c looks at height ──┘                                               ├─> 19c two storeys
19a the cut ──────────────────────────────> 19b decision L falls ─────┘
```

- 18a, 18b, 18c and 19a run side by side. They share only lines added to `CLAUDE.md`, `docs/glossary.md`, `apps/game/src/content.ts` and `contracts/schema-of.json`.
- 18d, 18e, 19b and 19c run one after another. Each records the digest of `tests/dungeons.test.ts:188` again.
- 19b needs 19a and 18d.
- One slice is one commit and one run of `implementer`. Gates go to `gate-runner`, the diff to `reviewer` before the commit. The main session commits.
- Each slice adds its terms to the glossary, its rules to `CLAUDE.md`, and an "As built" note to `m4.md`.

### 18a. The pieces of a storey

**Files.** `tools/assets/pieces/` (a new `storey.mjs`, `index.mjs`), `content/pieces/storey-*.json`, `content/pieces/stair-flight-*.json`, `assets/pieces/`, `apps/game/src/content.ts`, `docs/design/look.md`.

**Do.** Build the twelve pieces of section 3.1. Write their boxes by hand. Run `make assets` and commit both.

**Port.** `ruin(seed, stands)` of `tools/assets/pieces/walls.mjs` builds a wall of any number of courses: six for a wall, two for a low one. `wallCourses` and `COURSES` of `masonry.mjs` give the stones and the seams. `content/pieces/wall-a.json` gives the plan of the box. `door-leaf` and `stair-head` show a footing below the floor.

**Tests first.** A test in `tests/`: every storey wall ends at 2.65 m and begins at −0.3 m, every low one ends at 1.0 m; two modules 2 m apart overlap by 5 cm; a stair of the four flights is 24 treads of 0.125 m on 0.3 m and `tooSteep` (`apps/game/test/shape-rules.ts`) finds nothing in it. `tests/pieces-fit.test.ts` holds each model to its boxes and to 5,000 triangles by itself.

**Verify.** `make check`. `make gallery` with a shot that stands `storey-wall-a` beside `wall-a`. `du` of `assets/`: about 16.2 MB (an estimate).

**Could go wrong.** A flight passes 5,000 triangles: draw its cheeks with fewer stones. The walls look squat: that is question 1, so show the shot before 18d begins.

**Not here.** No template, no `floor-edge`, no change to an old piece.

### 18b. A socket states its doorway

**Files.** `contracts/schemas/template.schema.json`, `contracts/src/generated/`, `packages/dungeon-gen/src/emit.ts` (`doorwayOf`), `packages/dungeon-gen/test/fixtures.ts` (`template`), `packages/dungeon-gen/test/generate.test.ts`, `content/templates/plain-*.json`, `tests/templates.test.ts`, `contracts/test/content.test.ts` (the problems of the invalid template), ADR 0010.

**Do.** Add `doorway` to a socket, with units and bounds in the schema. `make contracts`. Give each plain socket towards −x or −z the box of its plug, each other `null`. `doorwayOf` reads the key and no longer the plug.

**Tests first.** Every socket towards −x or −z states a doorway and every other none. The doorway of a join is what its −x or −z socket states, moved to the plan's place. The rule "the plug is one box and no piece" goes.

**Verify.** `make check`. The digest `4eba52015ebefbfc` and every pinned plan do not move: that is the proof that no dungeon changed. `GENERATOR_VERSION` stays 2.

**Could go wrong.** The digest moves: a doorway differs from its plug. Stop and compare the two rooms.

**Not here.** No new template, no change to `board.ts`.

### 18c. Light looks stand at any height

**Files.** `apps/game/src/scene/light-looks.ts` (near lines 133, 437, 506, 533), `apps/game/src/scene/wall.ts:32` (`groundAt` begins at 0), `apps/game/test/light-looks.test.ts`, `apps/game/test/wall-torch.test.ts`.

**Do.** Every look asks `groundAt` for the floor under it. None assumes height 0.

**Tests first.** A room lifted by 6 m has the same looks, 6 m higher, for every mount: the stand of a torch is as long, a wall torch finds its wall, a brazier stands on its floor.

**Verify.** `make check`, `make e2e`. No reference picture moves: every such room has its floor at 0.

**Not here.** The dust of a shaft (`scene/lights.ts:171`) stays: no shaft before slice 20.

### 19a. The cut

**Files.** `apps/game/src/render/cut.ts` (new, pure), `render/wall-fade.ts`, `render/camera.ts`, `render/frame.ts:219`, `scene/room.ts`, `scene/boxes.ts`, `scene/pieces.ts`, `scene/doors.ts`, `scene/lights.ts`, the place where flames and specks are added, `boot.ts` (lines 113 to 128, 290 to 298, 377), `debug/picture.ts`, `debug/shots.ts`, `packages/sim/src/sound.ts`, `packages/sim/src/index.ts`, `content/feel/standard.json:44`, `contracts/schemas/feel.schema.json:167`, `content/rooms/cut.json`, `apps/game/src/content.ts`, `apps/game/test/content-invariants.test.ts` (`STOOD`), `e2e/cut.spec.ts`, ADR 0007, a new ADR for the cut (0012 is the next free number).

**Do.**

1. Export the rule of `areaAt` from the simulation. `createSound` keeps using it. Write no second rule.
2. Make every stone box, piece, door and look a thing with its floor and its area (section 3.5). `buildRoom` returns them where it returns `walls` now.
3. Write the three rules as a pure function that fills an array of shares that the caller owns. It allocates nothing.
4. `createWallFade` takes a share to go to for each thing, no longer hidden or not.
5. One function in `render/camera.ts` gives the two slopes from `eye` and `lookAhead`.
6. A look at a share of 0 adds no flame and no specks.
7. The fog's base follows the camera's target.
8. Add the switch `cut`, its row in ADR 0007, and `cut` to the feel with `above` 2.3 and `inset` 1.
9. Build `?room=cut` of plain stone, with the atmosphere `plain`: a hall with a hollow gallery along −x that a stair reaches, and a second area towards +x behind a full wall with a door, with a gallery of its own. It is the first room with a floor over a floor that is walked on.

**Port.** `hides` and the fade by ticks of `render/wall-fade.ts`. `dithered` of `scene/boxes.ts` and `fadeParts` of `scene/pieces.ts`. `e2e/camera.spec.ts:84` (a faded thing leaves its shadow), `:161` (a picture by its tick alone), `:228` (nothing fades in a picture for measuring).

**Tests first.** `apps/game/test/cut.test.ts`, with things made in the test:

- a thing above him in an area towards +x or +z is cut, and the same thing towards −x or −z is not;
- a whole storey goes at once: one thing in the way takes its fellows with it;
- a neighbour's wall towards the camera fades, its door does not, its tomb does not;
- his own gallery is whole from the hall and cut from under it;
- a wall with a footing, a slab and a tomb on a gallery have one floor;
- going down a stair, the storey above turns "above him" at one height, not thing by thing;
- a room without areas has rule 3 and no rule 2;
- a step allocates nothing.

`e2e/cut.spec.ts`, without fog, bloom and occlusion: under the gallery his helmet shows and with `off=cut` it does not; a patch of floor in the gallery's shadow is as dark both ways; the neighbour's wall is faded from the middle of the hall; a picture goes by its tick alone; `calibration=1` cuts nothing.

Break rule 2a once and see its test fail.

**Verify.** `make check`, `make e2e`. No checkpoint of `e2e/fights/` moves. By hand: `?dungeon=1`, where the black slabs are gone; `?room=cut`; `?room=catacomb` and `?room=fade` as before; each also with `off=cut`.

**Could go wrong.**

| Risk                                                                          | Fallback                                                                                                   |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| About 1,000 things are asked every tick                                       | Skip things further from the eye than `farClip` before any test. Say the measured time in the pull request |
| He wavers on the border of two areas and the sets flicker                     | His area changes only once he is 0.3 m past the border                                                     |
| The first floor over a walked floor shows a fault of the paths or the footing | Stop and report. A mend of the rules raises `RULES_VERSION` and is its own slice                           |
| `heightBase` set every frame needs `frame.update()`, which allocates          | Set it only when his floor changes by a metre or more                                                      |
| The test room is slow on SwiftShader                                          | Pass `off=soft` where the test is not about shadows                                                        |

**Not here.** No change to the generator. No drawing by room (slice 21). The aim stays.

### 18d. The template tool and the eight rooms rebuilt

**Files.** `tools/templates/` (new), `Makefile` (target `templates`), `content/templates/crypt-*.json`, the eight `plain-*.json` (deleted), `apps/game/src/content.ts:136` and `:344`, `tests/templates.test.ts`, `tests/templates-built.test.ts` (new), `tests/dungeons.test.ts`, `contracts/test/content.test.ts`, `e2e/dungeon.spec.ts`, `docs/design/look.md`, `m4.md`.

**Do.** Write the tool (section 3.4). Describe the first eight templates of section 4 with the cells, sockets, roles and marks of the plain ones. Build them, delete the plain ones, record the digest.

**Tests first.** In `tests/templates.test.ts`:

- no box below −0.3 m or above `(rise + 1) × storey − 0.35`;
- `BAND` becomes 1, with the corners allowed, and `DOORWAY` 1.9;
- the floor beside a wall is found by the ground, not by `stone === 'floor'`;
- every read of `template.boxes` becomes `boxesOf(template, PIECES)`;
- the ids in `PARAPETS` and in the test of the crossing;
- the stair's rule of its foot is asked of the treads of its flights;
- no template has a light without a shadow, more than one lit light, or more than two unlit.

`tests/templates-built.test.ts`: the files are what the tool gives. `tests/dungeons.test.ts`: at most 7 lit casters in each of 1,000 dungeons.

**Verify.** `make templates`, `make check`, `make check-dungeons`, `make e2e`, `make gallery`, `make difficulty`. The pinned plans keep all but their ids. The Warrior of seed 1 still starts at (16, 6, −38), so the shots of `debug/shots.ts:280` hold. By hand: `?dungeon=1`, `2` and `3`, a walk from the start to the exit.

**Could go wrong.**

| Risk                                                                                                                  | Fallback                                                                          |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| The proof passes its limit of time (`LIMIT`, `tests/proof/prove.ts`): a dungeon has about 550 boxes now (an estimate) | Never raise it. Measure ten seeds first and report                                |
| The test of every pair of templates gets slow                                                                         | Ask the near grid instead of all boxes                                            |
| A stepped wall of a stair leaves a tread that a body can step off                                                     | The walk test of the largest body shows it. Set that module one tread higher      |
| The stair well of the exit invites a walk onto drawn steps                                                            | Leave it for slice 20, which puts the exit's trigger there, and say so in `m4.md` |
| A dungeon starts slowly: more boxes for Jolt and for the path grid                                                    | Measure the start of seed 1 and report. Slice 21 has the frame                    |

**Not here.** No new footprint, so no plan changes. No fungus, rune, shaft or pyre.

### 18e. Seven more templates of one storey

**Files.** `tools/templates/` (seven descriptions), `content/templates/`, `apps/game/src/content.ts`, `tests/dungeons.test.ts`, `e2e/dungeon.spec.ts`, `apps/game/src/debug/shots.ts`, `apps/game/test/dungeon*.test.ts`, `apps/game/test/content-invariants.test.ts`.

**Do.** `ossuary`, `nave`, `chapel`, `collapse`, `vault`, `corridor-x`, `corridor-z`, with the footprints and sockets of section 4: those were measured.

**Tests first.** `tests/templates.test.ts` asks every template by itself. In `tests/dungeons.test.ts` every template is used in some of 1,000 seeds. The heights at which the chapel and the collapse are stood on.

**Verify.** As 18d. `GENERATOR_VERSION` stays 2: the templates are input. Seed 1 is another dungeon now, so its start in `e2e/dungeon.spec.ts` and the shots are found again.

**Could go wrong.** A room is used too rarely: give it a socket on a third side. A lane is under 1.5 m: the proof names the seed.

### 19b. Decision L falls

**Files.** `packages/dungeon-gen/src/board.ts`, `emit.ts` (`areaOf`), `generate.ts` (the version), `packages/dungeon-gen/test/` (`generate.test.ts`, `rules.test.ts`, `fixtures.ts`), `contracts/schemas/dungeon.schema.json`, `content/dungeons/catacombs.json`, `tests/dungeons.test.ts` (lines 95 to 170 and 188), `tests/templates.test.ts`, ADR 0010, `m4.md` (decisions L and 38), `CLAUDE.md`.

**Do.**

1. `Board` keys a cell by x, z and storey. A template takes its cells on every storey from its own to its own plus `rise`: in the test of `fits` (near line 117), in `add` (138) and in `restore` (212).
2. `#blocksSight`, `#behind` and the key `hides` of a kind go, from the schema, the content, the fixtures and the tests. `LOW` stays as a number of `tests/templates.test.ts`.
3. `areaOf` gives an area from −0.3 to `(rise + 1) × storey − 0.3`, so that stacked areas touch and do not overlap.
4. `GENERATOR_VERSION` becomes 3. Record the plans and digests of both tests.

**Tests first.** Two templates share no cell on a storey, and one of two storeys takes both. Some of 1,000 seeds lay a room over another (160 expected, more than 100 asked). The test of every pair of templates also sets one over the other at every shift: no loose pair and nothing that touches. The rules of areas hold for stacked rooms. The test "puts nothing higher where the camera would hide" goes.

**Verify.** `make check`, `make check-dungeons`, `make e2e`, `make difficulty`. By hand: a seed with a room over the way, found from the test's statistics; walk under it and beside it.

**Could go wrong.** A place between two storeys, at 2.7 to 3.0 m, is in no area now: a torch in flight can be there. See what `soundDistance` does with it before the change; if it differs, stop. A flame or an enemy hangs in the air over a cut room: section 9.

### 19c. The rooms of two storeys

**Files.** `tools/assets/pieces/` and `content/pieces/floor-edge.json`, `assets/pieces/`, `tools/templates/`, `content/templates/gallery-hall.json` and `charnel-pit.json`, `apps/game/src/content.ts`, `tests/templates.test.ts`, `tests/dungeons.test.ts`, `e2e/cut.spec.ts`, `apps/game/src/debug/shots.ts`.

**Do.** Teach the tool a second floor: a floor of 0.4 m that overlaps the wall under it, walls on it, a `floor-edge` at every rim, a wall under every floor that ends towards +x or +z. Describe the two rooms.

**Tests first.** A room may have a rise of 1. Its low side is low against the floor beside it, on each storey. The largest body walks from every socket to every other and to every mark, over the inner stair. Both rooms are used in some of 1,000 seeds. A browser test on a seed with a gallery hall: under the gallery the Warrior shows, and its shadow stays.

**Verify.** As 18d. By hand: fall from the gallery and into the pit, climb out, stand under the gallery, look at the pit from each side.

**Could go wrong.** The rim of the pit hides him: `floor-edge` has `fades`, so rule 1 takes it. A slit under a gallery is not seen by `slitsOf`, which takes the highest top over a place: add the rule for each height.

Built. What differs from the plan is under "As built" of step 19 in [m4.md](m4.md).

## 6. Starting numbers

| Number                                     | Value                                | Home                                     |
| ------------------------------------------ | ------------------------------------ | ---------------------------------------- |
| Top of a storey's wall                     | 2.65 m                               | `content/pieces/`                        |
| Top of a low wall                          | 1.0 m                                | `content/pieces/`                        |
| Lowest and highest box of a template       | −0.3 m, `(rise + 1) × storey − 0.35` | `tests/templates.test.ts`                |
| Wall band, opening of a doorway            | 1 m, 1.9 m                           | `tests/templates.test.ts`                |
| A doorway's box                            | 2.0 × 2.95 × 0.3 m, 0.1 m inside     | the template tool                        |
| `cut.above`, `cut.inset`                   | 2.3 m, 1 m                           | `content/feel/standard.json`             |
| Share of a cut thing, of a faded one       | 0, `wallFade.opacity`                | the first is the rule, the second as now |
| Lit casters in a dungeon besides the torch | at most 7                            | `tests/dungeons.test.ts`                 |
| `assets/`                                  | 15.7, then about 16.2 MB             | limit 20                                 |
| `GENERATOR_VERSION`                        | 2, then 3 in 19b                     | `generate.ts:19`                         |

## 7. Verification

**Gates, before each commit.** `make check`. For a slice that changes `content/`: `make difficulty`, with its lines in the pull request; the duel's line stays as master has it. After 18a and 19c: `make assets` gives the same bytes. After 18b and 19a: `make contracts` changes nothing more. After 18d: `make templates` changes nothing more.

**By hand.** `make gallery` after every slice that changes the look. `make dev`, then `?dungeon=1` to `5`, `?room=cut`, `?room=catacomb`, `?room=bay`, each also with `off=cut`.

**Done means.**

- `?dungeon=<seed>` shows no plain grey box.
- From the middle of any room its whole floor is seen, but for what its own things hide.
- Under a gallery and under a room the Warrior is seen, and the floor there is as dark as with `off=cut`.
- Some dungeons have rooms over rooms, and the proof of 1,000 seeds passes.
- No kept fight, no kept hash and no reference picture of an old room has moved.
- The user has answered the three questions or let the defaults stand.

## 8. Risks

| Risk                                                                | Where         | Answer                                                                  |
| ------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------- |
| The lower walls are not the look that was asked for                 | 18a           | Question 1, with a shot before 18d                                      |
| The proof or the start of a dungeon gets slow                       | 18d           | Measure first. No limit is raised                                       |
| The frame time of a dungeon of 650 pieces (an estimate)             | 18d on        | Slice 21 measures. The engine culls by the frustum                      |
| A fault of the rules under a floor                                  | 19a, 19c      | The test room of 19a finds it before any template does. Stop and report |
| More than 8 lit casters within sight once the player lights torches | 18d           | As in `?room=catacomb`. Slice 20                                        |
| Every later slice moves seed 1                                      | 18e, 19b, 19c | No reference picture of a dungeon. Browser tests hold facts             |

## 9. To look at again

Left by earlier slices "for step 6", and not done here:

| Left over                                                              | Now                                                |
| ---------------------------------------------------------------------- | -------------------------------------------------- |
| Markings lie level and cut into treads or hang over rims (decision 20) | Judge on the stairs of 18d. BACKLOG                |
| The picture shows the stagger's pose for a fall                        | The gallery and the pit make falls common. BACKLOG |
| The sight cone lies over rims                                          | BACKLOG                                            |
| A wall of a dark room far off catches the torch and seems to float     | Slice 21                                           |
| The dust of a shaft ends at height 0                                   | Slice 20                                           |

From this plan: the look of walls of 2.65 m; a door whole in a faded wall; the height `cut.above` on a stair; an enemy or a lying torch on a cut floor; the 5 % stipple of a neighbour's wall; the pit's depth of one storey.

## 10. Glossary, CLAUDE.md, BACKLOG

**Glossary.** Kit of a storey. Flight. Thing. Floor of a thing. Above him. In the way. Cut. Template tool.

**CLAUDE.md**, each with its slice:

- 18a: A piece of a dungeon ends at 2.65 m over its floor or lower. The pieces of `?room=catacomb` that are higher never stand in a template.
- 18b: A doorway of a dungeon is what the join's −x or −z socket states. (Replaces the line about the plug.)
- 18d: `content/templates/` is built by `make templates`. Never edit it by hand: change `tools/templates/` and commit both.
- 18d: No box of a template reaches below −0.3 m or above `(rise + 1) × storey − 0.35`.
- 18d: A template holds no light without a shadow, at most one lit light and two unlit.
- 18d: A face of a template that looks towards +x, +z or up and can be seen is drawn.
- 19a: What is not drawn for being in the way is decided in `render/cut.ts`, by the player's area and feet alone. It is drawn at a share of 0 through the fade and never by `visible`: its shadow stays.
- 19a: Every stone box, piece, door and look of a room is a thing with its floor and its area. A new kind of drawn thing joins them.
- 19a: The slopes of what the camera hides come from one function of `render/camera.ts`.
- 19b: The line about `hides` of a kind goes.

**BACKLOG**, all `[new]`:

- Rock beyond the outer walls of a dungeon, so that past a rim there is no black.
- Markings that follow treads and rims.
- A picture of a fall.
- The sight cone at a rim.
- A bridge: a passage over a passage.
- Fungus and runes in dungeons: a rule for lights without shadows under and over a floor.
- An enemy on a cut floor is drawn in the air.
- Aiming at a place on another floor.

## 11. Not checked

- No gate was run: not `make check`, `make e2e`, `make difficulty` or the proof.
- The room list was run through the generator only as footprints and sockets. No room was built, walked or drawn.
- The sizes and triangle counts of the new pieces, the pieces and boxes of a dungeon, and the cost of the cut in a tick are estimates.
- Whether `fog.heightBase` can change every frame without `frame.update()`.
- Where flames and specks are added for a light, and whether a look can be told apart there.
- How the existing rooms give a brazier its box: `catacomb.json` states the light with the mount `none` and no piece.
- Whether `emit` has to move a light's `towards`.
- Whether the shape rules let a gallery be that nobody can reach, which the test room of 19a may need.
- What `soundDistance` does with a place that is in no area.
- Whether the sight cone, the blind marking and the placing follow the player's height; whether `awareness()` asks for height.
- `apps/game/src/hud/`, `render/beam.ts`, `render/characters/lift.ts`, `flight.ts` and `docs/roadmap.md` were not read.
- Whether the debug panel can save a template, which the test of 18d would then refuse.
- The line numbers of `board.ts` are within two lines.
- PR #86 landed while this was written. It changed fights' content and the kept fights only; its effect on the duel's line was not measured.
