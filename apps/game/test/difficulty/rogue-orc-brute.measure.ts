// `make difficulty`: rogue-orc-brute.
import { ROGUE_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_KINDS.filter(({ name }) => name === 'rogue-orc-brute')) measure(kind);
