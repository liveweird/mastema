# 12. What is in the way of the player's room is not drawn

Date: 2026-12-26. Status: **accepted** with [the plan of rooms over rooms](../milestones/m4-rooms.md) (slice 19a). Built. Point 5 changed on 2026-12-27 with [slice 21b](../milestones/m4-near.md): what casts nothing is no longer drawn at nothing. The far rooms came on 2026-12-30.

## Context

The camera looks down towards -x and -z. So a full wall of a neighbour towards +x or +z stands as a black slab before a room, and a floor that lies over another hides it. The wall fade does not help: it asks only whether something hides a person. Rooms may not lie over rooms until the picture can show what is under one.

## Decision

**What is drawn goes by the player's area and feet, and for the far rooms also by whom and what he sees.** The simulation, the light level, the shadows and every rule are the same with the cut on and off.

1. **A thing** is what is drawn as one and fades as one: a stone box, a piece, a door, and what is at a light that stays where it is. When the room is built each learns its boxes (or the box about what is drawn of it), its **floor** and its **area** (`render/cut.ts`).
2. **The floor of a thing** is the highest top of a solid box under its middle, at most 0.4 m above its lowest point. A slab of a storey is 0.4 m thick, so that its top is its own floor. A thing with nothing there stands on its lowest point.
3. **Above him** is a floor `view.cut.above` (2.3 m) or more over his feet. **In the way** is what hides the inside of his area, `view.cut.inset` (1 m) in from its border, by the slopes of the camera (`hiddenPerMetre`, `render/camera.ts`): 0.83 m of floor towards -x and 1.05 m towards -z for each metre of height.
4. **The rules**, of which the lowest share wins:

| A thing | Is drawn at |
|---|---|
| Of another area that stands above him and is in the way as a whole | Nothing |
| Of another area, not above him, no door, whose own box is in the way | The share of a faded wall (`view.wallFade.opacity`) |
| A door | No more than any wall that it stands in |
| Of his own area, above him, while some such thing of his area lies over his place | Nothing |
| Of a far room (point 9), a door only while both rooms of its doorway are far | Nothing |

5. **It is the wall fade at another share** (`render/wall-fade.ts`): dithered, over the same time, by ticks, and there at once with the first tick of a fight. **What casts is never hidden:** a box of stone at a share of 0 is still drawn, with none of its pixels, so it casts as before. **What casts nothing is then not drawn at all** (`visible`, in `fadeParts`, `scene/pieces.ts`): a piece, a door's leaf and what stands at a light. Its proxy casts for it. `off=skipped` draws it with none of its pixels too, and the picture is the same. The flame, embers and dust of what stands at a light give the share of their light that is drawn of it: none at nothing. Its light scatters that share into the fog, so that no haze hangs where no flame is drawn, and burns on otherwise: what it lights, its shadows and the light level are as before. A torch in a hand is drawn whole.
6. **What hides somebody fades as before.** A door also goes with the wall that it stands in, open or shut, for hiding somebody and for the cut (slice 20b of [the plan of filling](../milestones/m4-filling.md)). Its walls are what may hide somebody and reaches into its doorway past the middle of its height (`withWalls`, `render/cut.ts`): no floor, no low wall of a template and no wall of the storey above. While the player stands no further from its doorway than his hand reaches, which is a little sooner than he can work it, `view.wallFade.door` of it is left at the least, or he could not see what he works.
7. **The fog thins from the height of what the camera looks at** (`render/frame.ts`), so that a higher storey is as hazy as the lowest.
8. `off=cut` draws everything, and so does `calibration=1`.
9. **A far room** is an area `view.cut.far` (2) doorways or more from his. It is not drawn, unless one of these holds or held within the last `view.cut.stays` (1) seconds:
   - it is nearer than that;
   - somebody whom he sees stands in it (`view.live`);
   - his eyes have a clear line to the middle of a doorway into it (`lineOfSight`). So a shut door, which stops the line, keeps nothing behind it.

   So the border of two areas does not flap. A thing in no area is never far, and a room without doorways has none. It goes and comes by the same fade, and what lies in it goes with it, as on a floor that is cut (`render/loose.ts`). `off=far` draws the far rooms, and `off=cut` draws them too.

## Options that were not taken

- **Hide all that is cut** (`visible`, or leave it out of the camera's layer). A box of stone casts by what is drawn of it, so the light would no longer agree with the light level. What casts nothing has no such reason against it, and is hidden (point 5).
- **Cut everything higher than his floor.** A higher room away from the camera hides nothing, and it shows where a stair leads.
- **A clip plane in the shaders.** It would cut through every material and the shadow pass, and each shader of the engine that we replace already stops the game after an upgrade.
- **Cut what a cut room opens into,** for the lit edges that hung in the dark beside a cut upper hall. Such a room is two doorways off, so the far rooms take it. Counted on 2026-12-30 at 15,648 places in the dungeons of seeds 0 to 59: a room beyond an upper hall that lay over him and was cut hung so at 54 with the far rooms drawn, and at none with them left out. `test/cut-dungeon.test.ts` holds one dungeon to it.

## Consequences

- A whole thing goes at once, so a long wall fades from end to end.
- The border between two areas is a line: a step over it changes whose room he is in. The fade smooths it. Nothing keeps a player who stands on it from going to and fro.
- A torch that a hand can carry is no thing: its place is not known when the room is built. Nor is an arrow, what a fallen guard held or somebody who is dead. Each of them is followed where it lies (`render/loose.ts`) and goes with its floor, by the same rules and the same fade as a thing in its place, but cuts nothing with it. What is in a hand or in the air is drawn whole at once. The light of a torch, the shadows in it and what the hand reaches are the simulation's.
- The living are not cut, nor are they or the markings of their attacks hidden for being far: the player has to see a danger that his character sees.
- A far room is black until he comes next to it or sees into it, and then fades in.
- One line goes to the middle of a doorway. A doorway of which he sees only the edge keeps nothing.
- A room is far or not as a whole, both storeys of it.
- The fire of a far room burns on: it lights and casts as before, but neither its flame nor its haze is drawn.
- While a room fades, each part of it is drawn by itself and not with its group.
- What stands at a light has its floor from the boxes, so a flame on a tall brazier may count as higher than the bowl under it.
- So a living enemy on a cut floor stands in the air.
- What lies on a high step of a stair goes as a piece of the room there would, though the step stays: a step is a box from the floor below.
- An arrow that sticks in the edge or the underside of a cut floor stays drawn, for the floor under its head is the one below. One high in a wall over a gallery goes with the gallery, though the wall stays.
- A body that is cut casts no shadow for so long, for its copies hang on its figure.
- The aim stays on the plane at his feet.
