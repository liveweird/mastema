# Rules for the brains

How a brain works is in `docs/design/ai.md`.

- Only `packages/sim/src/brain/index.ts` sees the simulation. The other files there get a `View`. A new way of reading the simulation in it needs a line in `DOOR_READS` in `tests/architecture.test.ts`.
- A brain takes a blow that does not fly only where the line of the hit to the foe that it fights is clear (`middlesSee`, `combat/areas.ts`), a leap from where it ends (`isScreened`, `brain/options.ts`), and creeps no further than the line lasts (`losesLine`). Without the line it comes round where it knows of a way (`goesRound`). `tests/blows-reach.test.ts` holds this in a sample of the halls.
- How one backs away is `backingFrom` and `backingLook` (`brain/options.ts`). For one with a shot `hasRoomBack` asks `isFreeAhead` (`brain/steer.ts`) along them, as its walk does: never give it a shorter distance, or it neither goes nor shoots. A cornered archer draws on whoever its blade does not reach. One that is shut in behind a friend (`isShutIn`) takes its blade and stands: a new way of walking in a fight must keep it standing.
- A brain's shot is `shotOf`: the hardest that is ready, paid for and loosed before its enemy is upon it, else the quickest, else its first. With one shot nothing of this has a say, so the goblin archer does not change.
- A brain counts its arrows by the place of a skill (`own.arrows`), never all kinds together.
- A skill aimed at oneself is no blow: a brain finds it among its `cares` and not its `Move`s, so the index of a `Move` is not the skill's place among the character's skills. A shot is a `Move` with a `speed`: ask `landsOn` (`brain/shots.ts`) when it lands, never `since + windup`.
- A brain opens a door only on a leg of `walkBy` (`brain/doors.ts`): what goes by `steer` alone, as flight and roaming do, never does. Whatever aims after `goTo` keeps the aim that a door took (`out.aims`).
- What a brain feels of its own body, such as its burning and where it last stood in flames (`own.alight`, `own.flames`), it knows as of the tick before. The rule that answers it waits for the reaction.
- A brain asks about fires through `brain/felt.ts` (`untilWay`, `burnsAt`), never through `view.paths`: it adds the fire that the brain has felt and the things by those that it has seen, which the paths do not know. No brain reads `view.seen` but `felt.ts`. Only the way out of the flames leaves them out of the way (`pyreBars`), and asks about its end alone.
- Whether a fire holds a brain from its foe is `view.held`, set once a tick by `isHeld` (`decide.ts`) from `firesHold` (`steer.ts`). Whatever would take it nearer asks that.
- The paths know no fire that is only seen. What a way leads into is for `steer`, and `path.ts` leaves out a waypoint that cannot be passed (`isShutBy`). A change of either runs `test/brain/fire-ways.test.ts`.
- A brain knows of each other as of a tick of its own (`Other.seenAt`), later in poor light. Never reckon that tick from its reaction.
- Nobody commands a group: a brain works out its part from the allies that its own senses show it (`brain/roles.ts`). A sign (`senses/calls.ts`) gives the place of the sign, never that of the foe.
- A brain asks of its floor through `brain/floor.ts`: an edge is a wall to it. No brain throws itself over one: a new move that carries over rims asks `carriesOff` (`brain/throw.ts`) first. It goes by `stride.ts`, as the movement does: never write a second walk for a dodge or a leap.
- Whether a blow reaches from floor to floor is `withinBlowHeight` (`combat/areas.ts`), and a brain asks `isLevel` or `levelBetween`. A new count of others must ask it too.
- What a view states of skills, its own and each other's `Kind`, is learned as the run is built and again by `relearn` as one changes weapon: a new fact of a view that comes of skills goes into `learn` (`brain/view.ts`) too.
- Whom one came with is those of its side that began in its area (`company`). It calls only for them, though whoever of its side hears the call comes, and it knows fear only if it came with someone. Turns and parts go by whom it senses. A room without areas is one company.
