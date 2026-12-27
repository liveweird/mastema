// `make difficulty`: the five by one who is late, only watched.
import { ROGUE_LATE } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_LATE) measure(kind);
