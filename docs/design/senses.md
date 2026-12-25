# Senses

**A character does not react to what it neither sees nor hears.** The rules are the same for everyone, the Warrior too. The code is in `packages/sim/src/senses/`. Its numbers are in `content/characters/` and `content/senses/rules.json`.

## Sight

One sees another when nothing solid stands on the line from its eyes to the middle of the other body, and one of these holds:

- The other is within 2 m, on any side, whatever the light.
- The other is inside the sight cone (110° for a goblin, 120° for the Warrior) and near enough for the light.

How near is near enough goes by the [light level](light.md) on the other, not on the one who looks:

    dark range + (lit range − dark range) × light level

With today's numbers that is 6 m in the dark and 14 m in full light.

**A thing**, such as an arrow, is seen by the same rule at its own place (`seesPlace` in `places.ts`). So an arrow on a dark floor is lost to whoever is not near it, player and archer alike.

## Hearing

A noise has a reach: standing 0 m, sneaking 2 m, walking 6 m, running 12 m, fighting 20 m. One hears another when that reach, times the listener's hearing, covers the distance. A goblin's hearing is 1.3, so it hears a walker at 7.8 m. Hearing works on every side.

The distance is the straight one, through walls too. A later milestone measures it along open passages.

## What is kept

Each character keeps this about each other:

- whether it sees it now and whether it hears it now;
- the last place it noticed it, on which tick, and by which sense;
- while it sees it, the way it faces and what it is doing: the skill and the part of it, `guard`, `dodge` (moving or recovering), `feint` or `stagger`;
- the stage of its awareness.

A character who is only heard gives its place and nothing more. The dead notice nothing and are not noticed.

## Stages

| From | To | When |
|---|---|---|
| Unaware | Suspicious | It sees or hears the other. |
| Suspicious | Alerted | It has seen the other on 30 ticks. They need not be in a row. Hearing alone never does this. |
| Suspicious, alerted | Searching | 90 ticks without contact. |
| Searching | Gave up | 8 s of searching. |
| Searching, gave up | Suspicious | It sees or hears the other again, and counts its ticks of seeing anew. |
| Gave up | Unaware | It is back at its post, the place where it started. It forgets. |
| Any | Alerted | A hit from the other. |

A stage says how one character stands towards one other. What it then does (turn, go and look, fight, walk back) is the business of its brain.

## Reaction

A brain does not read the present. It reads what its senses showed one reaction ago: 12 ticks for the goblin. That covers the stage and the memory as well as what is seen, so nothing that happens can change what a brain does any sooner. The senses keep a copy of each of those ticks.

## What the player is shown

The player sees what the Warrior sees now, without a reaction: `awareness` gives the picture the present record. The picture asks the senses and has no rule of its own. The code is in `apps/game/src/render/view/`, the times in `view` of `content/feel/`.

- **One share for each character**, from 0 (nothing) to 1 (all). It grows while he sees the other and shrinks while he does not. Body, weapon, shadow, marking, bar and sparks all go by it. At 0 nothing is drawn.
- **A body that fades out stays where he last saw it**, in the pose he last saw. Where it went is not his to know.
- **Heard and not seen**: a faint ring opens on the floor at the place of the noise, again and again while he hears it.
- **Neither seen nor heard, but seen before**: a dim broken ring stays where he last noticed it, for `lastSeen`. One he only ever heard leaves none.
- **Sound** goes by the same senses, so an enemy he does not notice is silent ([feel](feel.md)).
- **The dead are always drawn**, for they are not noticed by anyone. Light is never hidden.
- **Two faint lines on the floor** beside him are the edges of his sight cone. `off=cone` in the address takes them away.
- **With his death the limited view ends.** From that very tick everyone is shown as they are, those he did not see fading in, and there are no rings, marks or lines. So the blow that killed him is seen to land, and who struck it stands over him.

All of it is counted in ticks, so the same tick gives the same picture whatever was drawn before. In a room without a player everyone is drawn.

## In the duel room

At the start nobody notices anybody. The goblin faces away, and a pillar hides it from the Warrior. Outside the goblin's cone:

- walking, he is heard at 7.8 m;
- running, he is heard from where he starts, 11.5 m away;
- sneaking, he comes to 2.7 m unheard, and is heard at 2.6 m.
