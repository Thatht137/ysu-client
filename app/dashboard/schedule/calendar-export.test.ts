import { describe, expect, it } from "vitest"
import {
  expandScheduleCourses,
  resolveSchedulePatches,
  type SchedulePatch,
} from "@/lib/academic/schedule-patches"
import { buildScheduleCalendar } from "./calendar-export"

const courses = [
  {
    scheduleId: "physics",
    name: "大学物理".repeat(8) + ",实验;课",
    teacher: "老师\n助教",
    classroom: "A\\101",
    weekDay: 1,
    startSection: 1,
    endSection: 2,
    weekList: [1],
  },
]

const periods = [
  { section: 1, isInUse: true, startTime: "07:30", endTime: "08:10" },
  { section: 2, isInUse: true, startMinute: 500, endMinute: 540 },
]

describe("buildScheduleCalendar", () => {
  it("exports the adjusted occurrence at the correct Beijing time", () => {
    const termStart = "2026-08-31"
    const source = expandScheduleCourses(courses, termStart, 2)
    const patch: SchedulePatch = {
      id: "move",
      kind: "course",
      mode: "move",
      sourceDate: termStart,
      targetDate: "2026-09-02",
      classroom: "C,201;东",
      note: "",
      createdAt: "2026-08-01T00:00:00Z",
      enabled: true,
      source,
      replaced: [],
      dependsOn: [],
    }
    const adjusted = resolveSchedulePatches(courses, termStart, 2, [patch])
    const calendar = buildScheduleCalendar(
      adjusted.courses,
      periods,
      new Date("2026-08-30T00:00:00Z")
    )
    const unfolded = calendar?.replace(/\r\n /g, "")
    expect(unfolded?.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(unfolded).toContain("DTSTART:20260901T233000Z\r\n")
    expect(unfolded).toContain("DTEND:20260902T010000Z\r\n")
    expect(unfolded).toContain("LOCATION:C\\,201\\;东\r\n")
    expect(unfolded).toContain("DESCRIPTION:老师\\n助教\r\n")
    expect(unfolded).toContain(
      "SUMMARY:" + "大学物理".repeat(8) + "\\,实验\\;课\r\n"
    )
    const lengths = calendar
      ?.split("\r\n")
      .map((line) => new TextEncoder().encode(line).length)
    expect(Math.max(...(lengths ?? []))).toBeLessThanOrEqual(75)
  })

  it("does not export an incomplete timetable", () => {
    const occurrences = expandScheduleCourses(courses, "2026-08-31", 2)
    expect(buildScheduleCalendar(occurrences, [periods[0]])).toBeNull()
  })
})
