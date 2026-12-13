import { mkdir } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const output = path.join(
  repoRoot,
  "harmony/entry/src/main/resources/rawfile/orahako-host-bridge.js"
)

await mkdir(path.dirname(output), { recursive: true })
await build({
  absWorkingDir: repoRoot,
  entryPoints: ["harmony/bridge/src/entry.ts"],
  outfile: output,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  legalComments: "none",
  logLevel: "warning",
})

console.log(`Built HarmonyOS host bridge -> ${path.relative(repoRoot, output)}`)
