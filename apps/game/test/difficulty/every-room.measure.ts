// `make difficulty`: whole dungeons, `every room` (`whole.ts`). It is only watched: it writes its
// report into reports/difficulty/, prints its lines and holds nothing to a band.
import { measureWhole } from './whole-measured';

measureWhole('every room', 100);
