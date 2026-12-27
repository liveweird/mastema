// `make difficulty`: the Hunter caught, face to face with an orc brute.
import { HUNTER_FACE } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_FACE.filter(({ name }) => name === 'hunter-face-orc-brute'))
  measure(kind);
