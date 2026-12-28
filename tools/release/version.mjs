// The shape of a release's version, as the tags of this repository have it: v0.1.0 or
// v0.1.0-alpha.2. It names a file and a folder, so nothing else gets through.

const SHAPE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z]+(\.[0-9A-Za-z]+)*)?$/;

export function checkVersion(given) {
  if (typeof given !== 'string' || !SHAPE.test(given)) {
    throw new Error(
      `A release needs a version such as v0.1.0 or v0.1.0-alpha.2, not '${given ?? ''}'`,
    );
  }
  return given;
}
