import type { GPAStats } from "@/providers/types"

export type GpaDisplayMode = "initial" | "highest"

function readGpa(raw: string | undefined, numeric: number | undefined) {
  const parsed = Number.parseFloat(raw ?? "")
  const value =
    numeric !== undefined && Number.isFinite(numeric) ? numeric : parsed

  return Number.isFinite(value)
    ? { value, text: Number.isFinite(parsed) ? raw : String(value) }
    : { value: null, text: undefined }
}

export function getPrimaryGpa(
  gpa: GPAStats | undefined,
  preference: GpaDisplayMode
) {
  const initial = readGpa(gpa?.gpaInitial, gpa?.numericGpaInitial)
  const highest = readGpa(gpa?.gpaHighest, gpa?.numericGpaHighest)
  const showHighest = preference === "highest" && highest.value !== null

  return {
    showHighest,
    primary: showHighest ? highest : initial,
    secondary: showHighest ? initial : highest,
  }
}
