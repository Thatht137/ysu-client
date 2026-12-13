import { cp, mkdir, rm } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import "./build-harmony-bridge"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const source = path.join(repoRoot, "dist")
const output = path.join(repoRoot, "harmony/entry/src/main/resources/rawfile/web")

await rm(output, { recursive: true, force: true })
await mkdir(path.dirname(output), { recursive: true })
const excludedTypes = path.join(source, "types")
await cp(source, output, {
  recursive: true,
  filter: (entry) => entry !== excludedTypes && !entry.startsWith(`${excludedTypes}${path.sep}`),
})
console.log(`Synced ${path.relative(repoRoot, source)} -> ${path.relative(repoRoot, output)}`)
