import type { Course, TeamDay } from "./types";
import { currentCourseDay } from "./format";

/** Number of course days that should be evaluated by now (all days once the course is over). */
export function daysDue(course: Pick<Course, "start_date" | "days">): number {
  const start = new Date(course.start_date + "T00:00:00").getTime();
  if (Date.now() < start) return 0;
  const cur = currentCourseDay(course.start_date, course.days);
  return cur ?? course.days;
}

export interface TeamProgress { team: number; done: number[] }

export function courseProgress(course: Course, teamDays: TeamDay[]) {
  const teams: TeamProgress[] = Array.from({ length: course.teams_count }, (_, i) => ({
    team: i + 1,
    done: teamDays.filter((t) => t.course_id === course.id && t.team === i + 1 && t.completed).map((t) => t.day),
  }));
  const due = daysDue(course);
  let pending = 0;
  for (const t of teams) for (let d = 1; d <= due; d++) if (!t.done.includes(d)) pending++;
  const total = course.days * course.teams_count;
  const completed = teams.reduce((a, t) => a + t.done.length, 0);
  return { teams, due, pending, total, completed, current: currentCourseDay(course.start_date, course.days) };
}
