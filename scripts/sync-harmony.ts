import { cp, mkdir, rm } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import "./build-harmony-bridge"
import { isExcludedFromNativeWeb } from "./inspect-native-package"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const source = path.join(repoRoot, "dist")
const output = path.join(repoRoot, "harmony/entry/src/main/resources/rawfile/web")

await rm(output, { recursive: true, force: true })
await mkdir(path.dirname(output), { recursive: true })
await cp(source, output, {
  recursive: true,
  filter: (entry) => {
    const relative = path.relative(source, entry)
    if (!relative) return true
    return !isExcludedFromNativeWeb("hap", relative.split(path.sep).join("/"))
  },
})
console.log(`Synced ${path.relative(repoRoot, source)} -> ${path.relative(repoRoot, output)}`)
