# Painted Orc Brute

[Playable source](orc-brute.glb) · [Optimized sculpt](orc-brute-low.glb)

The Orc Brute uses the Barbarian’s 41 joints. The full rig retains 76 animations. The game loads the 23 clips selected by the [Orc Brute look](../../../content/looks/orc-brute.json). The body, tusks, eyes and armor use 8,972 triangles and the greataxe uses 1,012. All 9,984 triangles share the sculpt’s base color, normal and packed occlusion, roughness and metallic maps.

## Play

Fetch the two GLBs with Git LFS. Back up any local replacement you want to keep before copying the rig.

```sh
git lfs pull --include="tools/assets/orc-brute/*.glb"
mkdir -p tools/assets/local
cp -i tools/assets/orc-brute/orc-brute.glb tools/assets/local/
make assets
make dev
```

Open [the Orc Brute duel](http://localhost:5180/?fight=orc-brute&class=warrior&seed=1). The right hand carries the greataxe. Mastema fits both arms to the fixed grips through the slam, sweep, backhand, roar and fall. It also adjusts the crouch and boot contact. Standalone GLB viewers lack those runtime adjustments.

The [painted Orc Warrior](../orc-warrior/README.md) can be installed independently. To restore the stock Brute, move `tools/assets/local/orc-brute.glb` out of the folder and restart the server. Standard releases use the stock character.

## Rebuild and verify

Run these commands from the repository root in the development container. The fitter uses the optimized mesh, the pinned KayKit Barbarian and the saved guard and fall measurements. It writes to `reports/orc-brute/` and leaves the playable copy alone.

```sh
A=tools/assets/orc-brute
T=tests/orc-brute/measure.config.ts
node "$A/assemble.mjs"
node "$A/verify.mjs"
npx vitest run --config "$T"
```

Verification compares the rebuilt rig byte for byte with the checked-in GLB, checks all three maps against the approved sculpt and compares the original animation curves with KayKit. The motion check measures both grips and floor clearance in the compressed runtime file across all 23 clips, including crouched, turning and guarding poses.

To fit a revised model, build the stock assets first and regenerate the measurements. The first pass samples the two-handed guard. The second measures the lowest point of the body and axe at 193 points during the fall. The refitted GLB may differ from the approved version, so review it before replacing either the measurements or the rig.

```sh
A=tools/assets/orc-brute
T=tests/orc-brute/measure.config.ts
SAMPLE_POSE=1 npx vitest run --config "$T"
REFIT=1 UNADJUSTED=1 node "$A/assemble.mjs"
SAMPLE_FALL=1 npx vitest run --config "$T"
REFIT=1 node "$A/assemble.mjs"
npx vitest run --config "$T"
```

With the painted Brute active, run `node tools/assets/orc-brute/capture.mjs` inside the running development container to check the served model, both grips, sprint, three axe hits and roar call. The script saves the game view and close-ups under `reports/orc-brute/shots/`. Set `MASTEMA_URL` if the server is at a different address from `http://127.0.0.1:5180/`.

## Credits

The project owner supplied the Orc Brute sculpt and textures and confirmed redistribution rights. Mastema optimized and fitted the body, bear pelt and greataxe. The skeleton and animations come from Kay Lousberg’s [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) under CC0-1.0. The [source register](../sources.json) pins the version and checksum.
