// `make difficulty`: rogue-orc-warrior.
import { ROGUE_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of ROGUE_KINDS.filter(({ name }) => name === 'rogue-orc-warrior')) measure(kind);
