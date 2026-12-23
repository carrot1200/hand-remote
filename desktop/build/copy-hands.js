// The hand tracking is shared with the Chrome extension: copy it in, so there is only one version to look after.
import fs from 'node:fs'; import path from 'node:path';
const here = import.meta.dirname, from = path.join(here, '../../chrome-extension'), to = path.join(here, '../ui/hands');
fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true });
for (const f of ['poses.js', 'detector.js', 'hands.js', 'shared.js', 'lib']) fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true });
