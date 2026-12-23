# Glossary

One word per thing, in code, content and documents alike. British spelling: `colour`, `armour`, `centre`.

| Term | Meaning |
|---|---|
| **Simulation** | The rules of the game, in `packages/sim`. It knows nothing of the screen, the browser or the physics engine. |
| **Picture** | What the player sees, drawn by `apps/game`. It follows the simulation and never decides anything. |
| **Tick** | One step of the simulation: 1/60 of a second, whatever the frame rate. All durations in the simulation are whole ticks. |
| **Frame** | One drawn image. A frame may show no new tick, one or several. |
| **Run** | One play of a dungeon, from entering it to death or escape. A run only goes forward. |
| **Seed** | The number all chance in a run comes from. The same seed and the same inputs give the same run. |
| **Contract** | A JSON Schema in `contracts/`, with the TypeScript type generated from it. It says what a kind of data looks like. |
| **Content** | The game's data, such as one torch, as JSON in `content/`. Each file follows a contract. |
| **World** | The solid things that stand in the way: floors, walls, pillars. |
| **World query** | A question the simulation asks about the world, such as whether one point has a line of sight to another. The physics engine answers it in the game, a simple stand-in in the tests. |
| **Line of sight** | Nothing solid stands on the straight line between two points. |
| **Light source** | Anything that gives light: a torch, a brazier, glowing fungus, a rune. |
| **Brightness** | How strong a light source is now, after flicker. 0 when it is out. |
| **Reach** | The distance, in metres, at which a light source no longer gives any light. |
| **Flicker** | How a flame's brightness wavers. |
| **Light level** | How bright a point is, from 0 (dark) to 1 (fully lit). It decides what can be seen there. See [light](design/light.md). |
