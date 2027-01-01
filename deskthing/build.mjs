/**
 * Builds the DeskThing app into dist/ and packs it as dist/wavelength-deskthing-v<version>.zip, the file DeskThing
 * installs. The layout is the one DeskThing's own packager makes: manifest.json and icons/ at the top, the web page
 * in client/, the part that runs on the computer in server/.
 */
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(root, 'deskthing/manifest.json'), 'utf8'));
if (manifest.version !== version) throw new Error('package.json and deskthing/manifest.json have different versions');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'client'), { recursive: true });
cpSync(join(root, 'deskthing'), dist, { recursive: true });
cpSync(join(root, 'client/index.html'), join(dist, 'client/index.html'));

const common = { absWorkingDir: root, bundle: true, logLevel: 'warning' };
await build({
  ...common, entryPoints: ['server/index.ts'], outfile: join(dist, 'server/index.js'), platform: 'node', format: 'esm', target: 'node20',
  // @deskthing/server finds manifest.json from __dirname, which an ES module doesn't have
  banner: { js: "import { dirname as wlDirname } from 'node:path';\nimport { fileURLToPath as wlPath } from 'node:url';\nconst __dirname = wlDirname(wlPath(import.meta.url));" },
});
// the Car Thing's browser is Chrome 69
await build({ ...common, entryPoints: ['client/main.ts'], outfile: join(dist, 'client/main.js'), format: 'iife', target: 'chrome69', minify: true });
await build({ ...common, entryPoints: ['client/style.css'], outfile: join(dist, 'client/style.css'), target: 'chrome69', minify: true });

const files = {};
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files[relative(dist, path).split(sep).join('/')] = new Uint8Array(readFileSync(path));
  }
};
walk(dist);
const zip = join(dist, `wavelength-deskthing-v${version}.zip`);
writeFileSync(zip, zipSync(files));
console.log(`${relative(root, zip)} (${Math.round(statSync(zip).size / 1024)} KB)`);
