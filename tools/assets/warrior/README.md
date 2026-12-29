# Painted Warrior

[Playable source](warrior.glb) · [Optimized sculpt](warrior-low.glb)

The painted Warrior uses the Knight's 41 joints. The game loads the 24 clips named in the [Warrior look](../../../content/looks/warrior.json). The rig totals 9,950 triangles including the sword, axe and shield, and the game shows only the weapon in use. A generic model viewer shows both weapons at once and uses the skeleton's original proportions.

`make assets` builds [the runtime GLB](../../../assets/characters/warrior.glb) from the playable source. Open [the practice room](http://localhost:5180/?room=practice&class=warrior) to try the sword, shield and axe. In [the catacomb](http://localhost:5180/?room=catacomb&class=warrior) the shield hangs on the Warrior's back while he carries a torch.

## Rebuild

Run `make assets` first to fill the cache of the KayKit source. Then run this from the repository root inside the development container. The fitting scripts use the topology of this sculpt, the idle pose of the stock Knight in `pose.json` and the axe's geometry in `axe.json`. They write to `reports/warrior/` and leave the playable copy alone.

```sh
node tools/assets/warrior/assemble.mjs --fast
cmp reports/warrior/warrior.glb tools/assets/warrior/warrior.glb
```

`tests/sculpted-warrior.test.ts` checks the runtime model.

## Credits

The project owner supplied the Warrior sculpt and textures and confirmed redistribution rights. Mastema fitted the mesh and made the axe. The original skeleton and animations are from Kay Lousberg's [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) under CC0-1.0. The [source register](../sources.json) pins the version and checksum.
