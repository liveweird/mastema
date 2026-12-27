// `make difficulty`: hunter-three-goblins.
import { HUNTER_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of HUNTER_KINDS.filter(({ name }) => name === 'hunter-three-goblins'))
  measure(kind);
