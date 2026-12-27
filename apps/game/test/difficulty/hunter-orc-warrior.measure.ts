// `make difficulty`: hunter-orc-warrior.
import { HUNTER_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_KINDS.filter(({ name }) => name === 'hunter-orc-warrior')) measure(kind);
