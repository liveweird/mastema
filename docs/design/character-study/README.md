# Mastema · Character study

**29 December 2026** · [The brief](../asset-brief.md) · [The skirmisher in the game](#the-skirmisher-in-the-game) · [The three classes](#the-three-classes)

![Concept of the goblin closing on the Warrior by a burial niche](crypt.jpg)

*Concept art.* The goblin reaches across the floor in a low, wide arc. The Warrior braces behind one high shoulder. The two slabs above the effigy meet along the same sharp ridge as the Warrior's helm. Keep the stone behind them quiet enough to see the knife leave the goblin's side.

## The skirmisher in the game

These are captures from Mastema. The close views use an inspection camera. [The full hall at 1920 × 1080](skinned-nave.jpg) uses the regular game camera.

| Front | From above |
|---|---|
| ![The new skirmisher holding the blade low, with weight on both bent legs](skinned-front.jpg) | ![The face framed by the ears and shoulder blades](skinned-angle.jpg) |

The painted goblin carries only a knife. This one can block, so the shield hand carries a small wooden buckler. The knife, shield and body are separate meshes. The body bends through the shoulders, elbows, wrists, hips, knees and spine. The two eye glints remain a game effect.

**Shoulders and arms.** On the left, the old shoulder overlaps the chest. On the right, follow the light from the chest across the bare shoulder and down the knife arm. A shallow hollow under the collarbone gives way to the long, tapering deltoid.

![The overlapping shoulders on the left and the joined shoulders on the right, in the same torchlight](shoulder-flow.jpg)

The chest, shoulder blades and arms now form a continuous surface. Each [shoulder opening](../../../tools/assets/skirmisher/shoulder.mjs) has 32 edges. Where the chest and arm textures meet, both sides share the same skin weights and surface normals. The arm texture picks up the colour and roughness of the chest along that line. The strap follows the shoulder as the arm swings forward.

[Compare the shoulder blades in mid-stride](shoulder-back.jpg) or [see the full back](skinned-back.jpg). Both views show the running clip paused at 0.4 seconds.

[The first rounded shoulders](shoulders.jpg) · [Full stance comparison](stance.jpg)

**Elbows and wrists.** On the left, a dark band marks the old elbow and a long wrap covers the wrist. On the right, a ridge starts above the joint, crosses the outside of the bend and narrows towards the thumb. The hollow stays on the inside of the elbow. Two tendons catch the light just above the shorter wrap.

![The knife arm before and after the elbow and forearm changes, with the same camera and torch](forearm.jpg)

The skin weights spread the bend over more of the arm. [Compare both arms in the low stance](arm-span.jpg) or [inspect the shield elbow during a block](skinned-guard.jpg), paused at 0.204 seconds.

**Hands and claws.** The earlier grip is on the left. On the right the four fingers wrap around the slimmer knife hilt, with the little finger nearest the pommel. The thumb crosses the curled fingers. Each nail has a raised ridge and a hooked tip.

![The knife hand before and after the change, in the same stance and light](knife-grip.jpg)

The buckler has a narrower, sloping strap. The fingers curl more tightly here and the knuckles sit closer together. [Compare the shield hand](buckler-grip.jpg) or [look across the fingertips from below the knife](skinned-knuckles.jpg).

The [palm](../../../tools/assets/skirmisher/grip.mjs) shares the last ring of the forearm under the wrap. The wrist, hand and item socket share the turn through the palm. Each finger and nail is a separate form in the same skinned mesh. The fingers keep a fixed curl relative to the item socket, so they follow the hilt or strap when it turns. The existing rig has no individual finger joints.

**Thighs, knees and calves.** On the left the wraps reach almost to the knees. On the right the outer thigh sweeps down towards the kneecap and the shin narrows into three turns of cloth at the ankle.

![The original leg on the left and the new leg on the right, seen from the front](knee.jpg)

The front stretches over the kneecap while the back folds into a hollow between the hamstrings and the calf. The deepest crouch can still pinch the skin behind the knee.

[Compare both legs](legs.jpg) · [Compare the calves from behind](calves.jpg) · [See the bent knee in mid-stride](running-knee.jpg)

**Ankles, feet and claws.** The earlier foot on the left overlapped the leg under the wrap. On the right the skin runs from the calf around the heel, across the arch and into four splayed toes. Shorter wraps leave the ankle bones visible.

![The original foot on the left and the new instep and hooked claws on the right](foot.jpg)

The [foot](../../../tools/assets/skirmisher/foot.mjs) carries all 16 edges of the ankle into the ball of the foot. Each toe shares an edge with its neighbour at the web. The skin is one closed surface from hip to toe pads. The toes bend together on the existing toe joint. Each curved claw sits in its own pad.

[Compare the arches](arch.jpg) · [See the toes from the front](claws.jpg) · [Compare the heels](heel.jpg)

**Foot placement.** The top pair shows a crouched step and the bottom pair a throw. On the left the rig judged the floor by the toe joints. On the right it checks the heel, ball and claw tips. The knees bend to reach the planted feet. During the throw the right foot steps forward to take the weight before the left kicks back.

![The same two clip times before and after correcting floor contact](plant.jpg)

These are close views of the clips posed directly in the game renderer. The [rig](../../../apps/game/src/render/characters/skirmisher-feet.ts) works relative to the floor at the figure's position. The [contact tests](../../../tests/skirmisher-feet.test.ts) measure the skinned mesh at 120 Hz, including the low dodges.

**Steps and strikes.** The supporting foot moves back by the distance the skirmisher travels. When he changes pace, the [gait](../../../apps/game/src/render/characters/skirmisher-gait.ts) carries that distance into the next stride. During a standing stab he steps in with the right foot and pushes back to guard. During a lunge both feet leave the ground before the front foot catches his weight.

**Face.** In [the close view](skinned-face.jpg), the brow slopes over narrow lids. A double scar crosses one side of the brow. The lower jaw comes forward under a row of broken teeth.

**By the Warrior’s torch.** The first skinned model is on the left, the revised model on the right. Each pair uses the same camera and lights. Look at the shadows under the cheekbones, along the ribs and inside the ears.

![The two faces seen from beside the torch in the nave](face-comparison.jpg)

From farther back, the camera looks through the fog around the flame.

![Before and after the changes to the skirmisher in the nave](torch-comparison.jpg)

[Earlier rigid prototype](prototype.jpg) · [Full torchlit view](skinned-torch.jpg)

| Stab · practice, tick 145 | Fallen · practice, tick 280 |
|---|---|
| ![Skirmisher stabbing into the marked area](skinned-stab.jpg) | ![Fallen skirmisher holding both pieces of gear](skinned-fallen.jpg) |

[Original borrowed body](original.jpg) · [First prototype from the front](front.jpg) · [Original lineup view](old-front.jpg) · [Earlier stab](stab.jpg) · [Earlier fall](fallen.jpg) · [Earlier hall](nave.jpg)

### How the model is built

The [builder](../../../tools/assets/skirmisher/index.mjs) uses the pinned KayKit Adventurers hooded rogue for its 41 joints, inverse bind matrices and 76 clips. It replaces all the surfaces and adds a [low guard](../../../tools/assets/skirmisher/idle.mjs) without changing the source clips. The [look](../../../content/looks/goblin-skirmisher.json) sets the proportions and stance in the game. The combat body remains 1.2 m tall and 0.6 m wide.

The [body](../../../tools/assets/skirmisher/body.mjs) and [head](../../../tools/assets/skirmisher/head.mjs) use 8,754 triangles in a single skinned primitive. The [knife and buckler](../../../tools/assets/skirmisher/gear.mjs) add 522 and 718 triangles for **9,994 total**. One [atlas](../../../tools/assets/skirmisher/paint.mjs) covers them all. Its three 1024 × 1024 maps hold colour, tangent-space normals and packed occlusion, roughness and metalness. The arms, legs and feet have separate regions, with fine ridges following the muscles and tendons in the colour and normal maps.

At build time, [short rays](../../../tools/assets/skirmisher/creases.mjs) find the sheltered parts of the sculpt. Vertex colours darken those folds and give the skin a warmer tint there. The material reflects less light from the skin while the edge of the knife still catches the torch.

Run `make assets` to rebuild [the runtime GLB](../../../assets/characters/goblin-skirmisher.glb). The delivery step keeps the 22 clips used in the game, converts the maps to WebP and adds a smaller glow map.

### Playing the painted sculpts locally

[Goblin V2](../../../tools/assets/goblin-v2/README.md) is available in Git LFS. It uses the same 41 joints, 22 in-game clips and foot placement as the skirmisher above. The hands close around the existing knife and buckler grips. The body and strap use 8,746 triangles, or **9,986 with both weapons equipped**. The combat timings and collision shape stay the same.

The [painted Goblin Archer](../../../tools/assets/goblin-archer/README.md) uses the hooded Rogue's 41 joints and all 22 archer clips. The bowstring follows the drawing hand until release, the quiver follows the chest and the knife moves from the hip to the right hand for a stab. The complete model has **9,936 triangles**. Open `?fight=skirmisher-and-archer&class=warrior&seed=1` to fight both goblins.

The [painted Orc Warrior](../../../tools/assets/orc-warrior/README.md) uses the Barbarian's 41 joints and all 21 Orc Warrior clips. The chainmail follows the armor, and the axe and shield stay in his hands through the fall. The complete model has **9,926 triangles**. Open `?fight=orc-warrior&class=warrior&seed=1` to play the duel.

The [painted Orc Brute](../../../tools/assets/orc-brute/README.md) uses the Barbarian’s 41 joints and all 23 Brute clips. Both fists stay on the greataxe through the slam, sweep, backhand and roar. The complete model has **9,984 triangles**. Open `?fight=orc-brute&class=warrior&seed=1` to play the duel.

The painted Warrior uses the Knight's 41 joints and 24 in-game clips. The helmet follows the head, the torn cape follows the hips and legs, and the gauntlets wrap around the existing hand sockets. The model totals **9,950 triangles** including the sword, axe and shield. The game sets the limb proportions and shows only the equipped weapon.

The [painted Rogue](../../../tools/assets/rogue/README.md) is available in Git LFS. It uses the existing 41 joints and 23 in-game clips, with **9,808 triangles** including both daggers. The skinned hood and cape follow the body, and each sculpted dagger sits in its own hand socket. The left dagger hangs on the back while the Rogue carries a torch.

The [painted Hunter](../../../tools/assets/hunter/README.md) is available in Git LFS. It uses the Knight's 41 joints and all 23 Hunter clips. The capelet follows the shoulders and the quiver rides on the chest bone. Both bow shots draw the string to the right hand. Crippling Bolt uses the existing crossbow and reload. The belt knife switches to a bare blade during a stab. The rig totals **9,978 triangles** counting the crossbow and both knife meshes.

Copy [the rigged skirmisher](../../../tools/assets/goblin-v2/goblin-skirmisher.glb), [the rigged archer](../../../tools/assets/goblin-archer/goblin-archer.glb), [the rigged Orc Warrior](../../../tools/assets/orc-warrior/orc-warrior.glb), [the rigged Orc Brute](../../../tools/assets/orc-brute/orc-brute.glb), [the rigged Rogue](../../../tools/assets/rogue/rogue.glb), [the rigged Hunter](../../../tools/assets/hunter/hunter.glb), or a private `warrior.glb` into `tools/assets/local/`. This folder stays out of Git so each developer can choose which sculpts to use. Run `make assets` to prepare textures, clips and credits under `tools/assets/local/runtime/`. Restart `make dev`. To switch a character back, move its source out of that folder and restart the server.

Open `?room=practice&class=warrior` to try the sword and shield. Approach the axe, press **F** to pick it up and **X** to switch weapons. In `?room=catacomb` the shield rides on the Warrior's back while he carries a torch. Open `?room=practice&class=rogue` to try both daggers or `?room=catacomb&class=rogue` to see the offhand stowed. Open `?room=duel` to fight the skirmisher.

Open `?room=practice&class=hunter` to try the bow, crossbow and knife. In `?room=catacomb&class=hunter`, drop the torch to take the bow in hand. Picking the torch back up stows the bow beside the quiver.

For a private build, run `npm run build --workspace @mastema/game -- --mode sculpt --outDir ../../reports/rig/play` in the project container. Ordinary release builds always use the models in `assets/`.

## The three classes

![Rear view concept. From left to right, the Warrior, Rogue and Hunter](classes.jpg)

*Concept art.* All three stand 1.8 m tall. Look at their backs first. The Warrior has one high steel shoulder, the Rogue a dark peak between bare arms, the Hunter a pale collar broken by the quiver. Those shapes still work when a torch takes the place of off-hand gear.

## Model sheets

Each sheet shows the front and an elevated view, first in neutral light and then by warm sidelight. The small copies show figures about 120 pixels tall at 100% zoom. The angles and colour grading are artistic approximations. The [game capture](nave.jpg) is the reference for actual exposure and distance.

### Goblin skirmisher

[Single-pose illustration on a transparent background](goblin-solo.png)

![Skirmisher in neutral light and firelight](goblin.jpg)

<img src="goblin.jpg" width="384" alt="Skirmisher at about 120 pixels per figure">

**Recognition.** Two long torn ears, a bare crown and a chipped knife low beside the knee. The archer should break the ear line with a hood and carry a bow above it.

### Warrior

[Single-pose illustration on a transparent background](warrior-solo.png)

![Warrior in neutral light and firelight](warrior.jpg)

<img src="warrior.jpg" width="384" alt="Warrior at about 120 pixels per figure">

**Recognition.** Build three overlapping plates on the shield shoulder and leave the sword shoulder low. Carry the keel of the closed helm down the breastplate. The high shoulder alone could suggest an orc, so keep the hips narrow and the shield long with clipped corners. The [bearded axe](crypt.jpg) takes the sword's grip.

### Rogue

[Single-pose illustration on a transparent background](rogue-solo.png)

![Rogue in neutral light and firelight](rogue.jpg)

<img src="rogue.jpg" width="378" alt="Rogue at about 120 pixels per figure">

**Recognition.** Cut the cape diagonally above the waist. Leave space between the exposed forearms and the ribs, with each blade angled away from a knee. A dark hood alone could pass for an archer. The paired blades and widely planted feet give the Rogue away.

### Hunter

[Single-pose illustration on a transparent background](hunter-solo.png)

![Hunter in neutral light and firelight](hunter.jpg)

<img src="hunter.jpg" width="388" alt="Hunter at about 120 pixels per figure">

**Recognition.** Roll the hood behind the bare head. Let the pale capelet end just beyond the shoulders. The long curve of the bow and the fletching above one shoulder should distinguish the Hunter from the Rogue even in grey. Keep the stowed crossbow low and dark so it never looks drawn.

## Greenskins

These single-pose PNGs have transparent backgrounds. The three enemies share the skirmisher's weathered skin and warm sidelight.

| [Goblin archer](goblin-archer-solo.png) | [Orc warrior](orc-warrior-solo.png) | [Orc brute](orc-brute-solo.png) |
| --- | --- | --- |
| ![Hooded goblin with a short bow and red-fletched arrows](goblin-archer-solo.png) | ![Scarred orc with a hooked axe and plank shield](orc-warrior-solo.png) | ![Hunched orc with a bear pelt and a double-bitted greataxe](orc-brute-solo.png) |
| 1.2 m | 1.9 m | 2.1 m |

### Sources

The concept sheets, class lineup and crypt study were made with OpenAI's built-in image generator. [Prompts and reference images](prompts.md) · [OpenAI terms](https://openai.com/policies/terms-of-use/). The local sculpt uses colour baked from the goblin illustrations. The public skirmisher geometry and paint are original project work under the [repository licence](../../../LICENSE). The rig and original animations come from [KayKit Adventurers](../../../assets/LICENSES.md).
