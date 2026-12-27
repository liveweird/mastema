// `make difficulty`: hunter-one-goblin.
import { HUNTER_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_KINDS.filter(({ name }) => name === 'hunter-one-goblin')) measure(kind);
