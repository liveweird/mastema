// `make difficulty`: the Hunter caught, face to face with three goblins.
import { HUNTER_FACE } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_FACE.filter(({ name }) => name === 'hunter-face-three-goblins'))
  measure(kind);
