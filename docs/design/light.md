# Light

How bright a place is decides what can be seen there, by the player and by enemies alike. The code is in `packages/sim/src/light.ts`, and that of carried lights in `carried.ts`.

## Computed in the simulation

The light level comes from the light sources and from lines of sight. It is never read from the screen.

- The screen depends on the graphics card, the driver, the camera, the fog and the size of the window. The rules of the game must not.
- A run has to replay exactly from its seed and inputs.
- Stealth and enemy senses have to be testable with no engine and no browser.

The picture follows the simulation. An enemy's attack marking, which gives no light, is as strong as the light level where it lies. Before each frame the game copies every light's colour, reach, shadow flag and brightness to its engine light. One number, in `apps/game/src/render/lights.ts`, turns brightness into engine intensity.

Light also fades with distance in the picture exactly as it does in the simulation. The game replaces the engine's own curves for every light but area lights, which it does not use. Those curves fade far sooner: a place that counts as half lit would look dark. So a change to the curve below must be made in both places, `packages/sim/src/light.ts` and `apps/game/src/render/lights.ts`.

## Light level at a point

The level runs from 0 (dark) to 1 (fully lit). Every light source that is lit, within reach of the point and in line of sight of it adds:

    brightness × (1 − (d / reach)²)²

`d` is the distance from the light to the point, in metres. `brightness` is the brightness now, after flicker. A light with a [cone](#cones) adds only a share of that. The sum is capped at 1.

The share of the brightness that arrives:

| Distance, as a share of the reach | 0 | 1/4 | 1/2 | 3/4 | 1 |
|---|---|---|---|---|---|
| Share of the brightness | 1 | 0.88 | 0.56 | 0.19 | 0 |

The curve is flat near the light and reaches 0 gently at the reach, so there is no visible edge. It needs no square root.

The simulation asks the world whether anything solid stands between the light and the point, through `IWorldQuery.lineOfSight`. A light blocked by a wall or a pillar adds nothing. It asks only for a light that would add something: not for one that is out, out of reach or turned away, and not once the point is fully lit.

The rule is the same for every light. `castsShadows` is read by the picture alone, which cannot shade a light without it, such as fungus or a rune. So nobody carries such a light, and content is held to this: wherever a box hides such a light, the level it would have added there is under 0.03. A test names the light that breaks it (`apps/game/test/content-invariants.test.ts`).

## Cones

A light source's `shape` is a point, which gives light on every side, or a cone, such as a shaft of daylight. A cone has an axis, from the light towards the point that the room names, and two angles from that axis. It adds the share

    t² × (3 − 2t),  where t = (c − cos outer) / (cos inner − cos outer)

of what a point light would, with `t` held between 0 and 1. `c` is the cosine of the angle between the axis and the way to the point. So the light is whole within the inner angle, gone beyond the outer and fades smoothly between. The axis is set when the run starts and does not turn, so nobody can carry a cone.

The picture of cones is not built yet: until then it draws a cone as a light on every side. The engine's spot light has the same curve, but with clustered lighting it takes both angles 1 % smaller (`angleShrinkFactor` in its `scene/light.js`). Whoever draws cones must make up for that, or the edge of a shaft looks darker than it counts.

## Carried lights

A light of a room may be carried by one of its spawns. Its place then counts for nothing: each tick, after movement and the hits and before the senses, it moves to its carrier's feet plus the character's `carry`, turned by the way it faces: so far forward, so far to the left, so high up.

- On the floor the offset is shorter than the radius of the body, so the light is never inside a wall.
- When its carrier dies it drops to 0.3 m above the floor and burns on.

## Flicker

A light source states two numbers:

- `amount`: the largest share of the brightness that flicker adds or takes away, from 0 to 1.
- `perSecond`: how many cycles a second.

The brightness now is `brightness × (1 + amount × wave)`, where `wave` moves between −1 and 1.

- One cycle is one swing above the plain brightness and one below it. There are `perSecond` cycles in a second.
- Each swing heads for a new random height, between half and all of `amount`. So no two cycles look alike, and every cycle can be seen.
- Between two heights the wave follows the smooth curve `p² × (3 − 2p)`, where `p` runs from 0 to 1 over the half cycle.
- A light starts at a random point of its cycle, so that lights do not move in step.
- With `amount` or `perSecond` at 0 the light is steady.
- `perSecond` is at most 15. The simulation runs 60 ticks a second, so a faster flicker would have too few ticks per cycle to show.
- A light that is out has a brightness of 0.

## Replay

All chance comes from the run's seed. The seed gives each light a generator of its own, in the order of the lights, so adding a light at the end leaves the flicker of the others as it was. Nothing reads a clock. The model uses only plain arithmetic, so every JavaScript engine computes the same numbers.
