# Painted Rogue

[Playable source](rogue.glb) · [Optimized sculpt](rogue-low.glb)

The skinned body, hood and cape use 8,808 triangles. Each dagger adds 500, for a total of 9,808. The two blades follow separate hand sockets on the 41-joint Rogue rig. The source retains 76 animations. The game loads the 23 clips named in the [Rogue look](../../../content/looks/rogue.json).

## Play

From the repository root, fetch both GLBs with Git LFS. Back up any local Rogue you want to keep before replacing it.

```sh
git lfs pull --include="tools/assets/rogue/*.glb"
mkdir -p tools/assets/local
cp -i tools/assets/rogue/rogue.glb tools/assets/local/
make assets
make dev
```

Open [the practice room](http://localhost:5180/?room=practice&class=rogue) to try both daggers. In [the catacomb](http://localhost:5180/?room=catacomb&class=rogue), the offhand dagger moves to the Rogue's back while the left hand holds a torch. To restore the stock Rogue, move `tools/assets/local/rogue.glb` out of the folder and restart the server. Standard releases still use the stock character.

## Rebuild and verify

Run these commands from the repository root inside the development container. The fitting scripts use the optimized sculpt, the pinned KayKit rig and the saved measurements in this folder. They write to `reports/rogue/` and leave the playable copy alone.

```sh
V=tools/assets/rogue
T=tests/rogue/measure.config.ts
node "$V/assemble.mjs"
node "$V/verify.mjs"
npx vitest run --config "$T"
```

Verification compares the rebuilt GLB byte for byte with the checked-in rig, checks all three source texture maps and compares the animation curves with KayKit. The fall keeps the daggers in the Rogue's closed hands and raises the rig to compensate for the depth of the sculpt. The other clips reset this height adjustment. The last command samples 96 poses per clip on the compressed runtime model, checking boot clearance on a level floor and the distance between each dagger socket and its hand.

To regenerate the measurements, first sample the stock Rogue's idle pose. Then build an uncorrected rig and measure its lowest skinned vertex at 193 points during the fall. The last pass uses both fresh measurements.

```sh
V=tools/assets/rogue
T=tests/rogue/measure.config.ts
SAMPLE_POSE=1 npx vitest run --config "$T"
REFIT=1 UNADJUSTED=1 node "$V/assemble.mjs"
SAMPLE_FALL=1 npx vitest run --config "$T"
REFIT=1 node "$V/assemble.mjs"
node "$V/verify.mjs"
```

With the painted Rogue active, run `node tools/assets/rogue/capture.mjs` to check combat and torch handling and save a pose sheet. Set `MASTEMA_URL` to the server address visible from the container. It defaults to `http://127.0.0.1:5180/`.

## Credits

The project owner supplied the Rogue sculpt and textures and confirmed redistribution rights. Mastema fitted the mesh and paired daggers and adjusted the fall. The original skeleton and animations are from Kay Lousberg's [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) under CC0-1.0. The [source register](../sources.json) pins the version and checksum.
