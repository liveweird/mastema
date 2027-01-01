# 14. What burns away leaves the world by a layer of its own

Date: 2027-01-01. Status: **accepted**, by the user's word: a barrel or a crate that has burnt out is a low heap that one can walk over, so burning it clears the way.

## Context

Until now nothing but a [door](0011-doors.md) left the world. A barrel or a crate stood there burnt for good, as solid as before. The boxes of a world are fixed when it is made, the path grids are built once and Jolt holds static bodies.

## Decision

A thing that leaves remains takes its boxes with it, as a door takes its own.

1. **No world holds them.** A kind states `remains`, the piece that is drawn once it is burnt, or `null`. Its boxes are no part of `boxes` of a setup: they are `solid` of its placement. `createSim` puts them into the world that it is given with the same `withDoors` as the doors, over a near grid of their own, and `remains.ts` takes them out on the tick on which a thing is burnt. So it is the same code over `FakeWorld` and over Jolt, and a restart on the same world and a replay need nothing. A run without such a thing gets the very world that was given.
2. **The path grids are built with every thing standing and never change.** So a route goes round the place for good. A brain walks over the remains only where it walks straight, to a place or past a waypoint of its way: `straight` of the paths asks the world as it is now.
3. **The heat is as it was worked out at the start**, as for a door.
4. **The remains are nothing to the rules.** They are drawn only. What was held up comes down on the same tick.

## Options that were not taken

- **Bodies of Jolt added and removed.** Two places would have to agree, and every world of the tests would need the same.
- **Path grids built again, or cells that open.** A grid of one radius is made once, in milliseconds and megabytes (ADR 0011). A route through a heap would save a guard a few steps, no more.
- **A heap with a low box.** A body steps over 0.3 m, but an arrow, a blow and sight would meet it.

## What it costs

The world is asked about its walls and about the things that stand, through a near grid that has only those. `check:cost` times dungeons with their piles, against the 1,000 µs of a tick.
