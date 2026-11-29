import {
  Activity,
  Bell,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
  UserRound,
  UserRoundCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Role = "admin" | "cr" | "student";
export type Section = string;

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Platform administrator",
  cr: "Class representative",
  student: "Student",
};

export type NavigationItem = { id: Section; label: string; icon: LucideIcon };

export const NAVIGATION: Record<Role, NavigationItem[]> = {
  admin: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "applications", label: "CR applications", icon: ClipboardList },
    { id: "approved-crs", label: "Approved CRs", icon: UserRoundCheck },
    { id: "class-groups", label: "Class groups", icon: GraduationCap },
    { id: "all-students", label: "Students", icon: Users },
    { id: "activity", label: "Activity logs", icon: Activity },
    { id: "admin-notifications", label: "Notifications", icon: Bell },
    { id: "admin-settings", label: "Settings", icon: Settings },
  ],
  cr: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "my-class", label: "My class", icon: GraduationCap },
    { id: "class-students", label: "Students", icon: Users },
    { id: "courses", label: "Courses", icon: BookOpen },
    { id: "sessions", label: "Attendance sessions", icon: CalendarCheck },
    { id: "late-attendance", label: "Late attendance", icon: ClipboardList },
    { id: "reports", label: "Attendance reports", icon: FileBarChart },
    { id: "cr-notifications", label: "Notifications", icon: Bell },
    { id: "cr-profile", label: "Profile", icon: UserRound },
  ],
  student: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "mark-attendance", label: "Mark attendance", icon: CalendarCheck },
    { id: "my-courses", label: "My courses", icon: BookOpen },
    { id: "history", label: "Attendance history", icon: ClipboardList },
    { id: "student-notifications", label: "Notifications", icon: Bell },
    { id: "student-profile", label: "My profile", icon: UserRound },
  ],
};

export const SECTION_COPY: Record<string, { title: string; description: string }> = {
  overview: { title: "Overview", description: "Your attendance workspace, without the noise." },
  applications: { title: "CR applications", description: "Review class representative applications." },
  "approved-crs": { title: "Approved CRs", description: "Manage approved class representative accounts." },
  "class-groups": { title: "Class groups", description: "View the class groups on the platform." },
  "all-students": { title: "Students", description: "View registered student accounts." },
  activity: { title: "Activity logs", description: "A chronological record of platform events." },
  "admin-notifications": { title: "Notifications", description: "Important platform and application updates." },
  "admin-settings": { title: "Settings", description: "Platform information, academic defaults, and security." },
  "my-class": { title: "My class", description: "Your class group and registration code." },
  "class-students": { title: "Students", description: "Review and verify students in your class." },
  courses: { title: "Courses", description: "Manage courses for your class group." },
  sessions: { title: "Attendance sessions", description: "Create and monitor course attendance." },
  "late-attendance": { title: "Late attendance", description: "Review submissions awaiting your decision." },
  reports: { title: "Attendance reports", description: "Filter and export attendance records." },
  "cr-notifications": { title: "Notifications", description: "Student, verification, and attendance updates." },
  "cr-profile": { title: "Profile", description: "Your class representative profile." },
  "mark-attendance": { title: "Mark attendance", description: "Submit attendance for an active class session." },
  "my-courses": { title: "My courses", description: "Courses registered to your class group." },
  history: { title: "Attendance history", description: "Your personal attendance records." },
  "student-notifications": { title: "Notifications", description: "Updates related to your classes and attendance." },
  "student-profile": { title: "My profile", description: "Your student account information." },
};