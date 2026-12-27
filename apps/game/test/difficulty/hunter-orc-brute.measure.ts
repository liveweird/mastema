// `make difficulty`: hunter-orc-brute.
import { HUNTER_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_KINDS.filter(({ name }) => name === 'hunter-orc-brute')) measure(kind);
