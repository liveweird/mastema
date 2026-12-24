# Combat

How a fight is decided. The code is in `packages/sim/src/combat`. The numbers are in `content/`: a skill in `content/skills`, a fighter in `content/characters`, and what holds for everyone in `content/combat/rules.json`. Below, a tick is 1/60 of a second.

The idea is a slow, readable, committed fight. An attack takes time, past a point it cannot be taken back, and what you see on the floor is what hits.

## An attack

An attack has three parts.

| Part | What happens |
|---|---|
| **Windup** | It cannot hit yet. The attacker is loud. |
| **Active phase** | It hits whatever enemy is in its area. |
| **Recovery** | It cannot hit, and the attacker is not yet free. |

**Commitment** comes 60 % of the way through the windup, to the nearest tick. A Cleave winds up for 27 ticks and is committed 16 ticks after it starts.

Before commitment the attacker still turns towards where it aims, at its turning speed, and may feint. On commitment four things happen at once: the energy is paid, the facing is locked until the recovery ends, the cooldown starts, and the attack can no longer be dropped.

All through the attack the attacker walks no faster than the skill's share of its walking speed, and no faster than the pace it chose. It cannot run.

## What stops what

| The one who is hit is | An ordinary hit | A hit that interrupts |
|---|---|---|
| free, or staggered | staggers | staggers |
| winding up, not committed | staggers | staggers |
| winding up, committed, or in the active phase | only hurts | staggers |
| in recovery, or in a feint's recovery | staggers | staggers |

So two committed fighters trade blows. The one who strikes into a windup stops it, the one who strikes too late takes the blow he did not stop. Death stops everything.

## Stagger

A staggered character cannot act, move or turn. It lasts for as many ticks after the hit as the skill says.

- A new stagger moves the end later. It never adds to what is left.
- A hit never frees anyone sooner from a recovery. A short stagger on a long recovery lasts as long as the recovery would have.
- A hit on an uncommitted attack drops it. Nothing was paid, and nothing is owed.
- An interrupted committed attack keeps what it paid: the energy is gone and the cooldown runs.

## Feint

Raising the guard during an uncommitted windup drops the attack. It costs 10 energy and 9 ticks, and nothing else: no cooldown starts. Only raising it counts. A guard that was already up when the attack started does nothing, so let go and press again. Without 10 energy there is no feint and the attack goes on.

The guard does nothing else yet. Blocking, parrying and dodging come in slice 5.

## Where a skill lands

Each skill has an area on the floor, and one function gives it, both to the rules and to the picture.

- **A cone** starts at the attacker and lies along its facing. It follows the attacker as it walks, and its facing until commitment.
- **A target skill** is a cone too. The attacker turns to its target by itself until commitment, but no faster than it can turn: a Shield Bash turns 81 degrees before it is committed. A target that is no longer seen or heard is not followed.
- **A circle** lies at the point aimed at, pulled in to the skill's range. A delayed circle is fixed on the first tick. An instant one follows the aim until commitment. One who has not aimed strikes straight ahead, at full range.

The target of a target skill is the enemy the attacker sees or hears now that is nearest the point aimed at, within 3 m of it. It is chosen when the skill starts and kept.

## Hits

On each active tick the skill hits every enemy whose body reaches into the area, and that the attacker has a clear line to. To touch the edge is enough. Each use hits each enemy once at most.

The line runs from the middle of one body to the middle of the other. So a parapet 1 m high stops a blow, and a kerb does not.

A hit takes health. From the rear 120 degrees it takes 1.5 times as much. Where the attacker stands decides this, also for a circle.

Whoever is hit and lives is alerted at once and knows where the blow came from (see [senses](senses.md)). One who is seen shows which skill it uses and which part of it, a feint or a stagger. Commitment does not show.

**All hits of a tick are found first and dealt together.** Commands come before hits, so a guard raised or a dodge started on the tick of a hit will count (slice 5). Two who strike each other on one tick both land. Who is listed first makes no difference. Health never goes below 0, and whoever is left with none dies.

The fight is over when no two sides both have someone alive. If the last of both fall on one tick, nobody has won, and for the player that is a loss.

## Energy

Energy returns at 20 a second once 60 ticks have passed without spending any. It never goes above the character's most.

## Refusals

A skill is refused, and said to be, for one of these reasons.

| Reason | Why |
|---|---|
| `unknown` | The character does not have the skill. |
| `cooldown` | It was committed too recently. |
| `energy` | There is not enough. It must all be there at the start, though it is paid at commitment. |
| `target` | A target skill, and no noticed enemy near the point aimed at. |

A character who is attacking, feinting or staggered is not refused: what it asks for is dropped. Slice 5 makes it wait up to 12 ticks.

## What the player sees

The picture follows these rules and adds none (`apps/game/src/render`, `apps/game/src/hud`).

**Markings.** While an attack can still hit, its area lies on the floor, the very shape that the hit test reads. It fills from the attacker, or from the middle of a circle, as the windup runs, flashes while it can hit, and is gone in the recovery.

- The player's own is clear anywhere: bone while it can be taken back, then hot iron with teeth once committed.
- An enemy's is dried blood, and as strong as the light level half way along its cone, or in the middle of its circle. In the dark there is nothing. It does not change at commitment.

**Bodies.** Each skill has a windup, a blow and a recovery that look unlike each other (`render/characters/stance.ts`), and so do a feint, a stagger and death. A stance does not show commitment either. The player's weapon gleams while it can hit; an enemy's never does, or it would show in the dark.

**Bars.** The player's health and energy; the health of an enemy once it is hurt, while the player's character sees or hears it. The skill row says why a skill would be refused. Once the fight is over, the end screen says who won and offers the same seed again or a new one.

## Noise

A windup, a hit and a blow taken make the noise of fighting, which carries 20 m.

## The training dummy

Its brain uses its skills in turn, one every `everySeconds`. It never moves or turns. If it is busy or lacks the energy at that moment, that turn is lost.
