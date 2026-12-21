// Development-only: use the npm host's exact modules/types instead of duplicating Pi.
import { execFileSync } from "node:child_process";
import { lstat, mkdir, readFile, realpath, symlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const host = resolve(process.env.PI_CHANGES_HOST_ROOT || join(
  execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(),
  "@earendil-works/pi-coding-agent",
));
const manifest = JSON.parse(await readFile(join(host, "package.json"), "utf8"));
if (manifest.name !== "@earendil-works/pi-coding-agent") throw new Error("PI_CHANGES_HOST_ROOT is not a Pi npm package");
const require = createRequire(join(host, "package.json"));
const tui = dirname(dirname(require.resolve("@earendil-works/pi-tui")));
const destination = join(root, "node_modules/@earendil-works");
await mkdir(destination, { recursive: true });
for (const [name, target] of [["pi-coding-agent", host], ["pi-tui", tui]]) {
  const path = join(destination, name);
  const existing = await lstat(path).catch((error) => { if (error.code !== "ENOENT") throw error; });
  if (existing) {
    if (await realpath(path) !== await realpath(target)) throw new Error(`Refusing to replace ${path}; remove it explicitly first`);
  } else await symlink(target, path, "junction");
  console.log(`${name} → ${target}`);
}
