# The art of the interface

The look is "Leadlight": [its rules, and what each picture is for](../../../docs/design/ui.md#the-look-leadlight).

- `art/` holds the pictures, as PNG and SVG, and the two fonts. **These are the source.** Whoever draws one anew changes it here and runs `make assets`, which packs all of them into `assets/ui/`.
- `draw/` holds the scripts that drew them: `node tools/assets/ui/draw/leadlight.mjs [part of a name]` in the container. A picture that somebody has drawn by hand is taken out of the script, or the script would overwrite it.

## Where it comes from

Every picture was drawn for this game by the scripts in `draw/`, and is under the repository's MIT licence.

The fonts are under the SIL Open Font License 1.1, whose text lies beside each. They come from https://github.com/google/fonts at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`, and `draw/font.mjs` packed them.

| File | Path at the source | SHA-256 of the source | How | SHA-256 of our file |
|---|---|---|---|---|
| `font/unifraktur-cook.woff2` | `ofl/unifrakturcook/UnifrakturCook-Bold.ttf` | `ea002fa9c65f1a612af100e00d87ab65f16381f450020ec3d021f3dbf79a6dcd` | whole, for its name is reserved | `917576995591acaa763b57e54b40ba5c98f4a331726af59c29df41d9201f40f9` |
| `font/texturina.woff2` | `ofl/texturina/Texturina[opsz,wght].ttf` | `478a15d7145cf94565cfc1aeb33596aeb0118c7d86a84d061ddf46de3d7dfda3` | cut down to Latin | `ee1cf1ee058c0ae20dac7e6b4f49f754b615a5b289636de608dd9cb34ab26286` |
