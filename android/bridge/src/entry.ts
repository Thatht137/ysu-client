import { createCapacitorHostBridge } from "./index"

Reflect.set(globalThis, "__ORAHAKO_NATIVE_HOST__", createCapacitorHostBridge())
