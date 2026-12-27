// `make difficulty`: the Rogue caught, face to face with an orc warrior.
import { ROGUE_FACE } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_FACE.filter(({ name }) => name === 'rogue-face-orc-warrior'))
  measure(kind);
