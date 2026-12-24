// The JSON file beside each model: what a piece is, as content will say it.

const round = (value, perMetre) => Math.round(value * perMetre) / perMetre + 0;
const xyz = ([x, y, z]) => ({ x, y, z });

/**
 * The edges are rounded to the millimetre, and the centre and size follow from them: rounded apart,
 * they would move an edge, and an overlap of 5 cm would come out as 4.95.
 */
export function pieceJson(folder, { id, fades }, boxes) {
  const piece = {
    id,
    model: `${folder}/${id}.glb`,
    fades,
    boxes: boxes.map(({ min, max }) => {
      const low = min.map((value) => round(value, 1000));
      const high = max.map((value) => round(value, 1000));
      return {
        // Half of two whole millimetres: a tenth of one is fine enough.
        centre: xyz(low.map((value, i) => round((value + high[i]) / 2, 10000))),
        size: xyz(low.map((value, i) => round(high[i] - value, 1000))),
      };
    }),
  };
  return Buffer.from(`${JSON.stringify(piece, null, 2)}\n`);
}
