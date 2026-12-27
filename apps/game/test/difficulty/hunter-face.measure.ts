// `make difficulty`: the Hunter caught by the one that he has no band for, only watched.
import { HUNTER_FACE } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_FACE.filter(({ band }) => !band)) measure(kind);
