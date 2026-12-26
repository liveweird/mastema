# 9. Height: bodies stand on boxes, and our own arithmetic says which

Date: 2026-12-26. Status: **accepted** ([M4](../milestones/m4.md), decisions 7 to 18). The user chose the defaults of its decisions F to K the same day. Walking that stops at an edge and a dodge that carries over it (decision C) are **on trial** in `?room=heights`.

Built so far: the ground question, bodies that follow the floor, edges and falls (decisions 1 to 11 below, `?room=heights`). Every pit of `heights` has a way out (12). Blows, hands, torches, arrows, fires and posts go by height too (decisions 19 to 25 of [M4](../milestones/m4.md), written down in [combat](../design/combat.md#height), [light](../design/light.md) and [senses](../design/senses.md)). Paths and brains come with slices 10 and 11.

## Context

M4 wants stairs, galleries, pits and ledges. Today nothing changes a height: the floor of every room has its top at 0, the sweep passes a box whose top is no more than a step (0.3 m) above the feet, and the movement changes x and z only. The world is upright boxes ([ADR 0004](0004-physics-engine.md)). Every answer must be the same in tests, in the game and in a replay.

## Options

Who says what is underfoot:

1. **Plain arithmetic in `packages/sim`,** over the near grid, as the sweep is. The game and the tests share it, and it replays.
2. **Jolt,** by a ray or a shape cast down. Its boxes are 1 mm smaller than the plain world's, its shape cast froze bodies (ADR 0004), and the tests would need a fake that agrees with it.

What carries a body:

1. **What is under its middle.** It keeps its height until the middle is over something else.
2. **What is under its whole disc.** Stairs could then be steeper. But a body would rise when it brushes a fire basket, and stand in the air a radius beyond every edge.

What a stair is made of:

1. **A row of boxes,** 12.5 cm on 30 cm. A storey of 3 m takes 7.2 m of stair.
2. **Steeper boxes,** 25 cm on 30 cm as the pieces draw them today. No body could climb them by its middle: the disc meets the second riser first.
3. **Slopes.** Slanted faces need new code, or Jolt again (ADR 0004).

What may be stood on:

1. **Every box,** so long as its top is within a step. Rubble becomes ground instead of being walked through.
2. **Only boxes marked as ground:** a new key on every box of every room and piece.

A dodge across a narrow pit:

1. **A fall goes straight down.** A dodge that clears a pit would be a jump.
2. **The dodge carries on in the air,** and pits up to about 2 m can be cleared.

A low ledge:

1. **Every edge deeper than a step stops a walk.** Off a ledge of 50 cm one dodges, or takes the stair.
2. **A ledge of up to 1 m** can be stepped off.

A fall may kill, or may leave 1 health. It kills.

## Decision

The first option of each.

1. **One question,** `ground(radius, at)` on `IWorldQuery`: the highest top, no higher than `at.y + STEP`, of a box under a disc of that radius. A radius of 0 asks under a point. `-Infinity` for none. It is `packages/sim/src/ground.ts`.
2. **A body stands on what is under its middle.** The disc decides only when a fall begins (9) and where it ends (10).
3. **The height changes in the movement,** right after the body's own move and before the next body moves. Those that fall go first, then dodge, walk and leap.
4. **No change of height may put a body in a box.** After a step up or down the sweep is asked at the new place and height. Without room the move is not made.
5. **A stair is a row of boxes,** each solid down to the stair's foot and each overlapping the next by 5 cm. For any stair, `floor(STEP / rise) × run` is at least the largest body's radius plus the clearance. 12.5 cm on 30 cm gives 0.6 against 0.56.
6. **Low things are ground.** A test lists, for each room, the heights at which a body can stand.
7. **No slopes.**
8. **A walk stops at an edge:** where the ground under the middle lies more than a step below the feet. The walker tries the part of its move along x and the part along z alone, the longer first, and stays if neither holds.
9. **A dodge or a leap carries over.** While something within a step lies under the body's disc, it keeps its height. On the first tick with nothing there, it falls. A dodge that ends on the rim leaves it there, and it can walk back.
10. **A fall goes straight down,** by `from − gravity × t² / 2`. The dodge ends. One who falls cannot turn, move, guard or strike, and can be hit. It lands on the highest thing under its disc. Beyond a safe depth it takes damage, staggers and is heard. A fall can kill.
11. **Bodies stop each other only where their heights overlap.** One who lands on another does him no harm.
12. **Every pit has a way out:** all places where a body can stand are joined by walking.

The numbers of a fall are in `content/`, not here.

## What it guarantees

Now, held by `packages/sim/test/ground.test.ts`:

- **No box is both in the way and underfoot.** "No higher than a step" is `overStep` of `sweep.ts`, the test by which the sweep passes a box. So it is judged the same where binary rounding goes against the decimals.
- **A border counts.** A point on a face of a box lies over it, and a disc that only touches an edge lies over it. "Under" is the sweep's own measure, with its allowance for rounding (1 nanometre). So boxes that overlap have no gap between them.
- **It answers as a loop over all boxes does,** to the last bit.
- **The tops of a stair of 12.5 cm are exact.**

Held by `packages/sim/test/{footing,movement}.test.ts` and `apps/game/test/content-invariants.test.ts`:

- **No body ends a tick in a box,** on random stacks, some of them over the head.
- **No walk ends with the middle over a drop,** on random terraces. A dodge and a leap may, on a rim.
- **Every stair of a room can be climbed** by every body, and a stair of 25 cm on 30 cm by none.
- **Every pit of `heights` has a way out,** and each room is stood on at the heights that the test lists and no other.
- **What can be climbed can be walked down:** a step of exactly 0.3 m is one at every height (`moreThanStep` of `sweep.ts`, the one comparison with `STEP`).

Held by `packages/sim/test/combat/fall.test.ts`:

- **A body is in no box on any tick of a fall,** and lands on the highest thing under its disc, on random pits and edges.
- **After every landing the body can move away,** at random radii and angles.
- **Nobody dodges across a pit** that is 1 cm or more wider than its swept body (the body and 1 cm on each side). The way is looked at every 1 cm, so a narrower pit is often crossed.

## For the slices that build the rest

- **A step down must be a step up back.** A drop is `moreThanStep(feet, ground)`, the test of the sweep from the lower place. `ground < feet − STEP` is not the same in binary: of tops 30 cm apart, some one could climb and not walk down.
- **A top just a step above a floor** is a step, by the sweep's allowance for rounding (1 nanometre). Without it a box of 30 cm was ground on a floor at 3 m and stopped a body on one at 6 m.
- **The movement sweeps a body grown by the clearance** (1 cm). A body that begins to fall as soon as its own disc has left a ledge can still be within that centimetre of it, and would land where every move is stopped. The disc of (9) has to be the swept one.

## When to look again

- The playtest of `?room=heights` speaks against edges as walls (decision C).
- A level needs slopes, or a stair steeper than decision 5 allows.
- The brute, with 4 cm to spare on each tread, reads badly on stairs: the run becomes 0.35 m.
- One who hangs on a rim looks odd: it slips off instead.
