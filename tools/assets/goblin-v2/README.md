# Goblin V2

[Playable source](goblin-skirmisher.glb) · [Optimized sculpt](goblin-v2-low.glb)

The skirmisher has 8,746 skinned triangles including the strap, plus 522 for the knife and 718 for the buckler. The three 1024 × 1024 maps share an atlas. The body faces +Z with +Y up. The sculpt stands 1.2 metres tall before the game applies the skirmisher's stance.

## Play

`make assets` builds [the runtime GLB](../../../assets/characters/goblin-skirmisher.glb) from the playable source, for development and releases alike. A `goblin-skirmisher.glb` in `tools/assets/local/` takes its place in development alone.

Open [the duel](http://localhost:5180/?room=duel&class=warrior).

## Rebuild and verify

Run these commands from the repository root inside the development container. The scripts use the optimized sculpt, the standing rig from the pinned KayKit source and the captured idle skin matrices in `pose.json`. All generated files go under `reports/goblin-v2/`. The first pass measures how much the back and cloth need to rise in the fall. The second pass applies that correction to the armature and resets it in the other clips.

```sh
V=tools/assets/goblin-v2
T=tests/goblin-v2/measure.config.ts
node "$V/assemble.mjs"
SAMPLE_FALL=1 GOBLIN_MEASURE_HZ=240 npx vitest run --config "$T"
FIT_FALL=1 node "$V/assemble.mjs"
node "$V/verify.mjs"
GOBLIN_MEASURE_HZ=240 npx vitest run --config "$T"
```

Verification compares the rebuilt GLB byte for byte with the version in Git, checks the three textures, and compares animation curves with the original rig. The final pass samples the compressed character on a level floor across 49 movement and combat ranges. It checks floor clearance of the skinned mesh and distances from each handle centre to the nearest hand vertex. The rigid weapons are excluded from the floor test.

To capture a live duel and six close-ups, run `node tools/assets/goblin-v2/capture.mjs` with V2 active. Set `MASTEMA_URL` to the development server's address as seen from the container. It defaults to `http://127.0.0.1:5180/`. The inspection camera and selected clip times apply only to the close-ups.

## Credits

The project owner supplied the goblin sculpt and confirmed redistribution rights for V2. The knife, buckler, mesh fitting and animation adjustments are Mastema work. The original skeleton and motions are from Kay Lousberg's [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) under CC0-1.0. The [source register](../sources.json) pins the version and checksum.
