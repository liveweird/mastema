# The brain

What decides the commands of a character that no player controls. The code is in `packages/sim/src/brain/`. How a brain fights is a personality, in `content/personalities/`. Below, a tick is 1/60 of a second.

The goblin should fight like a cautious duellist. It keeps out of reach, circles, waits for an opening, tries a feint, answers what it sees coming, and backs off to win back its energy.

## It does not cheat

A brain is handed a view (`view.ts`) and never the simulation. The view holds:

- its own body, as it is now: place, health, energy, the arrows for each of its shots, whether it holds a torch, what it is doing;
- the nearest arrow at rest that it sees now and could [take](combat.md#arrows), if it has a bow and no arrow for any shot. It does not move, so this is no news of anybody;
- the nearest light that it knows to be [dark](senses.md#dark-lights), if it bears a torch to [light it again](#lighting-again);
- what its senses showed **one reaction ago** (`recall`, see [senses](senses.md)) of every other character, friend and foe, and nothing newer;
- the skills and the size of each kind of enemy, which every fighter knows before the fight, and from the tick on which one changes his [weapon](combat.md#weapons) the skills that he then holds;
- the world query, for walls, and the ways round them. Neither holds characters. Its world has the [doors](#doors) as it believes them;
- the [things that burn](light.md#things-that-burn) of the room, as it knows the walls, and the places of the fires that its character [has seen](senses.md#fires), each from one reaction on.

It acts through the same commands as the player, and pays the same prices.

Three tests hold this. *Blindfold*: what it neither sees nor hears changes nothing about it. *Late news*: whatever happens changes none of its commands before one reaction has passed, unless it touches its body. *Boundary*: `tests/architecture.test.ts` lists what the folder may import, and every single use that its door, `index.ts`, makes of the simulation.

## By stage

| Stage | What it does |
|---|---|
| Unaware | Stands at its post, and turns back to the way that it faced as the run began. One that `roams` walks about and looks for an enemy. One that bears a torch [lights](#lighting-again) first what it has seen dark. |
| Suspicious | Turns to the place it noticed. After 1 s it walks there, up to a fire only as far as it [keeps out of it](#ways-round-walls). If only a sign told it, it then looks about. |
| Alerted | Fights: it scores its options. |
| Searching | Goes to the last place it noticed, and there turns to look about. |
| Gave up | Walks back to its post, or roams on. One that bears a torch [lights](#lighting-again) first what it has seen dark. |

The stage too is one reaction old.

## Torches

A goblin may begin a run with a lit torch in its hand: in a dungeon one or two skirmishers do, none in the first hall ([bearers](../adr/0010-the-generator.md#bearers)), and in a fight those that its `torches` names. Nothing of the rules is its own: it is a [torch](light.md#carried-lights) as yours.

- **By it** it sees further and is [seen further](senses.md#unexpected-lights). It stands at its post with it, and walks no round.
- **In a fight** it lets it fall on the first tick on which it is alerted and fights, for its shield needs the hand. It falls too as it dies, and at a stagger.
- **What it sets alight.** Where it comes down within 1 m of what can [burn](light.md#things-that-burn), that catches, and it is its bearer's doing. Its hand sets nothing alight but a [web](#doors) across its way.
- **Who knows that fire.** Its side from that tick, seen or not, as every fire of its own making: it is no sign to them, and they keep out of it and [fear it](#fear-of-fire) as any. The other side takes the light for a sign. No brain steps clear before it lets go.

## Lighting again

No brain [swaps](combat.md#the-second-hand) what its second hand holds: it lets its torch fall, and never puts one away.

No brain strikes a [flint](light.md#the-flint): a goblin lights a dark light with a torch that burns, or not at all.

A **bearer** in what follows is one that a brain commands, whose weight for `snuff` is above 0, and that began the run with a lit torch in its hand. Nobody becomes one later. Of the goblins' personalities both have that weight. No orc has it, and the bot has not.

- **What it goes by.** The nearest light that it [knows to be dark](senses.md#dark-lights), from one reaction after it saw it so.
- **When.** While it holds its lit torch, is unaware or has given up, and is free. Suspicious, searching or alerted it tends nothing, and a light that goes dark is no sign of anybody. In a fight it lets its torch fall, and as it never takes it up again, a bearer that has fought tends nothing more.
- **How.** It walks there, as it walks anywhere: it opens the [doors](#doors) on its way and keeps out of [fires](#ways-round-walls). It stands where its hand gets at the light with nothing solid between, and asks its hand to light it, which takes the time and makes the noise of the light's `kindle`. Broken off, it asks again once that time has passed. It is no option and has no score, and no number is drawn.
- **Then** it walks back to its post and turns as it stood at the start. An unaware bearer that stands off its post for any reason does so.
- **Two bearers** may go for one light. The one comes to know that it burns again as the other has lit it, leaves off and goes home. Where both would be done on the same tick, the hand gives it to one of them, by [where they stand](combat.md#the-free-hand).

## More than two

A brain knows everyone it has noticed, friend and foe: of an ally it neither sees nor hears it knows nothing. The order of the list decides nothing: ties go by where two stand.

**Company.** It came with those of its side that began in the same [area](../glossary.md) of the room, and in a room without areas with everyone of its side. That is settled at the start, and wherever they go then it stays. It calls only for them, though whoever of its side hears the call [comes](senses.md#signs), and only one that came with others knows fear. Everything else goes by whom it senses: one who joins a fight takes its turn and its part like any ally, and one who is afraid does not feel alone beside it.

- **Whom it fights.** One enemy. The highest stage first, then one whom it sees staggered or recovering within its reach, then the freshest contact, then the nearest. It keeps to its choice for a while (`keeps.foe` in `content/groups/rules.json`), as long as it sees or hears him. One whom it no longer sees or hears is not held to. Its senses do not say that one has fallen: he is only noticed no more, so it can rank him, alerted still, above a living one whom it only hears, for some 100 ticks.
- **What it answers.** The blow that would land first, from any enemy, whomever it fights. It keeps what each is seen to do, so it knows each blow from its start. Its guard turns to that blow. It does not strike while another's blow is coming.
- **Two blows at once.** If a second lands within 0.2 s of the first (the least a guard stays up) from outside the guard's arc, it chooses again, though it had planned to block. A block is then out of the question if it can dodge. If it cannot, a block of one of the two is better than none, and worth less than of one alone.
- **On other floors.** One who stands more than the height of a blow above or below it ([combat](combat.md#height)) is no opening when he staggers, is in no area of a blow and cannot crowd it. He is no ally at the fight and none beside one who is afraid. An enemy up or down there counts as near only if he fights with a bow. A body is in its way only where the two heights overlap.
- **A blow that catches several** of those it sees is worth as much as that many chances at what it is worth for one: `1 - (1 - value)ⁿ`.
- **Where it backs to.** With two or more enemies within `keepDistance` and 1.5 m more, it goes away from their middle and faces it, so that they come into its guard's arc. With one on each side it goes across. `others.ts` answers who is near, who is in an area and who is in the way.

### Parts and turns

Nobody commands a group. Each brain works out its own part, once a second (`keeps.role`), from the allies that it sees or hears within 8 m (`near`) of its foe (`roles.ts`). So two that do not notice each other may both engage.

| Part | Who | What it does |
|---|---|---|
| `engage` | Whoever has no such ally, or none nearer to the foe. An archer does not count as nearer. | Fights as in a duel. |
| `flank` | One with one ally nearer, in the share `flanks` of the times that it comes to be that one. | Goes round to the far side of the foe from that ally, and stays there. When something is in its way it tries the other side, and when both are shut it fights from where it stands for 3 s. On its way a blow has 0.4 of its worth, unless the foe is open. |
| `hold` | Everyone else, and every archer with an arrow for a shot. | Keeps 1.5 m further off than it likes, and puts out lights. A blow has a quarter of its worth, unless the foe is open. An archer shoots as ever. |

**Turns.** A brain begins no blow, shot or feint while it has seen an ally at the fight begin a skill that harms, turned to the same foe, less than `waitsTurn` ago. Each ally beyond the first shortens that by `emboldened`. It asks again just before the blow. Two that begin within a reaction of each other both strike: neither has seen it yet.

**Calls.** A brain calls when it has a skill for it, one of its company that it has not called in this fight or neither sees nor hears, and no enemy within 3 m. It knows with whom it came, but not how they fare: it calls for one who has fallen out of its sight, too. What a call does is a matter of the [senses](senses.md#signs).

**Lights.** One that puts out lights goes to the nearest that it did not expect and that its side did not bring or light, if no enemy is within 3 m of itself, of the light or of the straight way there. In a fight only one that holds back does so, or one that has lost sight of its foe. While it looks for somebody it does so first.

**Fear.** One that came with others can lose its nerve. Its fear lies between 0 and 1 and is made of the health it has lost, its wounds, each ally that it saw fall within the last 10 s, and being alone; any ally that it sees or hears within 8 m, of its company or not, takes that last away and can make it smaller besides, by `fear.ally`, which is 0 now. A fire that it has seen near it adds to the fear of one that [fears fire](#fear-of-fire). The numbers are `fear` and `flight` in `content/groups/rules.json`. When its fear passes its `courage` it takes flight: it shrieks and runs for 4 s, away from the foes that it knows of and most from the nearest. Between two that cancel out it goes across, as the place of the nearer says, and never as the order of the list does. It does not turn back on its way, or it would tremble in a pocket instead of finding that it gets no further. One that has no way out with a foe within 3 m does not flee but fights, and one that is cornered on its way, or gets no further, ends its flight. Then it holds back, whatever part it had, until its fear is no more than its courage. But once it has seen no ally strike for 6 s it goes back, for wounds do not heal and the fight would never end. It runs again only when its fear has grown by 0.1. One that came alone knows no fear, so a duel is as it was.

## Options

It scores fifteen options. The score is what speaks for the option times its weight in the personality. What speaks for it lies between 0 and 1. It then picks at random among those within `randomness` of the best.

| Option | What it does | What speaks for it |
|---|---|---|
| `approach` | Comes to the distance it keeps, or all the way to one who is [out of reach](#stairs-edges-and-floors), or while [something stands in the way](#a-blow-needs-a-line) of its blow. | The enemy is far away, or out of sight, or out of reach and a way leads to him, or something is in the way of its blow. Not while that would lead into a blow, not while [a fire holds it from him](#ways-round-walls), and hardly while it has allies to call or a light to put out: those come first. |
| `circle` | Goes round at that distance, but not into a blow. | It stands at about that distance. Not below or above one to whom a way leads. |
| `retreat` | [Backs away](#backing-away). | It can walk out of reach of a blow, unless an attack of its own holds it. It is resting. The enemy is too near. It fears for its life. |
| `attack` | Its quickest skill. An archer's bow, as long as it has an arrow for a shot and its enemy is further away than its blade and a step, or, when it is [cornered](#backing-away), than its blade. | An opening, or a long wait. Never a shot while a friend is in the line. |
| `heavyAttack` | Its hardest other skill of those that are ready and that it can pay for, or else the hardest of all. Its channelled one all round itself, while two enemies or more are within half a metre of that and it can pay for all of it. | The same, but it risks a long recovery less gladly. For the one all round: that nothing can throw it back. |
| `interrupt` | A skill that interrupts. | It would land before the enemy's blow. |
| `feint` | Starts its quickest skill and drops it. | Its attacks have failed. |
| `block` | Raises its guard. | A blow is coming, and it can pay for the block, or it means to parry and still can. |
| `dodge` | Dodges. | A blow is coming, more so if it would break the guard, and there is floor to dodge to. |
| `treat` | Dresses its wounds. | It has some and a bandage, no blow is coming, and nobody is nearer than `keepDistance` and 1.5 m more. |
| `buff` | Strengthens itself. | It could then use its skill all round itself. Or a blow is coming that it can neither block nor dodge. |
| `fetch` | Goes to an arrow and picks it up. | It has a bow, no arrow for any shot, and has seen one lie that it can take. Less while the enemy is within 3 m of it, and not once it has tried for 10 s. |
| `call` | Calls its company. | One is missing, or it has not called yet. More than an approach, so that it calls before it sets out. |
| `snuff` | Goes to a light and puts it out. | It holds back and knows of one that helps the enemy. |
| `flee` | Runs away. | Its fear has passed its courage, and there is a way out. |

A skill is named by what it is for, so a new enemy needs data only. An attack that starts too far away begins by stepping in.

**When an attack is good.** It works out on which tick its blow would land.

- *Before the enemy is committed*, or while he recovers or staggers: very good.
- *While a blow is coming at it*: never.
- *Into a raised guard*: nearly never. That changes when he has hidden for some 3 s, or when a feint has just drawn the guard out, for then he cannot parry.
- *When his back is turned*, or his guard faces another way: very good.
- *When he dresses his wounds* or makes ready, and it lands before he is done: very good.
- *When he staggers*, the harder blow is the better one, if it still lands in time.
- *Otherwise* it grows with the time since its last attack. So it does not circle for ever.

**A channel of its own.** It stands still from its windup on, whatever it chooses meanwhile, for a step would break it off. Only a dodge or its guard may end it. It breaks off a bandage when an enemy comes near or a blow is coming, and a blow all round itself when nobody is left in it. While it knows of nobody, or has lost him, it dresses its wounds before it does anything else.

**With a bow** (`shots.ts`). Of several shots it takes, among those that it has an arrow for, the hardest that is ready, that it can pay for and that it can loose before its enemy is upon it, if he comes at it as fast as it runs itself. When none is in time it takes the quickest, and when none is ready the first. One with a single shot, as the goblin archer, has no choice. A shot is as hard as the rules make it, its skill's damage and its arrow's ([combat](combat.md#arrows)), and it reckons the guard cost and the stagger the same way. It shoots up and down wherever the line from its eye to the middle of its enemy is free. An archer whose enemy is nearer than 5 m backs away rather than draws, unless it is [cornered](#backing-away): then it shoots as soon as a shot is worth more than trying to get back. From there to `keepDistance` it is content where it stands: if it drew back further, it would lose sight of one who stands in the dark. It does not shoot while the body of a friend whom it sees or hears comes within `clearOfAllies` of the line to its enemy: it goes round until the line is free, unless it is [shut in](#backing-away), and lets the bow down for one who walks in before it is committed. When none of its shots has an arrow left it fetches one that it has seen and can take, of any of its kinds, and remembers where. Meanwhile it keeps no further off than its blade needs, so if it knows of none, or its enemy stands within 3 m of it, it draws that. One that it cannot get at in 10 s it leaves alone for as long. What became of a shot does not count as a failure.

**Against a bow.** A brain reckons with a shot as with a blow that lands later, by the time of flight over the distance. It answers with its guard or a dodge, or it goes on circling when that takes it out of the line after the archer can no longer turn. A committed shot whose line passes it by is no threat. To stay away is no way out of a shot, so an archer keeps nobody from coming on. A shot from one it does not see it does not answer.

**What failure teaches.** An attack that a guard stops, or that meets nothing, counts as a failure, and a parry counts for three. One that breaks the guard changes nothing. One that gets past it, from the side or from behind, is a hit. The more failures, the more it feints and the less it risks a long recovery. A hit wipes them out, a feint takes one off, and so do 3 s.

**Rest.** It rests from when it has too little energy for its quickest skill and a dodge until it has three quarters of it again. While it rests it attacks only into openings, and a stagger is always one.

### Backing away

It backs from its enemy, or from the middle of all that are nearer than `keepDistance` and 1.5 m more, and turns to them. With one on each side it goes across. Its walk looks three of its radii back, and no walk looks further than 1.2 m: 0.9 m for a goblin, 1.2 m for an orc and for the bot.

**Cornered.** Something is so close behind it, a wall, a shut door, an edge, a fire or a body, that `retreat` is worth 0.4 of what it was. How close that is turns on whether it has a shot.

- **With a bow and an arrow** it is what turns its walk aside: the test asks the same way and the same length (`backingFrom` and `backingLook` in `options.ts`). So one that is not cornered goes straight back. When the test looked less far than the walk, an archer in an alcove stepped from side to side for minutes: it could not go back and did not count as cornered.
- **Without,** 0.6 m, though its walk turns off the straight way from further off.

**A cornered archer draws** on whoever its blade does not reach, unless it is shut in. Else its bow is for one who is further off than its blade and a step. Within that step the blade is often worth too little to be chosen, and it did neither. While the bow is not ready again it does not take the blade instead.

**Shut in behind a friend.** A friend is in the line of its shot, and no way is open behind it or to either side: each of the two ways across the one that it backs is looked at as far as that one. Then it looks for no shot. It stands and looks at its foe, stabs him once its knife reaches, and waits its turn as ever. It answers a blow with its guard or a dodge, and takes no step out of the way of one. `approach`, `circle`, `retreat` and `snuff` are worth nothing: `it stands its ground behind its friend`. As soon as the line is free or a way opens, it is an archer again. It asks this only of a foe whom it sees on its own floor, and only one with a bow, an arrow and a blade can be shut in. One who has only one side open is not, nor one who stands in a fire: it walks out.

### A blow needs a line

A blow lands only where the middle of the striker's body has a clear line to the middle of the other ([combat](combat.md#hits)). Its eyes may look over what stands on that line: the bowl of a fire, the lip of a dais, the side of a stair.

- **No blow without the line.** A blow that does not fly, and a feint of one, is worth nothing where no line leads to the middle of the foe that it fights, where it knows him: `something stands in the way of its blow`. For a leap the line is asked from where the leap ends (`throw.ts`). It asks once more just before it strikes, and in a blow without a leap it does not creep on where the next tick would lose the line. It does not foresee what moves after that: he may step behind something while the blow runs. Nor does it ask about others whom a blow all round would hit.
- **It goes round.** With no line from where it stands, and no arrow to loose, coming nearer is worth much, and it does not stop at the distance it keeps: it walks its way round to him. One who holds back stays where it is. Where it knows of no way to him, coming nearer is worth nothing: `there is no way to him`. It takes that for a few seconds and then tries once more (`path.ts`).

`tests/blows-reach.test.ts` asks a sample of the places of the halls.

## When it decides

- Every `decideEvery`, offset by its id, so that not all brains think on the same tick.
- At once when a blow first shows, when the enemy begins to stagger, when its own action ends and when a planned answer is over.

It asks for a skill once for each choice. If that is refused, because the enemy is no longer there, it waits for the next.

## Answers

It learns of a windup one reaction late. As it knows the skill, it then knows to the tick when the blow lands, and plans its answer for a tick. A windup that it first sees part-way, say because he steps out from behind a pillar, it takes to have just begun. So it answers that one too late.

- **Block**: as soon as it can. A guard raised by a new press parries for its first 12 ticks, and a block is planned so that these are over when the blow lands. If it learns of the blow too late for that, a block is out of the question. A guard that comes up within 45 ticks of the last, or out of a windup, opens no such window and can come up at any time.
- **Parry**: 2 ticks before the blow. When a blow first shows it draws, by `parryShare`, whether it means to parry it. Only then does it, also when a block would break its guard: a tired one parries no more than a fresh one. A parry that it means to make is worth as much to it as a block, and more than a dodge, unless its guard would break should the parry fail. If it means to and cannot, because its guard has only just come down or it is winding up an attack, it blocks if it still can. After a parry it keeps the guard up until it has seen what came of it, one reaction later.
- **Dodge**: also 2 ticks before the blow, to the side or back, wherever there is room and no edge.

Each is off by up to `timingError`, so some parries and dodges come too late. For a share of the blows, `lapses`, it does nothing. If the enemy drops the attack, it drops the answer.

A windup of its own that is not committed can still be dropped for an answer. Raising the guard then is a feint, so that guard only blocks. If the feint would end after the blow, it does not try.

## Finding its way

It goes straight, or for the next waypoint of its way round the walls. If a wall, an edge, or a body that it sees or hears, is less than 1.2 m ahead, it takes the free way nearest to the straight one, and keeps to the side it has begun to go round. The enemy it fights is not in its way, nor is a body that stands on the place it walks to. Bodies still block: it goes round only those it knows of, and three can close a ring.

### Stairs, edges and floors

A brain reckons with its floor (`floor.ts`). It sweeps at one height, as on a flat floor, and asks every 25 cm along what that left free for the ground under its middle, by the movement's own rule.

- **A stair is no wall.** It follows the treads up and down.
- **An edge is a wall**: where it would leave the ground, unless it hangs on a rim already and gets no further from it. Before an edge one that circles turns round only if the other way is free, or it would tremble on a narrow walk.
- **It never throws itself over one.** A dodge or a leap carries on where a walk stops, so the brain asks where it would take the body: by the movement's own move (`stride.ts`), tick by tick, with its sweep, its slide and its footing (`throw.ts`). None is taken in which a fall begins, or that ends on a rim on which the body hangs. Where the straight way is open floor at one height, it does not walk it tick by tick to know what happens with nobody there. With nowhere to dodge it keeps its feet. A blow that leaps is not chosen, and while its windup is not committed it is dropped.
- **Who is in the way.** It asks with nobody there, for whoever stands there may step out of the way, the one it fights too, and then with all that it sees or hears where they stand, for one may send it aside. One who moves into the way meanwhile it cannot reckon with.

**Out of reach.** An enemy whose feet are more than the height of a blow above or below its own is out of reach, unless it has a bow and a free line. It does not strike at him. It goes by its route to where he is, and does not stop underneath. Where no way leads there, or only one that ends below or above him, it does not wait at the foot: it circles and draws back as before, and looks for him on its own floor once it has lost him. It takes it for 5 s that there is no way, and then tries again. The same holds for an arrow to fetch and a light to put out, with the reach of a hand. Where one that circles cannot get at him, both ways round are often shut: there it turns to the other way once a second at most. So does one that [holds back](#parts-and-turns) until its turn comes, which also stands before whatever is in its way: behind a friend in a passage it would else shake on the spot. One with a bow does neither, for it has to go on until it finds a free line.

**One who hangs on a rim** further out than its own body would hang has, to its body, nothing under him but the floor far below. It does not go down to stand there: it asks for the way to the ledge beside him, at his height, and strikes from the edge of it. The place of a [sign](senses.md#signs) is that of the sign, such as a flame held up, and never the feet of a foe, so it takes no sign for one who hangs.

### Ways round walls

A brain asks for a way when it walks to a place where it believes something is: a noise, the place where it searches, its post, and the enemy that it comes to. Never to where the simulation knows him to be. `path.ts` holds the rules of the asking:

- **When.** Only on its turn, the tick on which it scores (`decideEvery`). Only if a wall or a fire is in the straight way, or it does not see the place and that is more than 3 m off.
- **How often.** Once in 30 ticks at most. It asks again when the place has moved 1 m or to a height more than a step off, when a wall or an edge has come between it and its waypoint, and at the end of a way that was cut short. Where there is no way to a place at its height, as to a thing on a tomb, it asks for the place below at its own height. That there is no way it takes for an answer until the place has moved, or for 5 s where it goes by it (see above).
- **Walking it.** A waypoint has a height. It is passed within 5 cm and within a step of its height, but while the body does not walk straight from there to the next one, though it would from the waypoint itself, it goes on to the waypoint first. Or it is left out once the one after it is straight ahead, or once it has to walk round a body that stands on it. A way that is only the straight one it walks without the waypoint, to where it now believes the place to be. With a clear straight way to a place that it sees, or that is 3 m off or less, it drops the way. So it does with one that it has not gone by for 30 ticks.
- **What it keeps.** The waypoints are plain numbers in its `Mind`, so the hash counts them.
- **Without a way** it goes straight and steers, as it does where the paths were not built for its radius or the simulation was given no boxes.

**Fires.** A brain knows where the pyres burn, as it knows the walls. No way leads through one, and it does not walk, back away or dodge into one, unless it is hemmed in. A place inside a fire counts as reached at the edge. One who is in a fire walks out by any way that leads away from its middle. A fire is one only [at the heights where it burns](light.md#fire-that-burns): none shuts a way over it or under it. A way looks at the heights that it passes. Where no way is asked for, the brain takes the heights from that of one end to that of the other, and a body as tall as the tallest.

**Fires that it has seen.** Of the fire of a [thing that burns](light.md#things-that-burn), however it caught, a brain knows nothing until it [sees its light](senses.md#fires) or stands in its flames. From one reaction after it saw it, it takes every thing whose flame is within `fire.share` (2.5 m) and `fire.rise` (1.2 m) of that place to burn, the whole pile, whether or not each does. A [door](#doors) is the exception: it has a light of its own, so only one seen within 0.5 m of its middle counts. Each is a circle about its flame, as far out as that fire reaches its body, or farther for one that [fears fire](#fear-of-fire). It keeps out of them as out of a pyre, but no route knows of them: it only steers round them. A fire that a wall hides from its body is none of them and bars nothing there, unless its flame is within `fire.share` and `fire.rise` of that of a fire that no wall hides, for in a pile one thing hides another. A waypoint of a route that it cannot pass by, in such a fire, in among the fires of one lot, or on a side of one where there is no room to go on, it leaves out, where nothing but what burns stands between it and the next. A place inside one counts as reached at the edge, so one that saw only the light comes up to it, though no way leads to its flame, and looks about from there. It keeps them until it [forgets the fire](senses.md#fires).

**Flames.** One that stands in flames, a pyre's or a thing's, and has felt them for its reaction runs out of them, before all else that it could do: away from the flame as straight as it can, by a way that is clear as far as [the rim of that fire](light.md#fire-that-burns), along a wall where that is all there is. The fire that it stands in does not bar that way, nor does one that it remembers, but where some way ends in the flames of none of those it takes such a way: out of one and into the next it would go to and fro between two. It runs only while it is free: what it has begun it ends, and a blow that steps in may carry it into flames, as into a pyre. With no way out it does as before.

From one reaction after it first felt them it keeps out of that fire as out of a pyre: a circle about the flame, as far out as that fire reaches it, for as long as the longest thing of the run burns, whether or not that one still does, but for [a door](senses.md#fires) that it knows to burn no more. Coming into the same fire again, it has that memory at once; another fire takes a reaction of its own. It keeps one that it felt, the nearest flame of its last tick in flames, beside those that it has seen. Where no way is free it stands before a fire that it remembers. So in a doorway such a circle can bar the way for a while after the fire is out. Walking close against a body, it may still slide along that into the circle. A post in it counts as reached at the edge, and one that is unaware stays where it has stepped to, unless it [bears a torch](#lighting-again). It never steers the player's character.

**No leap into a fire.** It does not begin a blow whose leap would end in a fire or cross one, a pyre's too, nor go on with one before it is committed: `its leap would carry it into a fire`.

**Before a fire.** Where a fire that it remembers is the first thing in the straight way, and no wall stands between it and that fire, it goes round it. Fires with less than 0.5 m between them are one lot, which it goes round as one. It takes the side that is less of a way round, unless only the other has room abreast with no wall before it, and keeps to it while it is within 0.25 m of the room of a fire. A side that it took at a wall or a body does not count as taken at a fire. It turns up to 100 degrees off its way, or along the rim. With no such turn free it takes the other side only before it has taken one, so that it does not pace. With neither it stands, and takes no way back. A walk to a place in a fire goes straight up to it. So does a way whose next waypoint lies in one, but where more of the way follows, there is room abreast on the side of that waypoint and the way goes on from there: then it goes round by that side, and where it cannot, or has just gone by the other, it stands. No route knows of these fires: where the only way round is one that neither a route nor these turns find, it stands until it sees the fire out.

**A fire holds** it from its enemy while one stands in its way to him, as far as a walk looks: along the way that it keeps to him, or, without one, the straight way where that meets no wall first. Of what stands there only the first thing is looked at: behind a thing that it keeps out of, a wall is not seen. And either he stands in that fire and it has walked up to it, or he does not and there is no room abreast of it on either side or no turn round it is free while it is the first thing in the way, or the way that it keeps leads into it, not past it, and it has walked up to it. One who stands in another fire is walked for round this one. Then coming nearer is worth nothing, `a fire keeps it from him`, and so is a blow or a feint that would need a step. It stands, and when it circles it stands too and turns round at most once a second. So it does where a fire is in the way of its circle. An archer shoots over the fire. So in an open hall it goes round by the short side, and before a gap that a fire bars it walks to the jamb and stands until it sees the fire out.

**Burning.** One that [burns](light.md#creatures-that-burn) rolls it out with a dodge, and before all else that it could do. It goes by what it feels itself: that it burns, and where and when it last stood in flames, which holds for the fire of a thing too. So it rolls once it has been out of them for its reaction, away from that place, or to a side where that way is shut or leads over an edge. One that never stood in flames, as one whom a burning arrow set alight, rolls backwards, once it has felt the burning for its reaction. In the flames it does not, for a roll that ends in them would set it alight again. It needs what any dodge needs: the energy, a body that may dodge and is free. How much its personality thinks of dodging blows has no say in it. That another burns is nothing to it. A touch is enough to burn: one that is out and rolls within 1 s of catching loses no health, but it has paid its dodge, and one that [fears fire](#fear-of-fire) takes flight.

**What has burnt out.** A barrel or a crate that has [burnt out](light.md#things-that-burn) is gone, but no route learns of it: a way goes round its place for good. A brain walks over the heap wherever it walks straight, for it asks of the world as it is whether the straight way is clear (`straight` of the paths): to what it sees, to a place within 3 m that it does not see, and past a waypoint to a later one.

Roaming has no place that it makes for, and backing away and circling have none either: they only steer.

`packages/sim/src/paths` answers `PathQuery.route` with up to 16 waypoints for a body of one radius ([ADR 0008](../adr/0008-path-finding.md)).

- **The grid.** The room in cells of 0.25 m. A cell holds a **node** for each height at which a body can stand over its middle: each top that has no other within a step above it. Most cells have one. The boxes of the setup give the nodes, the same for every body. A cell with nothing under it has a node at 0. The grid is no state of a run and is not hashed.
- **Free.** Each body radius has its own grid. A node is free when no box in the way of a body at that height comes nearer to the cell's middle than the radius and 5 cm, no fire burns a body at that height there, and there is no drop within 5 cm, whatever the radius: under each corner of the square of 5 cm about the middle lies a box whose top is no more than a step below the node, or higher. So one who passes a waypoint on a rim or beside a stair still has ground under its middle.
- **Links.** A body steps from a node to one of the eight about it when the movement's own rule takes it there and back: up or down by at most a step, over no edge, and with room at a new height. A step across needs both steps beside it. A stair needs nothing of its own.
- **The straight way first.** Where a body with 5 cm to spare walks straight to the goal and arrives at its height, the goal is the only waypoint.
- **The height of a place** is that of the ground that a step reaches from it, and else of the ground below: a thing in the air counts as what lies under it.
- **The ends.** A place meets the nearest free node that it walks to straight. A place where the body cannot stand meets the nearest free node of all within a step of its height, shut parts left out. The goal is the last place of a way only where the body also walks from the node to it: onto a rim, where one may hang, no walk goes, and the way ends at the node.
- **Shut parts.** A part is a group of nodes that links join. A pocket is a part that no link leaves, though the body walks from it into a larger one. A perched part lies wholly on top of other things, such as the rim of a tomb, and is not the open floor. Where the two nodes have no way between them, one of the places takes a node that has, and failing that both take a node of the open floor. That is the part with the most nodes on ground and on top of nothing else, and of parts with as many the largest: so neither the space outside the rooms, which is over nothing, nor the tops of things count.
- **The search.** A* over the nodes. A step costs 10, one across 14. The node that promises the shortest whole way goes first. Ties go by the cost so far, then by the node number.
- **Pulled straight.** A waypoint is dropped where a body walks straight from the one before it to the one after it, and arrives at that one's height.
- **Both ways alike.** A way is worked out from the same end whichever way it is asked, so the way back is the same way.
- **No way** is 0 waypoints: the goal is walled off, or lies on a ledge without a stair. A body that is already at the end of a way gets one waypoint, where it is. A way of more than 16 gives its first 16.

### Fear of fire

A character states `fearsFire`: `keeps`, `near` and `fear`. The goblin skirmisher and the goblin archer keep 3 m, and fear a fire within 5 m by 0.25. All others state 0, both orcs too: to them a fire is only what burns. A run without any fire states nothing of it. It is a number of the character, not of the personality, so the same brain plays a goblin and an orc.

- **Oil.** No brain throws a flask. One heeds no dark [pool](combat.md#oil): it walks over it, beside a fire too. One that burns is a fire as any other, which it keeps off or not by the same rules. It knows where each pool lies as it knows the walls.
- **It keeps off.** The circle of a fire that it has [seen](senses.md#fires) reaches `keeps` from the flame, where that is farther than it burns. It goes round that far, and comes to look that near. A fire that it has only felt, and a pyre, are as wide as for anyone.
- **It gets out.** One that stands more than 0.3 m inside such a circle runs out of it as soon as it is free, before all but leaving flames, rolling and fleeing: away from the flames, each counting alike, or 60 degrees aside, first to the side to which it looks, but never a way that brings it nearer to one of those flames. Hemmed in, by walls or by a body, its foe's too, it does as before. It does not run from a fire with a wall between that and its eyes.
- **It strikes from the edge.** Where its foe stands inside the circle, it walks straight up to the edge and stands there, and that circle does not hold it from him before it is that far. Another in its way it goes round. A blade that reaches from the edge strikes. It walks and leaps no farther in. So fire is a wall and no safe place.
- **It loses heart.** One that came with others fears more by `fear` while a fire that it has seen is within `near`, walls or not, so a hurt one flees sooner. One that came alone knows no fear: it keeps off and stays.
- **Burning, it runs.** As it rolls it takes [flight](#more-than-two), whoever it came with, and where it cannot roll it does so once it is free. Not anew before that flight's time is over. With no foe whose place it knows, it runs from where it last felt the flames, while it remembers them. With no such flame, one that took flight as it burned runs backwards, looking as it did, and one whom fear alone drove stands.

`tests/fear-of-fire.test.ts` asks this with the numbers of the game: a crate that burns in a doorway holds the goblins off and lets the orc through, and for all that they are not harmless. One that sees it put out comes on at once, and one that does not see it keeps away no longer than it remembers.

### Doors

A [door](combat.md#doors) is there for a brain as it [believes](senses.md#doors) it to be. Its world has the walls and the doors that it takes to be shut, so it steers round one, is cornered against one, draws no arrow and dodges not through one. Its ways know of no door: a route leads through every doorway, for a brain can open every door.

- **It opens the door that its way leads through** (`doors.ts`). Wherever it walks for a place, it looks 3 m ahead along the leg that it walks. A door there that it takes to be shut, met before any wall, it opens, unless the place that it walks to is on this side of it: it looks at the handle, walks straight at it until its hand gets there, stands and asks, once, and waits the time of the work. There is no option and no weight for it. Where its walk to the handle would take it into a fire that it remembers, it waits there and looks at the handle; a hand that reaches from outside may still open the door.
- **Who does.** One who comes to his foe, looks into a noise, answers a call, searches, goes to an arrow or a light, or goes back to his post. One who flees or roams does not: to him the door is a wall.
- **Several** who come each lay a hand on it, if it is in reach. The first that is done opens it, and the others walk on.
- **No brain shuts one.** The rules see to it: the hand of a character that a brain commands finds no work at an open door.
- **Before a door that burns** it waits. A door [burns](light.md#doors-that-burn), as far as a brain knows, where it has [seen](senses.md#fires) a light at the door itself, from either side, or has felt the flames there. A fire near a door says nothing of the door. It looks for such a door farther, by what it keeps off a fire, comes as near to it as it keeps, looks at the handle and does not ask its hand: a goblin waits 3 m off, an orc at the flames. While it is more than 3 m off it steers, round a friend who waits there and before another fire as anywhere, and from there it goes straight. Of a door that it has both felt and seen it keeps off what it keeps off a seen one. While it waits it is [held](#ways-round-walls), and coming nearer is worth nothing, `it waits for the door to burn through`. It goes on once the door is gone. One that does not know walks to the handle and finds no work, and if the flames burn it there it steps out and remembers them.
- **No brain sets a door alight.** Only a hand that no brain commands finds that work.
- **A web across its way** it cuts as it opens a door, or [burns](combat.md#burning) with a lit torch in hand. A web over a thing is nothing to it.
- **No brain sneaks,** so a brain's door is always the loud and short one, never the [quiet](combat.md#doors) one.
- **It does not cheat.** It learns that a door is shut, or open, by seeing it. Unlike all that it learns of characters, this reaches it on the next tick, with no reaction between.

## A personality

| Key | What it changes |
|---|---|
| `weights` | How much each option counts. 0 rules it out. |
| `reaction` | How late it learns of everything. |
| `decideEvery` | How often it scores. |
| `randomness` | How far below the best it may choose. |
| `parryShare` | The share of the blows that it means to parry. |
| `timingError` | How far off a planned answer may be. |
| `lapses` | The share of blows it does not answer. |
| `courage` | How brave it is, from 0 to 1: the higher the braver. It is how much fear it bears before it flees, and the braver, the less health it has left when it starts to back away: see below. |
| `keepDistance` | How far away it likes to stand. |
| `roams` | Whether it looks for an enemy it does not know of, or stands at its post. |

| `waitsTurn` | For how long it leaves a foe to an ally that has just begun a blow at him. |
| `emboldened` | How much shorter that is for each further ally at the fight. |
| `flanks` | The share of the times that it goes round behind a foe whom an ally engages. |

**Courage.** A brain backs away below a share of its health of 0.4 × (1 − `courage`) / 0.6. That is 0.67 at a courage of 0, 0.4 at 0.4, the number of the goblin and of the bot, 0.1 at the orc warrior's 0.85, 0.03 at the brute's 0.95 and never at 1. The goblin archer's 0.3 makes it 0.47.

The bot's keys of fighting in a group are all 0, so it takes no turns, calls nobody and flanks nobody. A skill aimed at oneself is no blow: the view lists it among the `cares`, or as the `call`, not among the `moves`. Nor is one that harms nobody, gives nothing and looses nothing, such as one that only [quenches](combat.md#quenching): the view does not list it at all, so no brain uses it.

The goblin keeps 2.8 m away. A Cleave reaches it at 2.5 m, and its own Lunge carries further than that.

The numbers in the code (`options.ts`) say what a brain makes of a situation, and are the same for all. What makes one fighter differ from another belongs in its personality.

## The orcs

They are data, and fight by the same brain.

- **The orc warrior** keeps 2.6 m away, blocks much and means to parry one blow in three. Its Hew is its `attack` and its `feint`, its Shield Punch its `interrupt`.
- **The orc brute** keeps 3 m away, hardly blocks, never parries and never dodges. Its Backhand is its `attack`, its Slam its `heavyAttack`, and its Sweep the same while the Slam is not ready or costs too much.

Both roar to call their company, and so never when they came alone.

The orc warrior does not yet do what [M3](../milestones/m3.md) asks of it, to strike mostly while its foe recovers. When its Hew still recovered for 36 ticks, about 2 of its blows in 10 found the bot recovering, and 2 more found him staggered. Its Hew winds up for 29 ticks, a Cleave recovers for 27, and the orc sees it 18 ticks late.

## The bot

The bot measures how hard a fight is. It is this same brain in the place of the player, and it knows only what the player's senses show it. Each class has its own file in `content/personalities/`. The Warrior's is `average-player.json`. It is frozen and a test pins it. M3 added the keys of fighting in a group to it, once, and changed no number that it had.

Its numbers describe a person of average skill who understands the game: he reacts after 0.28 s, misses one answer in ten and means to parry one blow in four. He sees a Stab too late to block it, so he parries it when he means to, and else dodges it, steps back or takes it. **It is frozen.** The goblin is tuned to the bot and never the bot to the goblin, and a test pins the file's hash.

`make difficulty` measures each kind of fight in `apps/game/test/difficulty/kinds.ts`, 2,000 fights with fixed seeds each but for those [only watched](#another-class), and prints a line for each. A fight that is not over by its time-out counts as not won. A nightly workflow runs it too. The [levels](levels.md#measured) that are not Normal have watched lines of their own.

| Kind | Who | Time-out | The bot is to win | Can fail the run |
|---|---|---|---|---|
| `one-goblin` | The duel. | 90 s | 80 % to 90 %, with 3 % at most timed out | Yes. |
| `two-goblins` | Two skirmishers. | 150 s | 40 % to 50 % | Yes. |
| `three-goblins` | Three skirmishers. | 150 s | 5 % to 15 % | Yes. |
| `orc-warrior` | One orc warrior, in the duel room. | 90 s | 55 % to 65 % | Yes. |
| `orc-brute` | One orc brute, in the duel room. | 90 s | 55 % to 65 % | Yes. |

The table above is the Warrior's. The groups and the orcs are the fights of `content/fights/`, which also say their time-out, and `?fight=` plays them. `ambush`, `warband` and `lair` are set in the catacomb and are not measured. Each group kind has two halves of 1,000 seeds. In the second an archer stands in for one of the skirmishers.

- `reports/difficulty/<kind>.json` holds the lengths, how often each side did what, how often each skill hit and the damage it did. A block that breaks the guard counts among the blocks. When two blows of one tick take the last health, the one listed first is credited with it.
- `make check` runs 100 duels, 60 fights of each group kind, 40 of each orc, and 100 of the Rogue and of the Hunter each, as a net for breakage.

**The run through the halls** is watched: it has no band and cannot fail. The bot fights the groups that the table of the kind of dungeon puts into its halls, in their order and with one health, each in the room of the duel (`difficulty/run.ts`). It does so 400 times for each number of halls that the generator lays, face to face and with a first blow. With the blow the first of each group, as the table lists it, begins less the damage of one Overhead Smash, by its resistance. It is the damage alone: no wound, no stagger, none of the Warrior's time or energy, and nobody is surprised. Health and bandages go from hall to hall.

What it does not say: there is no sneaking, no door, no side room and no walking between the halls. So wounds and bleeding are not carried to the next hall, and nothing is found on the way. And the bot is not the player.

**The way through whole dungeons** is watched too (`difficulty/whole.ts`, `apps/game/test/whole-way.ts`). The dungeon is the game's own, with everyone in it awake. While somebody whom the player knows of is alerted to him, the bot commands him (`handOver` of `@mastema/sim/testing`). Else a script walks him, opens the doors, dresses his wounds and picks up the torch that the bot let fall. It is run twice:

- **By the way out,** 400 seeds: the shortest way to the grate, side rooms left out. He can die. This says how often the bot gets out, and to whose guard it falls.
- **Through every room,** 100 seeds: every room and every treasure, then the grate. He cannot die, so this says how long a run is, how much of it is fighting, how often fights run into each other and how many guards live.

A fight that lasts 5 minutes is given up and printed with its seed. No band, no gate. The proof (`check:dungeons`) takes the same way through every room on 80 seeds and can fail.

What it does not say: how long a person takes, for the script knows the way and never looks about. Nor how a person fares: the bot does not sneak, gives no first blow that it could choose, does not fall back to a door, and fights the same after it has lost as before.

**With potions,** for each class. `by the potions`, 100 seeds: into the side rooms that hold a [potion](combat.md#potions), and then the way out. He leaves the treasure, drinks what he finds and can die. `way out with two potions`, 400 seeds: the way out with two from the start, which on Normal no run of the game gives him. Until he first drinks it is the way out of the same seed step for step, so against that line it says what two potions are worth to him. He drinks between his fights, when at least as much health is missing as a potion gives back. On [Easy](levels.md#what-the-player-gets) a run does give him two, so the ways out of that level drink as this one does.

What it does not say: he never begins to drink while he is hunted, for then the brain has him, and no brain knows a potion. A person who gets away for a second can. And it says nothing of [elixirs](combat.md#elixirs) and of what the guards [drop](combat.md#drops): he leaves both where they lie, and no line counts the potions among them.

**The Rogue and the Hunter go by the way out too,** on the same 400 seeds, each in two ways. Everything above holds for them, the bot being that of the class. What a class does besides is in `difficulty/habits.ts`.

| Lines | How he goes |
|---|---|
| `rogue way out`, `hunter way out` | From the dark, as the class is meant to be played. |
| `rogue way out with torch`, `hunter way out with torch` | As the Warrior, with his torch in hand and straight on, to see whether sneaking pays. |

The Hunter picks up his arrows and bolts in both, after a fight: those that he has seen lie or has loosed himself, within 12 m of where he fought or shot, while his quiver has room. A round takes 45 s at most, and what he does not get in it he leaves.

From the dark:

- **No torch.** He lets it fall on the first tick and never takes it up. The dungeon's fires light the rooms.
- **He sneaks where a foe may be** (`difficulty/sneaking.ts`). A room is cleared once he has been through it, the one that he began in from the start, and knows of no foe in it that he has not seen lie dead. In every other room he sneaks, and from 3 m before the door of one. Else he walks. Whoever sneaks works a door quietly.
- **He opens on each that he sees unaware** (`difficulty/openings.ts`). While nobody hunts him, he is free and his opening skill is ready, he takes the nearest foe that he sees, or hears in a clear line and then turns to for up to 1 s. On it he makes the opening of his script, the stalker's Backstab or the sniper's Aimed Shot, taking the places where the foes stand as he begins. A foe who turns, moves or does something has noticed him, and the bot has him for 2 s, and on for as long as somebody hunts him.
- **He is never held up.** Where there is no way behind a foe (the Rogue), where he gets no further for 3 s or has not struck after 60 s, or where he does not come to see it, he lets it be and goes on by the way out, as he does with one who noticed him. Once he has fought, he may try it again. The lines count those that he could not open on and name their seeds.

Their lines say besides how long all runs took, how many openings were tried and came off, what is left of each quiver at the end and in how many runs one was empty.

What these do not say: a person waits, watches a guard's back turn, comes round another side, puts out a fire or goes back to a door. The script does none of that. It tries from where it first sees a foe and else walks on.

A change of the brain changes the bot as well as the goblin, so measure after each. The bot is one kind of player. For the others, such as one who only repeats one skill, play or script them.

The goblin and the costs of the skills were tuned together, with three aims in this order: one who only Cleaves loses most fights and no other single trick wins more than the bot, each of the goblin's verbs shows in a third of the fights or more, and few fights are very short or very long. What came of it:

- **A block is cheap for it and a Cleave is dear for him.** A blocked Cleave costs the goblin 10 of its 80 energy and him 20 of his 100, and he recovers for 0.45 s. So it blocks and still has the energy to strike back at once: after seven blocks in ten the next blow that lands is its own. With a block at 30 it had nothing left to strike back with, and one who only Cleaved won 78 % of his fights. Then he won about 10 %, and since the goblin was slowed about 40 %.
- It means to parry four blows in ten (`parryShare`), more than the bot, and misses one in twenty (`lapses`). It does not need to parry to live: of the blows that meet its guard it blocks more than it parries.
- **It has 80 energy and parries four in ten,** not 70 and three. Since a parry of an enemy staggers for 0.9 s and a held guard costs energy, it had lost ground: the Rogue whom it caught won 84 % and not 78 %, and one who only Cleaves 52 % and not 40 %. A quicker Lunge made it worse: it then took the Lunge and not the Stab into that short opening. More energy alone helped it little, and more parries alone weighed on the Warrior. With both, the two win 75 % and 37 %.
- A Stab and a Lunge cost it little, so that it can strike after it has blocked.
- It chooses twice as often as the bot (`decideEvery`), so it uses openings.
- **It stands its ground.** The user's first playtest said: "my character is sluggish, while goblins have a further range and keep dashing out of my range immediately". The bot had hidden that, for it times its blows to the tick. One who sees 0.25 s late and strikes at the edge of his reach hit only air with 48 % of his Cleaves. So the goblin now walks slower than the Warrior (2.8 against 3.3 m/s), seldom backs away or dodges, and a dodge costs it 40 energy and 0.3 s on its feet. Its Lunge carries 1.4 m and not 2. It answers with its guard and its parry instead. The same player now hits air with 13 %.
- It would rather attack than circle, so that a player who waits behind his guard gets no rest.

The groups and the orcs were tuned after it, with numbers that the bot's duel does not feel: it stayed as it was to the last fight. A person can whirl in a duel, though, and there Whirlwind reaches further too. It is no trick: a script that did nothing else won none of 300 duels. The bot alone misleads, so two scripted players were asked as well: one who sees 0.25 s late and goes at the nearest, and against the brute one who waits out of its reach and strikes only after a blow.

- **Goblins take real turns.** One leaves the foe to an ally for 4 s after the ally's blow (`waitsTurn`), however many they are (`emboldened` is 0), and goes round behind him 3 times in 10 (`flanks`). So a fight against several is one duel after another, with a threat at the side. Before, the Lunge did more than half of all harm against two skirmishers, and the late player won 2 fights in 100; now he wins about 12.
- **A shout is an opening.** It takes 0.4 s and leaves the goblin open for 0.8 s. It is the best moment to run in.
- **Allies do not make them bold** (`fear.ally` is 0): one that is badly hurt runs, though its friends are near. Being alone frightens nobody more than its courage, or an unhurt goblin would run.
- **Whirlwind reaches 2.6 m,** as far as one that waits its turn comes in. At 2.1 m the bot found use for it in fewer than one fight in ten against two.
- **The brute's Sweep reaches 2.5 m and not 2.8, and it has 185 health and not 160.** So one who steps back from a blow and then strikes once wins more often (73 % in a trial at 180 health, 51 % before), while the bot stays in its band.
- **The Hew reaches as far as the Cleave** (2.2 m), and the orc warrior recovers from it sooner.
- **The Hew winds up for 0.48 s and does 31 harm,** not 0.6 s and 28. Since a parry of an enemy staggers him for 0.9 s and not 1.2, the slower Hew came too late after one, and the bot won 85 % and not 60 %. More health or a quicker eye for the orc cost the Rogue far more than the Warrior. So its armour tells them apart: it takes 0.7 of a cut, which the Warrior's blows are, and 1.1 of a thrust, which the Rogue's are.

`apps/game/test/difficulty-smoke.test.ts` holds the first of these for one who only Cleaves.

### Another class

**The Rogue** has the Warrior's five kinds, `rogue-one-goblin` and so on, against the Warrior's foes, and bands of his own, which the user set. A Backstab from the dark kills a goblin and all but kills an orc warrior, and that is meant: so a lone foe who has not noticed him has no band, and he is held to how he does when it catches him. His bot is `average-rogue.json`: it is the frozen file, but that he is less ready to guard. When he circled and dodged half as much again, he won 72 % of his fights with one goblin face to face rather than 92 %.

| Kind | He is to win |
|---|---|
| Two goblins, opened from the dark | 60 to 75 % |
| Three goblins, opened from the dark | 5 to 15 % |
| The brute, opened from the dark | 55 to 65 % |
| One goblin, face to face | 70 to 80 % |
| An orc warrior, face to face | 50 to 60 % |

What holds him there, each found by trying: **sand blinds for 2 s**, not 3, which costs him most when he is caught by one; **a cut hurts him 1.7 times as much**, which only the orc's Hew is, so that two of them kill him; and **Stab costs 15 energy**, not 10, or one who only stabs beats a goblin 83 times in 100.

His fights are opened his way, in the room `watch`: a brazier where the foes stand, and 16 m of dark before it. Half the seeds have them looking away from the way in, and half across it: two on either side of the fire then have their backs to it, and in that half an archer stands in for one skirmisher. `?class=rogue&fight=watch-two-goblins-across` plays one; `?class=rogue&room=watch` is one goblin looking away.

The **stalker** (`difficulty/stalker.ts`) has him first. It sneaks by the paths to a place behind the nearest foe, creeps up and asks for Backstab, and then gives him to the bot (`handOver`). It gives commands alone. It knows where each foe stands and which way it faces as the fight begins. Else it reads what his character knows, one reaction late: when a foe is seen to turn, to move or to do something, or is heard, or he is hurt, the bot has him at once and the opening has failed. It never reads what a foe has noticed. It does not look out for a second foe: it stalks the nearest. Of two that face each other over the fire the other would see it each time, so no fight has that.

His line also says how often the opening came off, what each skill did a fight, how many of his blows counted for more on one not alerted (ambushes), by what he died and how long the fights took.

Watched only, with 400 fights each, and with them `rogue-one-goblin` and `rogue-orc-warrior`:

| Lines | What |
|---|---|
| `rogue-face-…` | The three that he has no band for, face to face in the Warrior's rooms. |
| `rogue-late-…` | His five with `late-rogue.json`, to whom everything comes 0.25 s later. |
| `rogue-stabs-…` | The five face to face by a script that only goes at the nearest and stabs (`difficulty/stabber.ts`). |

The brain knows nothing of `ambush`: his bot chooses a Backstab as it would any hard blow, and does not try to get out of sight to strike again.

**The Hunter** has the same five, opened from the dark in the room `watch` (`hunter-one-goblin` and so on) and face to face (`hunter-face-…`). His bands are the user's too, all for when he is caught: an Aimed Shot from the dark is as deadly as a Backstab, and that is meant. His bot is `average-hunter.json`.

| Kind | He is to win |
|---|---|
| One goblin, face to face | 70 to 80 % |
| Two goblins, face to face | 45 to 55 % |
| Three goblins, face to face | 5 to 15 % |
| The brute, face to face | 50 to 60 % |

His script (`difficulty/sniper.ts`) looks first, and sneaks along the paths towards the nearest foe no nearer than it takes. It draws an Aimed Shot on the nearest foe that he has seen for 1.5 s without a break, has in the shot's reach and has a clear line to, keeps its aim on that figure, and gives him to the bot once the arrow is off, or at once when he is noticed. It knows where the foes stood as the fight began, and else reads what his character knows, one reaction late. The opening came off where that arrow struck one who had not been alerted to him. It waits for a steady sight because a foe at the edge of it comes and goes with the flames, and an arrow that leaves while he does not see his mark flies level, over a goblin.

Watched only, with 400 fights each, and with them the five that he opens from the dark:

| Lines | What |
|---|---|
| `hunter-face-orc-warrior` | The orc warrior face to face. He begins too far off to have noticed the Hunter, so it is an opening in truth. |
| `hunter-late-…` | His five with `late-hunter.json`, to whom everything comes 0.25 s later. |
| `hunter-runs-…` | The five face to face by a script (`difficulty/runner.ts`) that runs from the nearest foe and looses a Quick Shot whenever it can, with no other skill and no picking up. It reads where the foes are, so it is the most that this trick can do. |

His line also says of each shot how many of its arrows hit, were met by a guard and missed, and of each quiver how many are left at the end and in how many fights it was once empty.

### A goblin with a torch

Four kinds are a kind above but that one skirmisher holds a lit torch (`torches` of a fight). By the user's word they have **no band and are only watched**, 400 fights each. The Rogue and the Hunter open theirs from the dark. Their rooms hold nothing that burns and no door, so they say nothing of what his torch sets alight.

The bot wins, in percent:

| Kind | With a torch | Its twin | The twin's line |
|---|---|---|---|
| `torch-one-goblin` | 74.8 | `one-goblin` | 80.2 |
| `torch-two-goblins` | 40.3 | `two-goblins` | 45.1 |
| `rogue-torch-two-goblins` | 66.8 | `rogue-two-goblins` | 71.5 |
| `hunter-torch-two-goblins` | 82.8 | `hunter-two-goblins` | 85.5 |

A line of 400 fights is exact to about 5 points. The first three twins have 2,000, but on the 400 seeds of the torch kinds they give 81.8, 48.3 and 70.8: all four are lower with a torch on the same seeds. At least a part of that is the light. He lets the torch fall where the fight is, and [in poor light a brain reads later](senses.md#reaction): with `readsFullFrom` at nearly 0, so that nothing was late for anybody, the bot won 77.5 % against one goblin without a torch and 73.5 % against one with. The openings from the dark came off in every fight, with a torch and without.

## Seeing what it thinks

`describeBrain(sim, id)` gives plain data: the stage as it knows it, the enemy it attends to, its part and why, its fear and whether it flees, the option chosen, when and why, every score with its reason, the planned answer, its failures, whether it rests or lets a blow pass by a lapse, and the waypoints that it has yet to pass. In the browser console it is all in `__mastema.state()`.

The overlay of the debug panel (`Backquote`) draws it. It reads only such copies (`debug/reading.ts`), and a test holds it to that.

- **Over each head** stands the number of the character in the run, by which the text speaks of it.
- **First in the text,** for each that a brain moves: whom it attends to, its part and why, its fear against its courage (in red when the fear is the greater), how many waypoints it has, and the call that it heeds, with the ticks that are left of it.
- **Below that,** for each character: what it has noticed, what it does, and for a brain its scores as bars with the choice and its reason. With several fighters the last ones run off the canvas.
- **On the floor** are its sight, where it last noticed its enemies, the noises it hears, and its way round the walls, dashed, with a ring at each waypoint.
