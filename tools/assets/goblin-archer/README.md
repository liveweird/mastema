# Painted Goblin Archer

[Playable source](goblin-archer.glb) · [Optimized sculpt](goblin-archer-low.glb)

The archer uses the 41-joint hooded Rogue skeleton. The source retains 76 animations. The game loads the 22 clips in the [archer look](../../../content/looks/goblin-archer.json). The body, hood, quiver, five arrows, bow, articulated string and knife total 9,936 triangles.

## Play

The game draws this archer everywhere. `make assets` builds [the runtime file](../../../assets/characters/goblin-archer.glb) from the playable source.

Open [Skirmisher and Archer](http://localhost:5180/?fight=skirmisher-and-archer&class=warrior&seed=1). The archer draws the string to the right hand, fires at range and takes the knife from its hip to stab at close quarters. The game sets the body proportions, adjusts the arm positions during the shot and keeps the bow and feet clear of the floor. A standalone GLB viewer shows the underlying clips without those adjustments.

Its eyes glint in the dark as those of every goblin do. The glints lie at the edge of the hood, which hides the painted eyes from the game's camera.

To try another sculpt, put it into `tools/assets/local/` as `goblin-archer.glb`, run `make assets` and restart the server. Move it out of the folder to go back.

## Rebuild and verify

Run these commands from the repository root in the development container. The fitter uses the optimized mesh, the pinned KayKit source and the measurements in this folder. It writes to `reports/goblin-archer/` and leaves the playable copy alone.

```sh
A=tools/assets/goblin-archer
T=tests/goblin-archer/measure.config.ts
node "$A/assemble.mjs"
node "$A/verify.mjs"
npx vitest run --config "$T"
```

Verification compares the rebuilt rig byte for byte with the checked-in GLB, checks the three texture maps against the approved sculpt and compares the animation curves with KayKit. The rightmost 40 columns of each atlas cover the knife and cord. The fall keeps the hand sockets in place and raises the rig to compensate for the sculpt's depth. Other clips reset that adjustment. The motion check samples 96 poses per clip in the compressed runtime file to test foot and bow clearance and grip distances.

To regenerate the fitting inputs, sample the stock idle pose and knife geometry, then measure the lowest point of the skinned body, hood and quiver at 193 points during the fall.

```sh
A=tools/assets/goblin-archer
T=tests/goblin-archer/measure.config.ts
SAMPLE_POSE=1 npx vitest run --config "$T"
REFIT=1 UNADJUSTED=1 node "$A/assemble.mjs"
SAMPLE_FALL=1 npx vitest run --config "$T"
REFIT=1 node "$A/assemble.mjs"
node "$A/verify.mjs"
```

Run `node tools/assets/goblin-archer/capture.mjs` inside the running development container to check the served model (one from `local/` with `MASTEMA_ARCHER_GLB`), bow draw, arrow release, sprint and knife hit. The script saves the game view and close-ups under `reports/goblin-archer/shots/`. Set `MASTEMA_URL` if the server is at a different address from `http://127.0.0.1:5180/`.

## Credits

The project owner supplied the Goblin Archer sculpt and textures and confirmed redistribution rights. Mastema optimized and fitted the mesh, bow, quiver, arrows and knife. The skeleton and animations come from Kay Lousberg's [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) under CC0-1.0. The [source register](../sources.json) pins the version and checksum.
