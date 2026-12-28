# Rules for the generator

Read `packages/CLAUDE.md` too, and `tools/templates/CLAUDE.md` for the templates.

- Who stands in a dungeon is `fights` of its kind. `fill.ts` places them from a stream of chance of its own, drawn after the layout: a change of the table moves no layout.
- `packages/dungeon-gen` takes templates in the order of their ids and sockets in the order of their places, and whatever draws on its chance goes in those orders. Raise `GENERATOR_VERSION` when the same input gives another dungeon, and write the new plans and digests into `packages/dungeon-gen/test/generate.test.ts` and `tests/dungeons.test.ts`. A change of a template or of a kind of dungeon changes the second one only.
- What lies on a floor to be taken is `finds` of the kind. `finds.ts` draws it after the layout, each row from a stream of its own, so it moves no layout, no group and no row before it.
- One template may lie over another. Their areas never overlap, and touch where one lies straight over the other: an area runs from 0.3 m under its template's lowest floor to 0.3 m under the floor above its highest (`emit.ts`).
- A doorway of a dungeon is what the join's −x or −z socket states. Which doorways have a door is `doors.into` of the kind: no chance is drawn.
