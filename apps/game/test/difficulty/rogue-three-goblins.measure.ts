// `make difficulty`: rogue-three-goblins.
import { ROGUE_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_KINDS.filter(({ name }) => name === 'rogue-three-goblins')) measure(kind);
