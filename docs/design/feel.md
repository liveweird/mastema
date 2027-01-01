# Feel

How the game answers what happens, so that the player feels it and, in the dark, hears it. The simulation knows none of this: the game reads the [events](simulation.md) after every tick. The code is in `apps/game/src/feel` and `apps/game/src/audio`, the numbers in `content/feel`. Only the shape of a sound is code (`audio/sounds.ts`). A number changed in the debug panel applies at once.

## The table

| Event | Hit pause, shake, flash | Sound |
|---|---|---|
| skill started | | the call of a goblin skill, `bandage` for the bandage, `bowDraw` for a shot of a bow, `hushedReady` for another quiet skill, else `windup`, as for a Crippling Bolt |
| hit | yes | `hit`, or `arrowBody` for an arrow. `hushedHit` for a quiet blow that it dies of. None for a skill that does no harm: what it gives sounds |
| blocked | no flash | `block`, or `arrowShield` for an arrow |
| parried | no flash | `parry`, or `arrowShield` for an arrow |
| loosed | | `bowLoose`, or `crossbowLoose` for a Crippling Bolt |
| struck | | `arrowStone`, whether the arrow broke or not |
| guard broken | yes | `guardBreak` |
| died | yes | `death`, or `hushedDeath` by a quiet blow |
| dodged | | `dodge` |
| feinted | | `feint` |
| refused | | `refused`, for the player only |
| afflicted | | `wound` for any wound, `holdGround` for Hold Ground, `venom` for venom, `grit` for sand in the eyes, `scorch` for a fire, `alight` for one who catches, else none |
| relieved | | `smother` for burning that a dodge rolls out, else none |
| committed, staggered, noticed, ended, hurt, interrupted | | none |
| took | | `treasure` or `find` for a treasure or a find that the player takes, else none |
| drank | | `drink` for the player, two swallows and a breath as he finishes, else none |
| wielded | | `find` for the player, else none |
| threw | | `swing` for the player, who alone throws oil, else none |
| swapped | | `quench` for the player where it puts his torch out, `find` where it does not, else none |
| spilt | | `torchFall` |
| dropped | | `torchFall`; for a throw when the torch lands, which no event tells |
| sparked | | `flint`, once for each strike, as far as the [flint](light.md#the-flint) is heard |
| kindled | | `kindle` |
| quenched | | `quench` |
| putOut | | `quench` |
| called | | `shout` of a goblin, `roar` of an orc |
| fled | | `shriek` |
| rallied | | none |
| fell | | none: the dodge or the leap is heard |
| landed | from more than 1 m: a shake for the player's own, a flash of one who lost health | `landing`, or `stepRun` from 1 m or less |
| opened | | `doorOpen` for the player's own, `doorForced` for another's |
| shut | | `doorShut` |
| cut | | `webCut`, the player's own and another's |
| burned | | `webBurn`, the player's own and another's |
| ignited | | `catchFire`, as far as it was heard |
| scattered | | `catchFire` |
| burntThrough | | `doorForced`, soft, only for one who sees the place of the door |
| bared | | `webCut`, or `webBurn` for one that fire took |
| left | | `grate` |

A door is iron, old wood and stone: the latch and the grinding of the leaves as it opens, the grinding and a thud as the leaves meet, `door.slide` after it began. A door that another heaves open is rougher, with a blow on its iron and two jerks: so the ear tells it from the player's own where the side and the loudness cannot.

A door worked [quietly](combat.md#doors) sounds the same, at the share `sound.quietDoor` of its loudness, and is heard only as far as that work was.

A [web](combat.md#webs) that gives way is a dry tear of 0.35 s that falls in pitch, over a soft puff. It carries what its event tells, and a quiet cut sounds as softly as a quiet door. So one that a [quiet](combat.md#noise) blow felled is heard only by the one who struck. One that is [burnt](combat.md#burning) goes up in a short soft rush and a fine crackle (`webBurn`).

A treasure drags a little on its stone and comes free with a dull click of old metal: no chime. It is silent to the [simulation](combat.md#treasure), so only the one who takes it hears it, and an arrow or a torch picked up makes no sound at all. A [find](combat.md#finds) is silent in the same way and sounds of glass: a small clink as the flask comes free, and one slop of what is in it. The [axe](combat.md#weapons) has no sound of its own yet: taking it, and changing to it or back, sound as a find does.

A [flint](light.md#the-flint) is steel on stone: two short bright scrapes, and a spitting after the second. It sounds with each burst of [sparks](look.md#the-flint).

The way out sounds as the run ends: the grate groans, clanks and falls back. The 2 s of work before have no sound here, as the work at a door has none until it is done.

Commitment has no sound, for it [does not show](combat.md). The one struck flashes white. A block or a parry does not flash, so that white means hurt or a broken guard.

A guard refused to one who holds its key at a shut [door](combat.md#doors) with his torch, to set it alight, is not told: neither by a sound nor by the flash of the Guard slot, whose words "no hand free" stay. A [thing that burns](light.md#things-that-burn) catches with a rush and a spitting (`catchFire`). While it burns and the player sees it, it crackles (`crackle`) every `burnable.crackle` seconds. So does [one who burns](light.md#creatures-that-burn), and the player himself. The flame of a [door](combat.md#doors) is inside it, so a flame is seen by the line of light, which goes through a door that burns. When it [burns through](combat.md#doors) it gives way with the sound of a forced door, at `sound.quietDoor` of its loudness: it makes no noise in the simulation, so only one who sees the place hears it. That is for the ear alone: the simulation knows no noise of a fire.

Some sounds have no event: `swing`, at the first active tick of an attack that does not shoot, a footfall at each stride, `stepSneak`, `stepWalk` or `stepRun`, and the reload over the 1.8 s of the recovery of a Crippling Bolt: `crossbowReload` as it begins, the string hauled back tooth by tooth, and `crossbowNock` 1.4 s later, a bolt laid in. Only the one who loads hears them. Some skills sound of something else where another swings, once, as each begins to act: Whirlwind of `whirlwind`, Backstab of `hushedSwing`, Throw Sand of `sand`, a dry hiss, the Kick of `kick` and the Knife of `knifeStroke`.

The Hunter's two shots of the bow are quiet to the goblins and are a bow all the same: he hears `bowDraw` and `bowLoose` at the share `sound.quietDraw` of their loudness. The enemies hear his Kick and his Knife, so those are louder than any sound of his shots, and `e2e/sounds.spec.ts` holds it.

**His arrow jolts nothing.** What the player's own arrow or bolt does to another, far off, holds no tick and shakes nothing, whether it lands, is blocked, breaks a guard or kills. It flashes and sounds as any blow. A blow of his hand, and an arrow that meets him, hold and shake as ever.

The quiet sounds are those of a [Backstab](combat.md): a glove on the grip, a short stroke of air, a muffled punch and a body eased down, each less than half as loud as what it stands for. The simulation gives the skill no noise, so none of them carries, and only the player's own are heard. One who lives through the blow cries out, so it then sounds as any blow.

## Hit pause

It lives in the loop. While it holds, no tick runs and none is lost, so replays and bots never notice. Of several holds the longest counts. The `frame` and `run` of the debug hook have no loop and no pause.

## Slowed time

While the player holds the key of an attack that he places, such as the Cleave, the Overhead Smash or a shot, or that of the [flask of oil](combat.md#oil) with one to throw, the game runs at `slowAim.speed` of its usual speed. The outline of the area lies where the blow would land once he has turned to the cursor; of a shot, the [line of a draw](look.md#arrows) lies that way, up to where the shot would end, with a ring under the enemy that it would hit; of a flask, where it would come down, as wide as its pool burns. Letting go strikes, or asks for the shot or the throw, at full speed. The guard, a dodge, the hand's work, another skill, a drink or a change of weapon calls it off, and nothing has begun or been paid.

- **It lives in the loop**, as the hit pause does (`feel/slow-aim.ts`). The simulation hears of nothing until the key is let go, so replays, bots and the difficulty measure never notice.
- **It runs out** after `most` seconds and is whole again after `refill` more. Once it has run out, only a new press slows time again.
- **It eases** in and out over `ease` seconds, so a quick click hardly slows anything.
- **Only while he could strike**: held in a recovery or a stagger, or without the energy for it, it slows nothing. In a recovery there is no outline either.
- Sounds keep their pitch.

## Shake

Each event adds trauma, up to 1, and full trauma fades in `shake.fade` seconds. The camera moves by trauma squared times `shake.maxOffset`, in a direction worked out from the tick. So a fight shakes the same way every time, and a paused picture holds still. The camera moves without turning, and the aim is worked out without the shake. A closer camera moves by as much less, so that the shake is as strong to the eye.

## Sparks

`blocked`, `parried` and `guard broken` also leave a spark where the blow met the guard: its colour, glow, size and life are in `content/feel`. A spark is drawn 1.2 m before its place, towards the camera. So it shows over the bodies, and over the flash of one whose guard breaks, and a pillar in front still hides it. It goes by the ticks, not the clock, so a hit pause or a paused picture holds it, and a fight looks the same every time. At most two of one kind show at once. A spark and a flash show no more of an enemy than the [limited view](senses.md#what-the-player-is-shown) does.

## Sound

- **Who hears.** The player hears by the rule of the [senses](senses.md): a noise carries its reach times his hearing, along the way of the sound. What he does, and what is done to him, he always hears.
- **A bow and its arrows** make no noise in the simulation, so a goblin does not hear them. The player does hear some: the draw and the loosing of an archer that the Warrior sees, and an arrow in stone at a place that he sees. Else the noise rule holds. In a body or on a shield an arrow is as loud as any blow.
- **Reach.** A sound of an event carries as far as the noise of the one it happened to on that tick. A footfall carries the noise of its pace, by the walker's [tread](combat.md#noise). A swing carries the noise of fighting.
- **What no character's noise tells of** has its reach by the rules, as the fight began. Leaving carries the noise of that work, which is over on the tick of the sound. A light that is lit or put out carries what its event tells: the noise of the work of the hand, or that of the skill that [quenched](combat.md#quenching) it, which may be none. So does a thing that a skill puts out. A thrown torch lands with the noise of a throw. A call carries its own reach.
- **A door or a web,** across a way or over a thing, carries the noise of the work at it, which its event tells, from where the worker stood, and goes by the way of the sound as the door then stands: an opening passes its own doorway, a shutting is muffled for one on the other side, and any other shut door on the way muffles both. So the ear is told nothing of a door that the noise rule keeps from him, though the picture draws every door as it is.
- **Loudness and side.** Full up to `sound.fullWithin`, then in inverse proportion to the way of the sound. It leans to the side of the screen it comes from.
- **Voices.** At most `sound.voices` at once. Footfalls give way first, the calls and the blows last.
- **Audio** starts on the first key or click. `M` mutes. Without audio the game goes on in silence.

A restart clears trauma, holds, flashes, sparks and running sounds. `sounds()` on the debug hook gives the names heard in this fight.

`e2e/sounds.spec.ts` renders every sound offline, checks it by numbers and leaves it in `test-results/sounds/`.
