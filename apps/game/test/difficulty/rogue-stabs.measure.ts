// `make difficulty`: the five by one who only stabs, only watched.
import { ROGUE_STABS } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_STABS) measure(kind);
