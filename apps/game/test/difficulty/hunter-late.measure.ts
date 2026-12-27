// `make difficulty`: the Hunter’s five by one who is late, only watched.
import { HUNTER_LATE } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_LATE) measure(kind);
