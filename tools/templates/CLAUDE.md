# Rules for the room templates

What holds for every room is in `content/CLAUDE.md`.

- `content/templates/` is built by `make templates`. Never edit it by hand: change `tools/templates/` and commit both.
- A room template (`content/templates/`) is never turned or mirrored: its walls on +x and +z are low. Its floor and outer walls reach 5 cm past its footprint, and what stands between them does not. `tests/templates.test.ts` holds this.
- A piece of a dungeon ends at 2.65 m over its floor or lower, but for the flights of a stair, which end at the next floor. The pieces of `?room=catacomb` that are higher never stand in a template.
- No box of a template reaches below −0.3 m or above `(rise + 1) × storey − 0.35`.
- A template holds no light without a shadow, at most one lit light and two unlit.
- A hall and a side room state fungus in `glows`, and the exit a rune. A dungeon draws which stand. A glow adds under 0.03 wherever a box of its template hides it, with the sockets open and plugged: where `tests/templates.test.ts` fails, move the glow, never the number. The entrance, passages and stairs have none.
- A room of one storey that has space states where a shaft of daylight may fall (`shafts`), 2 m or more from every wall, its light and its aim in one cell. The entrance has none: who stands in a shaft is seen from further off.
- A hall that has room for it states where a pyre may burn (`pyre`), in the place of its lit brazier. It burns within 0.9 m of its middle, so no mark lies there, the widest body gets round it, and nothing beside it leaves a lane from 0.6 m to 1.5 m wide. `tests/templates.test.ts` asks every rule of such a hall twice, with the brazier and with the pyre.
- A hall states two piles of things that burn (`piles`), one thing and two, a side room one, and no other part any. It stands as stores that somebody put down, by a wall, in a corner or by a pillar, some near a guard's post. `tests/piles.test.ts` holds where it may, and `tests/templates.test.ts` asks every rule of a template with each pile standing too: move the pile, never the number.
- A cobweb (`cobwebs`) hangs where two faces meet that stand whichever sockets are joined, and in no doorway or its lane.
- A web overhead (`spans`) hangs 2.15 m or more over its floor, both ends on stone that stands whichever sockets are joined, in no doorway or its lane, and 1 m or more to the side of a fire. Of a broken pier only its last half course is high enough.
- A side template has as many marks `find` as a kind of dungeon has rows of `finds`, or a full room drops a later row. A new one goes after the others, or finds move. Each is 1 m or more from the others, further than the hand's reach from `treasure`, and where no low wall hides it.
- A face of a template that looks towards +x, +z or up and can be seen is drawn. The rim of a floor over a drop has `floor-edge`.
- A wall over a wall, with no floor between them, stands 2 cm further into the room (`PROUD`, `tools/templates/walls.mjs`). With both faces in one plane, one who falls along them hangs in the air. `tests/two-storeys.test.ts` asks every rim, and `tests/dais.test.ts` whether both orcs reach whoever stands still.
- The mark `start` of `crypt-entrance` is placed so that no guard sees the torch from the first tick. A seed that fails is mended there or in the templates, never by asking fewer seeds.
