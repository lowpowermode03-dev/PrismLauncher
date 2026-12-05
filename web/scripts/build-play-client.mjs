#!/usr/bin/env node
/**
 * Rebuild the embedded web client (web/public/play) from upstream source.
 *
 *   node scripts/build-play-client.mjs                 # pinned, reproducible
 *   node scripts/build-play-client.mjs --ref main      # track a branch
 *   node scripts/build-play-client.mjs --insecure-tls  # behind a TLS-intercepting proxy
 *   node scripts/build-play-client.mjs --worldgen-pack pack.zip  # real vanilla terrain
 *
 * Upstream is MIT (© 2020 PrismarineJS). See web/docs/PLAY.md and
 * web/public/play/NOTICE.md for the list of deliberate deviations.
 */
import { execFileSync } from "node:child_process";
import { appendFile, copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(HERE, "..");
const REPO = "https://github.com/zardoy/minecraft-web-client.git";
/** Commit this bundle was last built from. Bump when you refresh the vendored copy. */
const PINNED = "ea6d94a7a06f58c5e27c6cfaf31f3b5d6d861933";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const ref = value("--ref", PINNED);
const outDir = resolve(value("--out", join(WEB, "public", "play")));
const workDir = resolve(value("--work", join(process.env.TMPDIR || "/tmp", "mwc-build")));
const keepMaps = flag("--keep-maps");
const insecure = flag("--insecure-tls");

const env = {
  ...process.env,
  GENDATA_EXT_URL: "off", // the optional add-on datapack is fetched from a CDN we do not rely on
  PNPM_HOME: process.env.PNPM_HOME || join(workDir, ".pnpm"),
  ...(insecure ? { NODE_TLS_REJECT_UNAUTHORIZED: "0" } : {}),
};

const run = (cmd, cmdArgs, opts = {}) => {
  process.stdout.write(`\n$ ${cmd} ${cmdArgs.join(" ")}\n`);
  execFileSync(cmd, cmdArgs, { stdio: "inherit", env, ...opts });
};
const pnpm = (cmdArgs, opts) => run("npx", ["--yes", "pnpm@9", ...cmdArgs], opts);

async function main() {
  // 1. source ------------------------------------------------------------
  await rm(workDir, { recursive: true, force: true });
  await mkdir(workDir, { recursive: true });
  run("git", ["init", "--quiet", workDir]);
  run("git", ["-C", workDir, "remote", "add", "origin", REPO]);
  run("git", ["-C", workDir, "fetch", "--depth", "1", "--quiet", "origin", ref]);
  run("git", ["-C", workDir, "checkout", "--quiet", "FETCH_HEAD"]);

  if (insecure) {
    // Sandboxes that intercept TLS need this; CI and normal machines do not.
    await appendFile(join(workDir, ".npmrc"), "strict-ssl=false\n");
  }

  // 2. dependencies ------------------------------------------------------
  // --ignore-scripts: the only native step is sharp, which is optional here.
  pnpm(["install", "--ignore-scripts", "--no-frozen-lockfile"], { cwd: workDir });
  pnpm(["add", "-D", "tsx", "-w", "--ignore-scripts"], { cwd: workDir });

  // 3. generated data ----------------------------------------------------
  // The vanilla worldgen datapack is extracted from Mojang's client jar upstream
  // and republished there. This repository does not redistribute game data, so
  // unless a pack is supplied the build gets a valid *empty* archive and is told
  // there is no worldgen data: new worlds then start flat instead of aborting
  // during login ("missing worldgen/noise_settings minecraft:overworld").
  await mkdir(join(workDir, "generated"), { recursive: true });
  const worldgen = join(workDir, "generated", "mc-worldgen-data.zip");
  const packPath = value("--worldgen-pack", null);
  const hasWorldgen = Boolean(packPath && existsSync(packPath));
  if (hasWorldgen) {
    await copyFile(packPath, worldgen);
    console.log(`using worldgen datapack ${packPath}`);
  } else if (!existsSync(worldgen)) {
    await writeFile(worldgen, Buffer.from("PK\x05\x06" + "\x00".repeat(18), "binary"));
  }

  pnpm(["run", "prepare-project"], { cwd: workDir });
  pnpm(["run", "build"], { cwd: workDir, env: { ...env, WORLDGEN_DATA_AVAILABLE: hasWorldgen ? "true" : "false" } });

  const dist = join(workDir, "dist");
  if (!existsSync(join(dist, "index.html"))) throw new Error("build produced no dist/index.html");

  // 4. trim --------------------------------------------------------------
  if (!keepMaps) {
    let removed = 0;
    const walk = async (dir) => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name);
        if (entry.isDirectory()) await walk(p);
        else if (entry.name.endsWith(".map")) {
          await rm(p);
          removed++;
        }
      }
    };
    await walk(dist);
    console.log(`removed ${removed} source maps`);
  }

  // Ship the app config next to index.html: the client fetches ./config.json and
  // refuses to start without it.
  const config = join(workDir, "config.json");
  if (existsSync(config)) await copyFile(config, join(dist, "config.json"));
  const license = join(workDir, "LICENSE");
  if (existsSync(license)) await copyFile(license, join(dist, "LICENSE.txt"));

  // 5. privacy -----------------------------------------------------------
  // No third-party analytics from this deployment.
  const html = join(dist, "index.html");
  const source = await readFile(html, "utf8");
  const cleaned = source.replace(/<script[^>]*(umami|plausible|googletagmanager|gtag)[^>]*><\/script>/g, "");
  if (cleaned !== source) {
    await writeFile(html, cleaned);
    console.log("stripped third-party analytics tag");
  }

  // 6. install -----------------------------------------------------------
  // Keep the notice (if the directory already carries one) before replacing it.
  const existingNotice = join(outDir, "NOTICE.md");
  const notice = existsSync(existingNotice) ? await readFile(existingNotice, "utf8") : null;
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  run("cp", ["-a", `${dist}/.`, outDir]);
  if (notice) await writeFile(join(outDir, "NOTICE.md"), notice);

  const size = execFileSync("du", ["-sh", outDir]).toString().split("\t")[0];
  console.log(`\n✓ ${basename(outDir)} rebuilt from ${ref} (${size}) at ${outDir}`);
}

main().catch((err) => {
  console.error("\nbuild-play-client failed:", err?.message || err);
  process.exit(1);
});
