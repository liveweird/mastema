// `make difficulty`: the five by one who only runs and shoots, only watched.
import { HUNTER_RUNS } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_RUNS) measure(kind);
