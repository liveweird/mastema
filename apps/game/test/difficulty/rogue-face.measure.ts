// `make difficulty`: the Rogue caught by those that he has no band for, only watched.
import { ROGUE_FACE } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_FACE.filter(({ band }) => !band)) measure(kind);
