# Painted Orc Warrior

[Playable source](orc-warrior.glb) · [Optimized sculpt](orc-warrior-low.glb)

The Orc Warrior uses the Barbarian's 41-joint skeleton. The source retains 76 animations. The game loads the 21 clips selected by the [Orc Warrior look](../../../content/looks/orc-warrior.json). The body and armor use 8,498 triangles, the axe 314 and the shield 1,114. All 9,926 triangles share the sculpt's color, normal and packed occlusion, roughness and metallic maps.

## Play

Fetch the two GLBs with Git LFS. Back up any local replacement you want to keep before copying the rig.

```sh
git lfs pull --include="tools/assets/orc-warrior/*.glb"
mkdir -p tools/assets/local
cp -i tools/assets/orc-warrior/orc-warrior.glb tools/assets/local/
make assets
make dev
```

Open [the Orc Warrior duel](http://localhost:5180/?fight=orc-warrior&class=warrior&seed=1). The axe follows the right hand and the shield follows the left through the attack, guard and fall. The mail moves with the armor beneath it. Mastema sets the body proportions, plants the boots, adjusts the crouched guard and settles the orc onto his back. A standalone GLB viewer shows the underlying clips without those adjustments.

The [painted Orc Brute](../orc-brute/README.md) can be installed independently. To restore the stock Orc Warrior, move `tools/assets/local/orc-warrior.glb` out of the folder and restart the server. Standard releases use the stock character.

## Rebuild and verify

Run these commands from the repository root in the development container. The fitter uses the optimized mesh, the pinned KayKit Barbarian and the measurements in this folder. It writes to `reports/orc-warrior/` and leaves the playable copy alone.

```sh
A=tools/assets/orc-warrior
T=tests/orc-warrior/measure.config.ts
node "$A/assemble.mjs"
node "$A/verify.mjs"
npx vitest run --config "$T"
```

Verification compares the rebuilt rig byte for byte with the checked-in GLB, checks the three maps against the approved sculpt and compares the animation curves with KayKit. The fall keeps both grips closed and raises the rig to compensate for the sculpt's depth. Other clips reset that adjustment. The motion check samples 97 poses per clip in the compressed runtime file to test boot and weapon clearance and grip distances.

To regenerate the fitting inputs, sample the stock idle pose and then measure the lowest point of the body and equipment at 193 points during the fall.

```sh
A=tools/assets/orc-warrior
T=tests/orc-warrior/measure.config.ts
SAMPLE_POSE=1 npx vitest run --config "$T"
REFIT=1 UNADJUSTED=1 node "$A/assemble.mjs"
SAMPLE_FALL=1 npx vitest run --config "$T"
REFIT=1 node "$A/assemble.mjs"
node "$A/verify.mjs"
```

With the painted Orc Warrior active, run `node tools/assets/orc-warrior/capture.mjs` inside the running development container to check the served model, sprint, axe hit, shield punch and roar. The script saves the game view and close-ups under `reports/orc-warrior/shots/`. Set `MASTEMA_URL` if the server is at a different address from `http://127.0.0.1:5180/`.

## Credits

The project owner supplied the Orc Warrior sculpt and textures and confirmed redistribution rights. Mastema optimized and fitted the body, chainmail, axe and shield. The skeleton and animations come from Kay Lousberg's [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) under CC0-1.0. The [source register](../sources.json) pins the version and checksum.
