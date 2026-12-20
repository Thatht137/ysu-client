import { StoredWidgetState } from './WidgetStore'

export interface ScheduleCardCourseItem {
  name: string
  classroom: string
  timeText: string
  sectionText: string
  accentColor: string
}

export interface ScheduleCardData {
  title: string
  weekLabel: string
  dateLabel: string
  hasSynced: boolean
  isEmpty: boolean
  emptyText: string
  courseCount: number
  courses: Array<ScheduleCardCourseItem>
}

export interface ExamCardData {
  hasSynced: boolean
  hasExam: boolean
  examName: string
  daysText: string
  showDaysUnit: boolean
  dateLabel: string
  timeLabel: string
  locationLabel: string
  countLabel: string
  emptyText: string
}

interface ScheduleCourse {
  name: string
  classroom: string
  weekDay: number
  startSection: number
  endSection: number
  startTime: string
  endTime: string
  weeks: Array<number>
  date: string
}

interface ParsedWeek {
  week: number
  date: string
}

interface ExamItem {
  name: string
  startAt: string
  endAt: string
  timeText: string
  examLocation: string
  seatNumber: string
  startTimestamp: number
  endTimestamp: number
}

const WEEKDAYS: Array<string> = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const ACCENT_COLORS: Array<string> = ['#65A30D', '#2563EB', '#7C3AED', '#EA580C']

function objectValue(parent: Record<string, Object>, key: string): Record<string, Object> | null {
  const value = parent[key]
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, Object> : null
}

function stringValue(parent: Record<string, Object>, key: string): string {
  const value = parent[key]
  return typeof value === 'string' ? value : ''
}

function numberValue(parent: Record<string, Object>, key: string): number {
  const value = parent[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function dateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function midnight(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  result.setDate(result.getDate() + days)
  return result
}

function dayDifference(from: Date, to: Date): number {
  return Math.round((midnight(to).getTime() - midnight(from).getTime()) / 86400000)
}

function parseDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return null
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

function weekdayOf(date: Date): number {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

function parseWeeks(value: Object | undefined): Array<number> {
  if (!Array.isArray(value)) return []
  const weeks: Array<number> = []
  for (const week of value as Array<Object>) {
    if (typeof week === 'number' && Number.isInteger(week)) weeks.push(week)
  }
  return weeks
}

function parseCourses(snapshot: Record<string, Object> | null): Array<ScheduleCourse> {
  if (snapshot === null || !Array.isArray(snapshot['courses'])) return []
  const courses: Array<ScheduleCourse> = []
  for (const item of snapshot['courses'] as Array<Object>) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const raw = item as Record<string, Object>
    const name = stringValue(raw, 'name').trim()
    if (name.length === 0) continue
    courses.push({
      name,
      classroom: stringValue(raw, 'classroom'),
      weekDay: numberValue(raw, 'week_day'),
      startSection: numberValue(raw, 'start_section'),
      endSection: numberValue(raw, 'end_section'),
      startTime: stringValue(raw, 'start_time'),
      endTime: stringValue(raw, 'end_time'),
      weeks: parseWeeks(raw['week_list']),
      date: stringValue(raw, 'date'),
    })
  }
  return courses
}

function parseWeek(snapshot: Record<string, Object> | null): ParsedWeek | null {
  if (snapshot === null) return null
  const raw = objectValue(snapshot, 'week')
  if (raw === null) return null
  return { week: numberValue(raw, 'week'), date: stringValue(raw, 'date') }
}

function coursesOnDate(courses: Array<ScheduleCourse>, target: Date, targetWeek: number): Array<ScheduleCourse> {
  const key = dateKey(target)
  const weekday = weekdayOf(target)
  return courses.filter((course: ScheduleCourse) => {
    if (course.date.length > 0) return course.date === key
    if (course.weekDay !== weekday) return false
    return course.weeks.length === 0 || targetWeek <= 0 || course.weeks.includes(targetWeek)
  }).sort((left: ScheduleCourse, right: ScheduleCourse) => {
    const sectionOrder = left.startSection - right.startSection
    return sectionOrder !== 0 ? sectionOrder : left.startTime.localeCompare(right.startTime)
  })
}

function weekAt(week: ParsedWeek | null, target: Date): number {
  if (week === null || week.week <= 0) return 0
  const anchor = parseDate(week.date)
  if (anchor === null) return week.week
  return Math.max(1, week.week + Math.floor((dayDifference(anchor, target) + weekdayOf(anchor) - 1) / 7))
}

function courseItem(course: ScheduleCourse, index: number): ScheduleCardCourseItem {
  return {
    name: course.name,
    classroom: course.classroom,
    timeText: course.startTime.length > 0
      ? `${course.startTime}${course.endTime.length > 0 ? `-${course.endTime}` : ''}`
      : '',
    sectionText: course.startSection > 0
      ? `第 ${course.startSection}${course.endSection > course.startSection ? `-${course.endSection}` : ''} 节`
      : '',
    accentColor: ACCENT_COLORS[index % ACCENT_COLORS.length],
  }
}

export function buildScheduleCardData(state: StoredWidgetState, showTomorrow: boolean): ScheduleCardData {
  const courses = parseCourses(state.snapshot)
  const week = parseWeek(state.snapshot)
  const hasPersonalItems = courses.some((course: ScheduleCourse) => course.date.length > 0)
  const hasSynced = state.hasSnapshot && (week !== null || hasPersonalItems)
  const now = new Date()
  let target = showTomorrow ? addDays(now, 1) : now
  let displayCourses = coursesOnDate(courses, target, weekAt(week, target))
  const hasCoursesToday = displayCourses.length > 0
  let title = showTomorrow ? '明日日程' : '今日日程'

  if (!showTomorrow) {
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    displayCourses = displayCourses.filter((course: ScheduleCourse) =>
      course.endTime.length === 0 || course.endTime > currentTime)
    const showNextDay = state.settings !== null && state.settings['showNextDaySchedule'] === true
    if (displayCourses.length === 0 && showNextDay) {
      for (let offset = 1; offset <= 7; offset++) {
        const candidate = addDays(now, offset)
        const candidateCourses = coursesOnDate(courses, candidate, weekAt(week, candidate))
        if (candidateCourses.length > 0) {
          target = candidate
          displayCourses = candidateCourses
          title = offset === 1 ? '明日日程' : '后续日程'
          break
        }
      }
    }
  }

  const targetWeek = weekAt(week, target)
  const emptyText = !hasSynced
    ? '打开 App 同步日程'
    : showTomorrow
      ? '明日无日程'
      : hasCoursesToday ? '今天日程已全部结束' : '今天没有日程哦'
  return {
    title,
    weekLabel: targetWeek > 0 ? `第 ${targetWeek} 周` : '',
    dateLabel: `${target.getMonth() + 1}/${target.getDate()} ${WEEKDAYS[weekdayOf(target) - 1]}`,
    hasSynced,
    isEmpty: displayCourses.length === 0,
    emptyText,
    courseCount: displayCourses.length,
    courses: displayCourses.slice(0, 4).map((course: ScheduleCourse, index: number) => courseItem(course, index)),
  }
}

function parseExamTimestamp(value: string): number {
  if (value.length === 0) return 0
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const timestamp = new Date(normalized).getTime()
  return Number.isFinite(timestamp) ? timestamp : 0
}

function parseExams(snapshot: Record<string, Object> | null): Array<ExamItem> {
  if (snapshot === null || !Array.isArray(snapshot['exams'])) return []
  const now = Date.now()
  const exams: Array<ExamItem> = []
  for (const item of snapshot['exams'] as Array<Object>) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const raw = item as Record<string, Object>
    const name = stringValue(raw, 'name').trim() || stringValue(raw, 'exam_name').trim()
    const startAt = stringValue(raw, 'start_at')
    const endAt = stringValue(raw, 'end_at')
    const startTimestamp = parseExamTimestamp(startAt)
    const endTimestamp = parseExamTimestamp(endAt)
    const relevantTimestamp = endTimestamp > 0 ? endTimestamp : startTimestamp
    if (name.length === 0 || relevantTimestamp < now) continue
    exams.push({
      name,
      startAt,
      endAt,
      timeText: stringValue(raw, 'time_text'),
      examLocation: stringValue(raw, 'exam_location'),
      seatNumber: stringValue(raw, 'seat_number'),
      startTimestamp,
      endTimestamp,
    })
  }
  return exams.sort((left: ExamItem, right: ExamItem) => left.startTimestamp - right.startTimestamp)
}

function timePart(value: string): string {
  const match = /[T\s](\d{2}:\d{2})/.exec(value)
  return match !== null ? match[1] : ''
}

export function buildExamCardData(state: StoredWidgetState, compact: boolean): ExamCardData {
  const exams = parseExams(state.snapshot)
  const exam = exams.length > 0 ? exams[0] : null
  if (exam === null) {
    return {
      hasSynced: state.hasSnapshot,
      hasExam: false,
      examName: '',
      daysText: '',
      showDaysUnit: false,
      dateLabel: '',
      timeLabel: '',
      locationLabel: '',
      countLabel: '',
      emptyText: state.hasSnapshot ? '暂无待考' : '打开 App 同步考试',
    }
  }
  const examDate = new Date(exam.startTimestamp)
  const daysRemaining = Math.max(0, dayDifference(new Date(), examDate))
  const startTime = timePart(exam.startAt)
  const endTime = timePart(exam.endAt)
  const timeLabel = exam.timeText.length > 0
    ? exam.timeText
    : `${startTime}${endTime.length > 0 ? `-${endTime}` : ''}`
  const locationLabel = `${exam.examLocation}${exam.seatNumber.length > 0 ? ` · 座位 ${exam.seatNumber}` : ''}`
  return {
    hasSynced: state.hasSnapshot,
    hasExam: true,
    examName: exam.name,
    daysText: daysRemaining === 0 ? '今天' : String(daysRemaining),
    showDaysUnit: daysRemaining > 0,
    dateLabel: `${examDate.getMonth() + 1}月${examDate.getDate()}日`,
    timeLabel: compact ? timeLabel : timeLabel,
    locationLabel,
    countLabel: `${exams.length}场待考`,
    emptyText: '',
  }
}
