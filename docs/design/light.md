# Light

How bright a place is decides what can be seen there, by the player and by enemies alike. The code is in `packages/sim/src/light.ts`, and that of carried lights in `carried.ts`.

## Computed in the simulation

The light level comes from the light sources and from lines of sight. It is never read from the screen.

- The screen depends on the graphics card, the driver, the camera, the fog and the size of the window. The rules of the game must not.
- A run has to replay exactly from its seed and inputs.
- Stealth and enemy senses have to be testable with no engine and no browser.

The picture follows the simulation. An enemy's attack marking, which gives no light, is as strong as the light level where it lies. Before each frame the game copies every light's place, colour, reach, shadow flag, brightness and cone to its engine light. One number, in `apps/game/src/render/lights.ts`, turns brightness into engine intensity.

The light level knows no colour, but the eye does: at the same strength violet looks far darker than orange. So each light is made stronger or weaker by how bright its colour looks. Then surfaces of light level 0.3 that face their light alike look equally bright under a rune and under a torch.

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

The rule is the same for every light. `castsShadows` is read by the picture alone, which cannot shade a light without it, such as fungus or a rune. So nobody carries such a light, and content is held to this: wherever a box hides such a light, the level it would have added there is under 0.03. A test names the light that breaks it (`apps/game/test/light-rules.ts`).

## Cones

A light source's `shape` is a point, which gives light on every side, or a cone, such as a shaft of daylight. A cone has an axis, from the light towards the point that the room names, and two angles from that axis. It adds the share

    t² × (3 − 2t),  where t = (c − cos outer) / (cos inner − cos outer)

of what a point light would, with `t` held between 0 and 1. `c` is the cosine of the angle between the axis and the way to the point. So the light is whole within the inner angle, gone beyond the outer and fades smoothly between. The axis is set when the run starts and does not turn, so nobody can carry a cone.

The picture draws a cone as a spot light of the engine, which has the same curve. The game checks that when it starts, and does not start with another curve. With clustered lighting the engine takes both angles 1 % smaller (`angleShrinkFactor` in its `scene/light.js`), so `copyLight` hands them over that much larger. Otherwise the edge of a shaft would look darker than it counts. In the fog the engine shrinks nothing, so there the beam is 1 % wider than the light: a tenth of a degree for a shaft.

## Carried lights

A light of a room may be carried by one of its spawns. Its place then counts for nothing: each tick, after movement and the hits and before the senses, it moves to its carrier's feet plus the character's `carry`, turned by the way it faces: so far forward, so far to the left, so high up.

- On the floor the offset is shorter than the radius of the body, so the light is never inside a wall.
- **It falls** when its carrier lets go of it, dies, or staggers for 0.5 s or more. It drops straight down to 0.3 m above whatever lies under its own place, not under its carrier's feet, and burns on: held over the rim of a pit, it lies at the bottom. Letting go takes no time, whatever the carrier is doing.
- **It is thrown** at the point aimed at, level with its thrower's feet, 10 m at most, in 0.7 s. A ray from the hand finds the first solid thing on the way. In front of that, or at the end of its way, it falls straight down on whatever is there: a floor, a tomb, a tread, the floor of a pit, and with nothing there the lowest top of the room (`rest.ts`). So it never passes a wall. Where it lands it is heard for 8 m, and whoever hears it and does not notice the thrower takes him to be there.
- **A torch on the top of a [door](combat.md#doors)** that opens comes down at once on whatever is under it, and is heard there as a thrown one is where it lands.
- **It is picked up** by its own side, in 0.6 s. The other side can only stamp it out.
- **A goblin's is one as any.** In a dungeon one or two [begin with a torch](ai.md#torches): theirs falls, lies and sets alight as yours does.
- **It fills the hand that the shield and the bow need.** With a torch in the hand, lit or not, there is no guard, no parry and no skill with `needsHand`: they are refused with `hands`. A brain with a shield, or with a skill that needs the hand, lets its torch fall once it fights.
- **It is put away** with the swap of [the second hand](combat.md#the-second-hand), and that puts it out. Put away, it stays with him and is in no hand: it gives no light, no hand finds it, it holds no door, and neither a stagger nor death lets it fall. Taken again it is dark.
- A light remembers who carried it last, so that a torch on the floor still belongs to a side.
- The picture draws it between its places before and after the last tick, as it draws its carrier. A torch that has left the hand is drawn [lying or turning over](look.md#fire-embers-and-dust).

## Lighting and putting out

`interact` works at the nearest thing within reach of the hand: see [the free hand](combat.md#the-free-hand). A light source states what that takes in `putOut` and `kindle`, each with its time and its noise, or `null` where it cannot be done.

- A torch on a wall or a brazier is lit with a torch that burns in the hand, by its `kindle`, or with the [flint](#the-flint).
- A torch that has gone out is lit again at anything that burns: a wall torch, a brazier, the pyre. A rune or a fungus lights nothing.
- A skill can put one out from afar: [quenching](combat.md#quenching).
- A light with a [web over it](combat.md#webs-over-things) is neither lit nor anything else until the web is gone. A lit torch [burns](combat.md#burning) a web.
- `lit` changes in `fires.ts` alone. The light level changes on that very tick.

### The flint

Everyone whom no brain commands has a flint: no item and no count. With no flame, `interact` at a dark light that stays and states `kindle`, a torch on a wall or a brazier, strikes it, and so, with a dark torch in his hand, at that torch.

- It takes `torch.flint` of `content/combat/rules.json`: 3 s, heard 6 m all the while. Nothing shines until it catches, on the last tick, and the event is then `kindled`.
- It is done only where the hand finds nothing else: every other [work](combat.md#the-free-hand) goes first, even one further from the point aimed at. A light within reach goes before the torch in the hand, and of two lights the one nearer to the aim. So a brazier and then the torch take 3 s by the flint and 1 s at the brazier. Beside a [find](combat.md#finds) that he has no room for, nothing is struck: a press is refused as `full`.
- Only one who stands still: while he walks, none is offered, and a press is refused as `nothing`.
- A new wish to walk or to guard, a dodge, a stagger, and a blow or an arrow that gets through to his body break it off, and nothing is lit. So does letting fall the torch that he strikes. Where another lights the light meanwhile, the striking ends on that tick.
- The line of the hand says of one broken off what it [says of leaving](ui.md#the-line-of-the-free-hand): "A blow stopped you" or "You broke off".
- It lights no barrel, crate, door, pool of oil, web or arrow. A web over a dark light is cut first.
- It needs no empty hand: a dark torch may be in it.
- No brain's hand finds it.
- While he strikes, sparks fly at the light after 0.5 s and then every second (`sparked`), for the [picture](look.md#the-flint) and the [ear](feel.md#the-table) alone.

## Fire that burns

Flames give no harm of their own. A light source with `burns` sets alight, while it is lit, whoever has his middle within its `radius` seen from above, or within his own radius and its `edge` where that is farther, and some height between his feet and his head within that `radius` of the flame's. So it does not burn one on a gallery over it. With a radius of 0.9 m and an edge of 0.45 m only the orc brute, 0.55 m in radius, burns from farther off than the others: from 1 m. Two have it: the pyre, which stands in rooms made by hand and in the place of a brazier in one or two halls of most dungeons ([dressing](../adr/0010-the-generator.md#dressing)), and the fire of a [thing that burns](#things-that-burn). He is on [fire](#creatures-that-burn) at once. The effect is renewed on every tick there and told of once. In the harmless ticks of a [dodge](combat.md#dodge) flames catch nobody. Nobody is said to have given what flames renew, even where an arrow or a blow had set him alight, so one whom a fire kills was killed by nobody. The ways of the brains go round a pyre at those heights, and not over or under it ([the brain](ai.md#ways-round-walls)). A brain that is pushed or dodges into it is still burned.

## Things that burn

A room may list things that burn (`burnables`): each names its kind, its place and its turn. A kind is a file of `content/burnables/`: its piece, how long the hand works at it and how far that is heard, how long it warms before it catches and how long it burns, and its light source with the height of the flame over its top. A room lists two: the barrel (12 s) and the crate (8 s). The third, the `door` (15 s), stands in no list: it is every wooden door ([below](#doors-that-burn)). The fourth, `oil` (6 s), stands in no room either: it is the [pool of a flask](combat.md#oil). A barrel and a crate are solid by the boxes of their pieces until they are burnt. A door is its doorway's box and a pool is not solid. The numbers of fire that are no kind's are `fire` of `content/combat/rules.json`. The code is `packages/sim/src/burnables.ts`, `heat.ts`, `scatter.ts` and `fire-lights.ts`.

- **Oil is nowhere until its flask breaks.** Its stage is `away`: it is then no fire, nothing warms it and no hand finds it. The run sets its place as it lands, and what can warm what is worked out anew.
- **Whole, burning, burnt.** It burns until its fuel is used up, and then is burnt for good. A skill that quenches puts it out and a blow [scatters](#a-blow-that-scatters) it: whatever else happens around it, it burns on. No chance is drawn, and the order in which a room lists its things changes nothing.
- **Burnt, it falls apart:** a barrel and a crate, whose kinds state `remains`. On the tick on which one is burnt, after all have moved and every hit and arrow is dealt, its boxes leave the world for good: bodies, blows, arrows, sight, light and sound pass where it stood. A low heap is drawn there, which is nothing to the rules. What it held up comes down: an arrow that stuck in it lies at its foot, a torch on top of it lands and is heard, a pool on it is laid on the floor, and who stood on it falls. The event is `fellApart`. It has no noise: only who sees the place hears it go. The [routes of the brains](ai.md#ways-round-walls) and the [heat](#things-that-burn) were worked out with it standing and stay so ([ADR 0014](../adr/0014-what-burns-away.md), `remains.ts`).
- **Put out** by a skill that [quenches](combat.md#quenching), it stands whole again from that tick: it sets nobody alight, warms nothing and gives its light back. Its own heat is gone, so beside a fire it needs the whole of `warms` again, while what it warmed keeps its heat and cools. A hand, a torch that lands or heat sets it alight again, and it burns for the fuel that is left.
- **Its fuel only falls.** So it burns no longer in all than its `lasts`, however often it is put out. The tick on which it caught takes none of it, and is paid for as it is put out. One that is put out on its last tick is burnt.
- **What sets one alight:**
  - a lit torch in the hand ([the free hand](combat.md#things-that-burn));
  - a lit torch that comes down within `landed` (1 m) of its middle, seen from above, thrown, let fall or let down by a door, and lies no lower than its foot and no higher than on top of it. As with heat nothing solid may stand between them at the height of its flame, and here a shut door is solid. It takes the nearest such thing only, and is the doing of whoever had the torch last;
  - a [burning arrow](combat.md#arrows) that has come to rest within `fire.arrow.near` (0.5 m) of its side, seen from above, no lower than its foot and no more than that over its top, in the same clear line as a torch. One that sticks in it is that near. It takes the nearest such thing only, and is the doing of its archer. The arrow itself gives no light, in the rules and in the picture;
  - the heat of a fire.
- **Heat.** A fire here is a thing that burns, or a lit light whose source `burns` and that nobody carries, as a pyre is: no brazier, wall torch or torch in a hand. A whole thing within `heat` (1.5 m) of one, from middle to middle seen from above, warms by a tick each tick, and out of it cools by as much. The two flames must be within `rise` (1.2 m) of each other in height, so it reaches to no other storey, with no stone between them. That is worked out once, so a shut wooden door stops no heat. After `warms` (3 s) it catches, with no work and no noise of a hand. Two fires warm it no faster. It is the doing of whoever set the nearest of them alight, and of nobody where that is a pyre.
- **So fire ends.** Fuel only falls. Once nobody puts out any more, all are out at the latest after the sum of their warming and the fuel that is left.
- **While it burns it sets alight** whoever comes about its own flame, as a [fire that burns](#fire-that-burns) does: the radius and the effect are the `burns` of its light source.
- **Its light is lent.** A run with a fire, a light source that burns or a thing that can, has `lights` (3) dark ones at the end of its list of lights. So no flicker of another light moves. A thing that catches within `share` (2.5 m) of the thing by whose flame one of them stands, seen from above, within `rise` and in a clear line, shares that light. Another takes a free one, which moves to its flame and is lit. With none free it takes one that burns [on a creature](#creatures-that-burn), for it burns the longer. Without either it burns all the same and gives no light, in the rules and in the picture alike, and never gets one.
- **A shared light grows** with the number that share it: its brightness and its reach are those of one times 1 + `grows` (0.35) for each further one, and at most `most` (2), which is still under a brazier. It gets there by `swells` a second, so that it does not jump.
- **It goes on.** When the thing by whose flame it stands is burnt or put out and others still share it, the light goes to the one of them that will burn the longest, straight and at `glides` (3 m/s), for the line must be clear. With none it goes out, and it is free on that very tick. One that is now farther than `share` from where the light goes, or out of its line, is let go of: it gets a light as one that has just caught does, or none.
- **One source for all that is of wood,** `wood-fire`, for they may share a light. Oil has its own, `oil-fire`.
- **No hand puts it out** (`putOut` is null), and no brain: a skill that [quenches](combat.md#quenching) does. A torch can be [lit at each](combat.md#things-that-burn) while it burns, with a light or without.
- **It is an [unexpected light](senses.md#unexpected-lights),** by the rule of any other: it is the doing of whoever set it alight. One who watches a light go on to another thing follows it with his eyes, and it is no news again. No route of the brains knows of it: one that has seen it [steers round it](ai.md#ways-round-walls) and what stands by it, and comes to look as near as that lets it.
- **A run without such things** has no key of them in its setup and nothing in its hash. A room with a wooden door is a run with them. One without any fire has no dark lights either, and no rules of fire: it is as it was.

### A blow that scatters

A blow that does damage and looses nothing, the one that also fells a [web](combat.md#webs), scatters a barrel or a crate that burns. It is anybody's blow, on each tick on which it can hit.

- **Which things:** one that burns and whose kind states `scatter`: the barrel and the crate, by 2 m. Not a door or a pool, and not one that is whole or burnt.
- **Reached:** the skill's area takes in some of the circle of the thing's half width about its middle, its foot is within the height of a blow, and nothing solid stands between the striker's middle and the near side of the thing, at the middle of its height. So a parapet 1 m high stops this blow as it stops one at a body.
- **Once every hit of the tick is dealt** it is burnt at once: its fuel is gone, its light is let go of, and it falls apart. The event is `scattered`, heard as the blow is. Of several who reach it on one tick it is told of the one who stands first.
- **Everyone alive within 2 m of its flame catches fire** ([creatures](#creatures-that-burn)), by the striker's doing: he and his friends too. The 2 m are seen from above, his body comes within 2 m of the flame in height, and there is a clear line from the flame to the place of him that is nearest to its height. A guard does not stop it. The harmless time of a dodge does. One whom a blow of that tick has felled does not catch. There is no other harm.
- **It sets nothing alight,** so a fire that is scattered spreads no further, and what warmed beside it cools.
- **No brain chooses a blow for it,** or holds one back. An arrow scatters nothing.

### Doors that burn

Every wooden door, shut or open, is a thing that burns, of the kind `door`; a [web](combat.md#webs) is none. It comes after the room's own things in the list of the run, in the order of the doorways. All that is said above holds for it but what follows.

- **Only a shut, whole door catches.** An open one has its leaves in the stone: the hand is offered nothing, a torch or an arrow passes it over, and it has no fire to warm it. A warm door that is opened cools, and warms on once it is shut.
- **Its flame** is the middle of the doorway's box. **Heat** and fire get at it at the middles of its two leaves, and heat comes from there too, to both sides of it.
- **A torch that comes down** sets it alight within `landed` (1 m) of the middle of a leaf, lying no lower than its foot and no higher than on its top. Its line goes to the face of the door on its side, and one on top of it needs none. A burning arrow that sticks in it or lies within 1 m of the middle of a leaf does the same. It is never the [mark](combat.md#the-mark) of a shot.
- **By the hand** only with the guard key held ([the free hand](combat.md#things-that-burn)).
- **While it burns it stops no light and hides no flame.** Every light shines through it, its own from its middle into both rooms, and a flame beyond it is seen through it. To all else it stands shut ([combat](combat.md#doors)).
- **It sets alight** who has his middle within the reach of its flame of its middle, on either side, but not one who stands on top of it.
- **Its light is its own.** It shares with nothing and nothing shares it. With none free it takes one from a creature, or burns and gives none, and light passes it all the same.
- **Put out,** it is whole and shut again, stops light again and can be opened.
- **Burnt,** it is open for good ([combat](combat.md#doors)).

## Creatures that burn

Whoever touches flames catches fire at once: those of a pyre, of a thing that burns or of oil. Whom a [burning arrow](combat.md#arrows) gets through to catches too, and so does everyone near a thing that a blow [scatters](#a-blow-that-scatters). It is the same for every class, enemy and level, no resistance scales it and Easy does not halve it. No chance is drawn. The orc brute is too broad to come within 0.9 m of the flame of a barrel or a pyre, so he burns as his edge comes [near it](#fire-that-burns). The numbers are those of the effect [`burning`](combat.md#effects), which `fire.catches` of `content/combat/rules.json` and every light source that burns name. The code is `packages/sim/src/fires.ts` and `flames.ts`.

- **The harm is 5 health a second,** first 1 s after he caught. His time begins anew on every tick in the flames, so it lasts while he stands in them and for 5 s after he left: 25 once he is out. Two fires harm no more than one.
- **A dodge [rolls it out](combat.md#dodge)** on its first tick, and in its harmless ticks flames do not catch him. So a roll carries him out unburnt, and one that ends in the flames leaves him alight on the tick after them. A touch and a roll within 1 s cost no health.
- **A brain steps out of flames** and keeps out of them for a while, and out of the fires that it sees ([ai](ai.md#ways-round-walls)). Goblins keep farther from those ([fear of fire](ai.md#fear-of-fire)). The player's character goes only where he is told.
- **He is lit.** The senses take the light on him to be full, so he is [seen](senses.md#sight) from as far as one in full light, whatever light he has.
- **He carries a light.** One of the dark lights that are there to be lent goes with him, at the place where he would hold a torch, by the source `body-fire` (0.7 to 6 m). It is on him and in no hand: he works nothing with it, lets it fall nowhere and lights no torch at it.
- **He shares.** Within `share` of a pyre or of a fire that has a light, he takes none of his own and makes a lent one grow as a thing does; so do two who burn side by side. Once he has walked out of that he takes a free one, and keeps it until he burns no more. With none free he burns and only glows, and gets the next that is free.
- **It goes out with the burning,** whether that is rolled out, has had its time or ends with his life, and is free on that very tick. The dead do not burn.
- **He sets nothing alight** by walking past it, neither things nor others.
- **Who is lent one first** goes by where they stand, and never by who is listed first.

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

## What is drawn at a light

`apps/game/src/scene/light-looks.ts` says what stands at each light, by the `drawnAs` of its source. All of it is drawn only: the simulation does not know it, so it casts no shadow. What glows goes dark with its light. [The look](look.md#fire-embers-and-dust) says how fire and dust are drawn.

| `drawnAs` | Drawn | Light in the fog |
|---|---|---|
| `flame` | A torch in its holder, by its mount. With the mount `none`, a brazier or a pyre, by the id of the source. Where a piece holds the fire, that piece draws the bowl or the logs. Over it flames and embers | Yes |
| `shaft` | Dust in its beam | Yes, made stronger, or the beam would not show from above |
| `fungus` | A cluster of glowing caps, on whatever is under the light: the floor or the sill of a niche | No |
| `rune` | A glowing sign. With the mount `wall`, cut into a dark stone of that wall, where only its lines glow; with its light under 0.3 m, flat on the floor; else on a slab in a standing stone that faces the camera | No |

A new fire with the mount `none` needs a look there, or the room does not start. A light that is [lent](#things-that-burn) has nothing of its own: the [thing](look.md#things-that-burn) or the [creature](look.md#creatures-that-burn) that burns by it draws its flames.

What holds a fire shades the floor around it: the lower the light above it, the wider. So make what holds it low and narrow, and light it higher than its coals. The flames are drawn taller by as much, from the same coals. A fire lit too low for its flames stops the room from starting.

What stands at a light stands on a box: the floor, or what a piece holds. A stair is only drawn, so nothing can stand on it: hang a torch on the wall there. A test holds every room to it.

## The picture agrees with the light level

`e2e/light-kinds.spec.ts` holds the picture to the level, in the room `light-kinds` with its one bay for each kind. It opens the game with `calibration=1`, which draws for measuring: plain surfaces, no fog, no bloom, no shade in corners and no tone curve. Then on the floor of every bay:

- the brightness of the picture, divided by the light level, is the same for every kind and at every place, within a quarter;
- where the level is 0, the picture is dark.

A light without a shadow is held to it by content instead: it adds under 0.03 wherever a box hides it, over every floor at 0 and in every area of the rooms of `content/` and of the dungeons of 200 seeds.

A shut door stops light in both: in the level by its box, and in the picture by a proxy of that box ([the look](look.md#doors)). `e2e/doors.spec.ts` holds the floor before a door to the level, shut and open.

The light level is that of a point, and a floor gives back less of it the more aslant it falls. So the test also divides by the cosine of that angle: far from a low light, such as fungus, a floor looks darker than its level says.
