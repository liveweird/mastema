// The one typed door to content/. No engine here.
import torch from '@mastema/content/light-sources/torch.json';
import type { LightSource } from '@mastema/contracts';

/** A cast and no check: `make check` validates every file in content/ against its schema. */
export const TORCH = torch as LightSource;
