# The art of the interface

The look is "Leadlight": [its rules, and what each picture is for](../../../docs/design/ui.md#the-look-leadlight).

- `art/` holds the pictures, as PNG and SVG, and the two fonts. **These are the source.** Whoever draws one anew changes it here and runs `make assets`, which packs all of them into `assets/ui/`.
- `draw/` holds the scripts that drew them: `node tools/assets/ui/draw/leadlight.mjs [part of a name]` in the container. The same command gives the same bytes. Every picture has a seed of its own, so a new one changes none of the others. A picture that somebody has drawn by hand is taken out of the script, or the script would overwrite it.
- The signs and the arrow of the list are flat SVG, written by hand. Only `slot/crack.svg` comes from the script.

## How they are cut

| Picture | How |
|---|---|
| `panel/dialog` | In nine, borders of 48. The middle is made to be stretched |
| `field/rest` | In nine, borders of 16. The same |
| `slider/track` | 8 left and right. The same |
| `loading/{gone,lit}` | 30 panes of 24 pixels in the same lead. Cut `lit` after a whole pane and lay it over `gone` |
| `end/*` | Whole. The great word has its middle at 60 % of the height, where the glass is dark |

## Where it comes from

Every picture was drawn for this game, by the scripts in `draw/` or by hand, and is under the repository's MIT licence.

The fonts are under the SIL Open Font License 1.1, whose text lies beside each. They come from https://github.com/google/fonts at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`, and `draw/font.mjs` packed them.

| File | Path at the source | SHA-256 of the source | How | SHA-256 of our file |
|---|---|---|---|---|
| `font/unifraktur-cook.woff2` | `ofl/unifrakturcook/UnifrakturCook-Bold.ttf` | `ea002fa9c65f1a612af100e00d87ab65f16381f450020ec3d021f3dbf79a6dcd` | whole, for its name is reserved | `917576995591acaa763b57e54b40ba5c98f4a331726af59c29df41d9201f40f9` |
| `font/texturina.woff2` | `ofl/texturina/Texturina[opsz,wght].ttf` | `478a15d7145cf94565cfc1aeb33596aeb0118c7d86a84d061ddf46de3d7dfda3` | cut down to Latin, with figures of one height | `b11fffafc9ee44588b708ffae56957df7785874542409c852786c1510f8cb9d0` |
