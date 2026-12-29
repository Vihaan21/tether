import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
await copyFile(fileURLToPath(new URL('shared/tripTypes.ts', root)), fileURLToPath(new URL('functions/src/types/tripTypes.ts', root)));
