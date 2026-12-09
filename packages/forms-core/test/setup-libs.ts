// Schema code in tests uses lodash and moment; apps load them on demand (see src/libs.ts).
import { loadFormLibs } from '../src/libs.js';

await loadFormLibs();
