import type { ScheduleOccurrence } from "@/lib/academic/schedule-patches"
import type { ClassPeriod } from "@/providers/types"
import { buildSectionTimeMap } from "./schedule-utils"

function calendarTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, "")
}

function escapeCalendarText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|[\r\n]/g, "\\n")
    .replace(/[,;]/g, "\\$&")
}

function foldCalendarLine(line: string): string {
  const encoder = new TextEncoder()
  let result = ""
  let size = 0
  for (const character of line) {
    const bytes = encoder.encode(character).length
    if (size + bytes > 75) {
      result += "\r\n "
      size = 1
    }
    result += character
    size += bytes
  }
  return result
}

export function buildScheduleCalendar(
  courses: ScheduleOccurrence[],
  periods: ClassPeriod[],
  now = new Date()
): string | null {
  const times = buildSectionTimeMap(periods)
  const timestamp = calendarTimestamp(now)
  const events: string[] = []
  const seen = new Set<string>()
  for (const course of courses) {
    if (seen.has(course.occurrenceId)) continue
    const start = times[course.startSection]?.[0]
    const end = times[course.endSection]?.[1]
    // 教务日期和节次采用北京时间。
    const midnight = Date.parse(`${course.date}T00:00:00+08:00`)
    if (
      !Number.isFinite(midnight) ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      start >= end ||
      end > 24 * 60
    ) {
      return null
    }
    seen.add(course.occurrenceId)
    events.push(
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(course.occurrenceId)}@ysu-client`,
      `DTSTAMP:${timestamp}`,
      `DTSTART:${calendarTimestamp(new Date(midnight + start * 60_000))}`,
      `DTEND:${calendarTimestamp(new Date(midnight + end * 60_000))}`,
      `SUMMARY:${escapeCalendarText(course.name)}`
    )
    if (course.classroom) {
      events.push(`LOCATION:${escapeCalendarText(course.classroom)}`)
    }
    if (course.teacher) {
      events.push(`DESCRIPTION:${escapeCalendarText(course.teacher)}`)
    }
    events.push("END:VEVENT")
  }
  if (events.length === 0) return null
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//YSU Client//Schedule//EN",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
  ].map(foldCalendarLine).join("\r\n") + "\r\n"
}
