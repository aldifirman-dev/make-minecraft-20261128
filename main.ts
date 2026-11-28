// Hand-in program for Flipstone Isles: assemble the entry the make.fun judge reads.
//
// The game itself is the static site in game/ (index.html plus its ES modules and the vendored
// Three.js build): a browser can open it from any static server with no build step and no network
// request. This program copies that site and the screenshots taken of it into the output directory,
// then writes dossier.json beside them with the kit's dossier library, which the gate rebuilds and
// compares byte for byte.
//
// Run it with Node 22.18 or later:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// MAKEFUN_OUTPUT_DIR stands in for /output outside the grader.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's limits, quoted so a refused entry is refused here first: at most four screenshots,
// each no larger than 256 KiB; game/ at most 993 files and 48 MiB, every path under 1000 bytes; the
// dossier's source text at most 160 KiB.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });

const gameSource = join(repoRoot, 'game');
const shotsSource = join(repoRoot, 'screenshots');
if (!existsSync(gameSource)) throw new Error(`no game/ directory beside ${repoRoot}`);
if (!existsSync(shotsSource)) throw new Error(`no screenshots/ directory beside ${repoRoot}`);

cpSync(gameSource, join(outputDir, 'game'), { recursive: true });
cpSync(shotsSource, join(outputDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(outputDir, CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossier);

console.log(`wrote ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
