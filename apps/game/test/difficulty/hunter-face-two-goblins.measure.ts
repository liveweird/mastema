// `make difficulty`: the Hunter caught, face to face with two goblins.
import { HUNTER_FACE } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_FACE.filter(({ name }) => name === 'hunter-face-two-goblins'))
  measure(kind);
