# Painted Hunter

[Playable source](hunter.glb) · [Optimized sculpt](hunter-low.glb)

The painted Hunter uses the Knight's 41 joints. The full rig retains 76 animations. The game loads the 23 clips named in the [Hunter look](../../../content/looks/hunter.json). The rig contains 9,394 triangles including the bow, articulated string and both knife meshes. The existing hooded Rogue supplies the 584-triangle crossbow, bringing the total to 9,978.

## Play

Fetch the two GLBs with Git LFS. Back up any local Hunter you want to keep before replacing it.

```sh
git lfs pull --include="tools/assets/hunter/*.glb"
mkdir -p tools/assets/local
cp -i tools/assets/hunter/hunter.glb tools/assets/local/
make assets
make dev
```

Open [the practice room](http://localhost:5180/?room=practice&class=hunter) to try both bow shots, Crippling Bolt and the knife. The bow turns upright during the draw. The string follows the right hand until release. Drawing the knife hides the sheathed copy on the belt. The bow rides on the back during a knife attack, crossbow shot or reload and when carrying a torch in [the catacomb](http://localhost:5180/?room=catacomb&class=hunter).

To restore the stock Hunter, move `tools/assets/local/hunter.glb` out of the folder and restart the server. Standard releases still use the stock character.

## Rebuild and verify

Run these commands from the repository root in the development container. The fitter uses this optimized mesh's topology, the pinned KayKit Adventurers Knight and the saved measurements in this folder. It writes to `reports/hunter/` and leaves the playable copy alone.

```sh
V=tools/assets/hunter
T=tests/hunter/measure.config.ts
node "$V/assemble.mjs"
node "$V/verify.mjs"
npx vitest run --config "$T"
```

Verification compares the rebuilt rig byte for byte with the checked-in GLB, checks the sculpt's contribution to each of the three texture maps and compares animation curves with KayKit. The rightmost 40 columns of the atlas cover the blade, grip and bowstring. The fall keeps the grips closed and raises the rig to compensate for the depth of the sculpt. Other clips reset that adjustment. The motion check samples 96 poses per clip in the compressed runtime file to test boot clearance and grip distances.

To regenerate the measurements, sample the stock idle pose and knife geometry, then measure the lowest skinned point of the body, capelet and quiver at 193 points during the fall. The last build uses these fresh measurements.

```sh
V=tools/assets/hunter
T=tests/hunter/measure.config.ts
SAMPLE_POSE=1 npx vitest run --config "$T"
REFIT=1 UNADJUSTED=1 node "$V/assemble.mjs"
SAMPLE_FALL=1 npx vitest run --config "$T"
REFIT=1 node "$V/assemble.mjs"
node "$V/verify.mjs"
```

With the painted Hunter active, run `node tools/assets/hunter/capture.mjs` inside the running development container to check combat and torch handling and save a pose sheet. Set `MASTEMA_URL` if the server is at a different address from `http://127.0.0.1:5180/`.

## Credits

The project owner supplied the Hunter sculpt and textures and confirmed redistribution rights. Mastema optimized and fitted the mesh, bow, arrows and knife and adjusted the fall. The skeleton, animations and borrowed crossbow are from Kay Lousberg's [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) under CC0-1.0. The [source register](../sources.json) pins the version and checksum.
