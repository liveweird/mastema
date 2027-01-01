// `make difficulty`: torch-one-goblin, only watched.
import { TORCH_KINDS } from './kinds';
import { measure } from './measured';

for (const kind of TORCH_KINDS.filter(({ name }) => name === 'torch-one-goblin')) measure(kind);
