// Emberfall Duel — hand-in courier (Node 22, standard library only).
//
// The duel itself is the static site under game/: index.html plus three ES
// modules (cards, audio, main), every lantern, portrait and sound drawn or
// synthesised in code, no network at play time. This file does no game
// logic; it carries game/ and screenshots/ from beside itself into the
// output directory — /output inside the grader, $MAKEFUN_OUTPUT_DIR when
// run locally — and writes dossier.json there with the vendored make.fun
// library, so the judge reads exactly the screenshots and source outline
// that ship in this repository.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// To play instead, serve game/ with any static server:  npx serve game
// (Opening game/index.html directly also works — modules are relative and
// nothing is fetched — but a server matches how the grader serves it.)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, mirrored so a local run refuses exactly what the
// grader would refuse: at most 4 screenshots of 256 KiB, game/ within
// 993 entries / 48 MiB / 1000-byte paths, dossier text within 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function handIn(): void {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`Emberfall Duel handed in: game/, screenshots/ and dossier.json written to ${out}`);
}

try {
  handIn();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error('Check screenshots/ holds 3-4 JPEG/PNG files under 256 KiB and game/ is complete.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
