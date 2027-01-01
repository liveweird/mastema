# Senses

**A character does not react to what it neither sees nor hears.** The rules are the same for everyone, the Warrior too. The code is in `packages/sim/src/senses/`. Its numbers are in `content/characters/` and `content/senses/rules.json`.

## Sight

One sees another when nothing solid stands on the line from its eyes to the middle of the other body, and one of these holds:

- The other is within 2 m, on any side, whatever the light. One who [sneaks](../glossary.md) is noticed so only within 1 m, half as far (`sneakerAround`): it is the pace that he holds that counts, whether or not he moves. In front, within the cone, sneaking hides nobody.
- The other is inside the sight cone (110° for a goblin, 120° for the Warrior) and near enough for the light.

How near is near enough goes by the [light level](light.md) on the other, not on the one who looks:

    dark range + (lit range − dark range) × light level

With today's numbers that is 6 m in the dark and 14 m in full light.

**One who [burns](light.md#creatures-that-burn)** stands in full light, wherever he is.

**A thing**, such as an arrow, is seen by the same rule at its own place (`seesPlace` in `places.ts`). So an arrow on a dark floor is lost to whoever is not near it, player and archer alike. One that is stuck so high over all within reach of it that no hand gets there counts for nothing.

## Hearing

A noise has a reach: standing 0 m, sneaking 1.4 m, walking 6 m, running 12 m, fighting 20 m. A character's [tread](combat.md#noise) multiplies the reach of its steps and its dodge, and a [quiet](combat.md#noise) skill is not loud. One hears another when that reach, times the listener's hearing, covers the distance. A goblin's hearing is 1.3, so it hears a walker at 7.8 m. Hearing works on every side.

The distance is the **way of the sound** (`packages/sim/src/sound.ts`).

- **In a place without doorways** it is the straight one, through walls too: the place is one room to the ear.
- **Within one [area](../glossary.md)** it is the straight one. A point is in the first area of the list that holds it, at its height too, its border counted. To or from a point that no area holds it is straight.
- **From one area to another** it goes through the doorways, straight from doorway to doorway: from the point to the middle of a doorway of its area, on to the next doorway that shares an area with it, and from the last to the other point. The shortest such chain counts. It is never less than the straight way, and it is as long one way as the other. Where no chain of doorways leads, nothing is heard.
- **A shut door** adds 10 m to the way of a sound, for each one that the way passes (`door.muffles`). An open one adds nothing, and neither does a [web](../glossary.md), whole or cut. So a walk is never heard through a shut door, a run from 5.6 m of way or less, a fight from 16 m or less, all for a goblin.
- **Height.** The straight way counts it. A leg to a doorway ends at the height of the point that it starts from, held within the doorway: between floors the legs from doorway to doorway run from middle to middle, so they climb as the doorways do. A [fall](combat.md#falls) is heard by the same way, from where the body comes down.

A call, a fall, a torch that lands and all that the player hears go this way. The ways between the doorways are worked out at the start and again when a door changes, and no light asks for one. Sound does not bend round a corner within an area: a room with a bend that should is written as two areas with a doorway without a door between them.

A thrown torch is heard where it lands, for 8 m, and a [flask of oil](combat.md#oil) where it breaks, as far. One who hears it, and neither sees nor hears the thrower, takes it for him and notes him at that place.

## Unexpected lights

Everyone knows the lights that burn in their places from the start. Any other lit light is a surprise to whoever has a line to it within its `sight.flame`, on any side: a torch in an enemy's hand or on the floor, or a light that was dark. The senses note the tick and the place, and again once that light has moved by more than 1 m or has gone out and burns again. What one's own side carries or lights is no surprise (`senses/lights.ts`). A [door that burns](light.md#doors-that-burn) hides no flame: its own is seen from both sides, and so is one behind it. It is a sign, and the senses keep whether the light is still there, for one who would put it out. A torch that [burns a web](combat.md#burning) flares: nobody reckons with it any more, so whoever sees its flame, then or later, notes it anew. A [goblin's torch](ai.md#torches) goes by the same: to you it is a sign, and the fire that it starts is its side's doing.

## Fires

The light of a [thing that burns](light.md#things-that-burn) tells where a fire is (`senses/fires.ts`). One sees a fire on a tick when it sees such a light, which to it is an [unexpected](#unexpected-lights) one, or when the fire is its own side's doing, which it knows without looking. A light that it first noted as a friend's, and that has not moved 1 m since, it does not watch as an unexpected one: of such a light it sees a fire by a clear line to it. It keeps the place, the tick since which it has known it and the tick on which it last saw it, for each of the lights that are lent: so it knows at most `fire.lights` (3) fires by sight. A light that goes on to a thing within `fire.share` (2.5 m) is the same fire. A [door that burns](light.md#doors-that-burn) has a light of its own, seen from both sides. One that has felt the flames of such a door stops keeping out of [what it felt](ai.md#ways-round-walls) there once it believes the door open, or has a line to its near face and the door burns no more.

It forgets one that it does not see once the longest thing of the run could have burnt out since, or, sooner, when it has a clear line to the place within its `sight.flame` and no light stands there by a thing any more. It sees that at once, as it does a door. A door that was put out hides its own middle, where its flame was: of the fire of a door it looks at the face on its side. A [pool of oil](combat.md#oil) that burns is a fire as any other, and a dark one is none. A light on one who burns is no fire, and the dead keep nothing. A fire without a light is known only to one who stands in it. The brain goes by what it has known for one reaction ([AI](ai.md#ways-round-walls)).

## Dark lights

A [bearer](ai.md#lighting-again) of a torch keeps which lights it has seen dark (`senses/tending.ts`). It counts only those that stood lit as the run began, in nobody's hand, and that a flame can kindle. A [web over a light](combat.md#webs-over-things) hangs only over one that was dark then, so none of these has one.

- **It comes to know one** on a tick on which the light is dark and it sees its place, by the rule of [sight](#sight) for a thing. It keeps that tick.
- **A way must lead there.** As it first sees one dark it asks the ways once, from its post to the light: it leaves one for good where no way leads to a place from which its hand gets at it, within its reach and with a line from its eyes. A way so long that it was [cut short](ai.md#ways-round-walls) it takes to lead there.
- **It knows it no longer** once the light burns and its side lit it, which it knows without looking, or once it sees its flame, as far as its `sight.flame`. A light that the other side lit, out of its sight, it still takes to be dark.
- The brain is handed a light that it has known dark for its reaction. That it burns again reaches the brain on the next tick, with no reaction, as a fire that is gone does.

A run without a bearer keeps nothing of this, and hashes nothing of it.

## Doors

Each character takes every door to be as it stood at the start, until it sees otherwise. What it sees is the [handle](combat.md#doors) on its own side, by the rule of [sight](#sight): within 2 m whichever way it faces, further in its cone, with a clear line and, further than it sees in the dark, with light on the handle. Then it takes the door to be as it is, on that tick. To hear a door work tells nothing of it, and the dead learn nothing. Only `senses/doors.ts` says when. What one takes a door to be is state, and hashed with the doors. The brain goes by it ([AI](ai.md#doors)). It is kept for the player's character too, though the picture draws every door as it is.

A door that [burns](light.md#doors-that-burn) still stops the sight of a body and muffles sound as a shut one, but it stops no light and hides no flame: a light, and the sight of a flame, go as `sim.lightWorld` has it. Once it has burnt through it is a gap, and one who has not seen its handle since still takes it to be shut.

A [web](../glossary.md) is a door here as well: a whole one stops sight and light as a shut door does, and each takes it to be whole until he sees it cut. It does not muffle [sound](#hearing). What cuts or burns one is in [combat](combat.md#webs). A web over a thing hides nothing from anyone.

## Signs

Three things tell a character of a foe that it does not notice itself (`senses/calls.ts`):

1. **A call** of an ally that it hears. A shout or a roar carries 25 m, for foes too: to them it is a noise like any other.
2. **An ally that it sees fight**: one that uses a skill that harms, or staggers. A [fall](combat.md#falls) is no sign of a fight, nor is the stagger of its landing, though it shows as a stagger.
3. **An unexpected light**, on the tick on which it is noticed.

It then grows suspicious of every living foe that it does not see or hear and is not alerted to or suspicious of by its own senses. Of several signs at once the first in this list counts, and of two alike the nearer. **What it learns is the place of the sign**: where the caller stood, never where the foe is. A call is gone by for 10 s (`call.heeded`) before the search begins, or until the foe is found.

So a torch in the hand gives its bearer away as far as `sight.flame`, 24 m for a goblin's eyes and 20 m for an orc's, wherever there is a line to it. The player is shown nothing of the sign itself: no mark lies on the floor where only a sign speaks of somebody. What it does to an enemy's [stage](#stages) shows [on one that he sees](#that-he-was-noticed). But while he sneaks with a lit torch in his hand, the [HUD](look.md#wounds) warns him that it gives him away: that goes by his own hand alone, and tells nothing of who sees it.

## What is kept

Beside the [fires](#fires) that it has seen, each character keeps this about each other:

- whether it sees it now and whether it hears it now;
- the last place it noticed it, on which tick, and by which sense, or by a sign;
- until when it goes by a call;
- while it sees it, the way it faces and what it is doing: the skill and the part of it, `guard`, `dodge` (moving or recovering), `feint` or `stagger`, and one who falls shows as staggered;
- the stage of its awareness.

A character who is only heard gives its place and nothing more. The dead notice nothing and are not noticed, save that one who dies of a [fall](combat.md#falls) is heard when the body comes down. But whoever sees a body lie, by the rules above, knows from then on that he has fallen. To the one who sees it the fall is as old as that sight: it is what shakes an ally ([the brain](ai.md)).

## Stages

| From | To | When |
|---|---|---|
| Unaware | Suspicious | It sees or hears the other, or has a sign of it. |
| Suspicious | Alerted | It has seen the other on 30 ticks. They need not be in a row. Hearing alone never does this. |
| Suspicious, alerted | Searching | 90 ticks without contact, counted from the end of a call that it goes by. |
| Searching | Gave up | 8 s of searching. |
| Searching, gave up | Suspicious | It sees or hears the other again, or has a sign of it. It counts its ticks of seeing anew. |
| Gave up | Unaware | It is back at its post, the place where it started, within a [step](../glossary.md) of its height. It forgets. |
| Any | Alerted | A hit from the other. |

A stage says how one character stands towards one other. What it then does (turn, go and look, fight, walk back) is the business of its brain.

## Reaction

A brain does not read the present. It reads what its senses showed one reaction ago: 12 ticks for the goblin. That covers the stage and the memory as well as what is seen, so nothing that happens can change what a brain does any sooner. The senses keep a copy of each of those ticks.

**In poor light it reads later still.** From light level 0.5 up nothing is late. Below it the delay grows evenly, up to the character's `readsLate` at level 0. It goes by the light on the one who is seen, and only while he is seen: a noise is as clear in the dark. When the light changes, a brain may read one tick twice or skip some, but it never goes back in time.

## What the player is shown

The player sees what the Warrior sees now, without a reaction: `awareness` gives the picture the present record. The picture asks the senses and has no rule of its own. The code is in `apps/game/src/render/view/`, the times in `view` of `content/feel/`.

- **One share for each character**, from 0 (nothing) to 1 (all). It grows while he sees the other and shrinks while he does not. Body, weapon, shadow, marking, bar and sparks all go by it. At 0 nothing is drawn.
- **A body that fades out stays where he last saw it**, in the pose he last saw. Where it went is not his to know.
- **Heard and not seen**: a faint ring opens on the floor at the place of the noise, again and again while he hears it.
- **Neither seen nor heard, but seen before**: a dim broken ring stays where he last noticed it, for `lastSeen`. One he only ever heard leaves none.
- **Sound** goes by the same senses, so an enemy he does not notice is silent ([feel](feel.md)).
- **The dead are always drawn**, for they are not noticed by anyone. Light is never hidden.
- **Two faint lines on the floor** beside him are the edges of his sight cone. `off=cone` in the address takes them away.
- **His line of a shot and its [ring](look.md#arrows)** go only by those who are drawn as they are now. The line runs through anybody else as if he were not there, and no ring lies under him. One whom he only hears can be the [mark](combat.md#the-mark) to which the real shot is sloped: the line does not say so, for its end would tell how far off he is.
- **With his death the limited view ends.** From that very tick everyone is shown as they are, those he did not see fading in, and there are no rings, marks or lines. So the blow that killed him is seen to land, and who struck it stands over him.

All of it is counted in ticks, so the same tick gives the same picture whatever was drawn before. In a room without a player everyone is drawn.

### That he was noticed

The picture tells nothing that the simulation keeps from his character, with two exceptions, both taken by the user. Since 2026-12-29 an enemy that is low on energy [looks tired](look.md#tired-enemies), one that is drawn as it is now. And since 2026-12-28 this is told, how aware an enemy is of him, its [stage](#stages) (`render/view/threat.ts`). It is told of an enemy only while that one is drawn as he is now, and in two ways:

| The enemy's stage towards him | Threat mark over its head | Start of its figure |
|---|---|---|
| Unaware, gave up | none | none |
| Suspicious | a hook | a small one, as it becomes so |
| Searching | a hook: it has lost him | none |
| Alerted | a blade | a greater one, as it becomes so |

- **A mark** is there at once when he comes to see the enemy, changes its shape at once and fades as the stage passes. As he loses sight of the enemy it stays as he saw it and goes with the body. A dead one has none.
- **A start** is a short hop with the head thrown up. It is picture alone: its place, its reach and its attacks are the simulation's. None plays for a change that he did not see, while the enemy is at anything, such as an attack or a stagger, or on the tick on which a blow reaches it.
- **What still is not told:** anything of an enemy that he does not see, by mark, sound or HUD; where an enemy takes him to be or what it means to do; and what anyone knows of anyone else.
- The stage is that of now, so both run ahead of the brain by its [reaction](#reaction).
- `off=noticed` in the address takes both away. With his death or his escape there are none.

## Those who are far off

Nobody sleeps, however far from the player: a call goes on from one to the next. In a large place most pairs are too far apart to notice anything, so the senses leave out the work whose result they know. No rule changes, and a replay cannot tell.

- **A pair of which nothing is kept**, with the other farther than the observer sees in any light and farther than the noise of that tick carries to it, is not looked at (`senses/far.ts`). Sight and hearing are asked as they are on that tick, for an effect may let one see further. The noise is the very number that hearing asks, written by all that made noise on the tick: no rule's loudest is taken for it, so a tread above 1 carries past it and a quiet skill less far. On the tick on which a torch lands, everyone is looked at, for it may be heard far from its thrower.
- **Once every copy that the reaction keeps of such a pair is blank**, none is written again.
- **A light that is as it started** is news to nobody. Only one that has been lit, put out, carried or thrown can be unexpected, so only those are asked about (`senses/lights.ts`).

`far.test.ts` in `packages/sim/test/senses` holds each of these at its edge, and the kept hashes of the twelve catacombs hold that nobody notices less.

## In the duel room

At the start nobody notices anybody. The goblin faces away, and a pillar hides it from the Warrior. Outside the goblin's cone:

- walking, he is heard at 7.8 m;
- running, he is heard from where he starts, 11.5 m away;
- sneaking, he comes to 1.9 m unheard, and is heard at 1.8 m. The Rogue, whose tread is half as loud, is heard at 0.9 m, and so gets right behind it.
