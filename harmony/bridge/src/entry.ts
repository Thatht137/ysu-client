import { createHarmonyHostBridge } from "./index"

Reflect.set(globalThis, "__ORAHAKO_NATIVE_HOST__", createHarmonyHostBridge())
