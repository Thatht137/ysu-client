import { mkdir } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const output = path.join(repoRoot, "android/app/src/main/assets/orahako-host-bridge.js")

await mkdir(path.dirname(output), { recursive: true })
await build({
  absWorkingDir: repoRoot,
  entryPoints: ["android/bridge/src/entry.ts"],
  outfile: output,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  legalComments: "none",
  logLevel: "warning",
})

console.log(`Built Android host bridge -> ${path.relative(repoRoot, output)}`)
