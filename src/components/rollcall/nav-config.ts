import type { Role } from "@/components/rollcall/model";

/** The four buttons shown on the phone's bottom bar. Everything else goes under "More". */
export const PRIMARY_NAV: Record<Role, string[]> = {
  student: ["overview", "mark-attendance", "my-courses", "history"],
  cr: ["overview", "sessions", "class-students", "late-attendance"],
  admin: ["overview", "applications", "class-groups", "admin-notifications"],
};

/** Short names that fit under the icons. */
export const SHORT_LABELS: Record<string, string> = {
  overview: "Home",
  "mark-attendance": "Attend",
  "my-courses": "Courses",
  history: "History",
  sessions: "Sessions",
  "class-students": "Students",
  "late-attendance": "Late",
  applications: "Applications",
  "class-groups": "Classes",
  "admin-notifications": "Inbox",
};
