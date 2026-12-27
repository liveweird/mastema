// `make difficulty`: rogue-one-goblin.
import { ROGUE_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_KINDS.filter(({ name }) => name === 'rogue-one-goblin')) measure(kind);
