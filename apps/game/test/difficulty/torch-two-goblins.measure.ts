// `make difficulty`: torch-two-goblins, only watched.
import { TORCH_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of TORCH_KINDS.filter(({ name }) => name === 'torch-two-goblins')) measure(kind);
