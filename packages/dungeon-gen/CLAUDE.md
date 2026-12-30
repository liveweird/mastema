# Rules for the generator

Read `packages/CLAUDE.md` too, and `tools/templates/CLAUDE.md` for the templates.

- Who stands in a dungeon is `fights` of its kind. `fill.ts` places them from a stream of chance of its own, drawn after the layout: a change of the table moves no layout. A side room draws one row of `fights.side`, which gives both its group and the worth of its treasure.
- `packages/dungeon-gen` takes templates in the order of their ids and sockets in the order of their places, and whatever draws on its chance goes in those orders. Raise `GENERATOR_VERSION` when the same input gives another dungeon, and write the new plans and digests into `packages/dungeon-gen/test/generate.test.ts` and `tests/dungeons.test.ts`. A change of a template or of a kind of dungeon changes the second one only.
- What lies on a floor to be taken is `finds` of the kind, and what its guards hold is `drops`. `finds.ts` draws both after the layout, each row of `finds` and all of `drops` from a stream of its own, so they move no layout, no group and no row before them. Every spawn takes two numbers of the drops, with a row or without.
- Which of the glows, shafts and cobwebs that templates state stand in a dungeon is `dressing` of the kind. `dress.ts` draws it after the layout, each of the three from a stream of its own, and puts it after all that the templates have. A glow counts only where no other template is within `dressing.clear` of it, on its storey or the one below, and a shaft only where no other template takes its cell on any storey.
- One template may lie over another. Their areas never overlap, and touch where one lies straight over the other: an area runs from 0.3 m under its template's lowest floor to 0.3 m under the floor above its highest (`emit.ts`).
- A doorway of a dungeon is what the join's −x or −z socket states. Which doorways have a door is `doors.into` of the kind: no chance is drawn.
- A web hangs only on a doorway of a loop that has no door, one on a loop at the most (`webs.ts`): a web on any other way, or a second one, could be the only way to somewhere.
