import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

type Maybe<T> = T | T[] | null | undefined;
function one<T>(value: Maybe<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

const CR_KEY = ["cr"] as const;

function failure(error: { message: string; code?: string }): Error {
  if (error.code === "23505") return new Error("That course code is already used in your class.");
  return new Error(error.message);
}

export type CrStats = {
  total_students: number;
  pending_verification: number;
  total_courses: number;
  attendance_sessions: number;
  pending_late: number;
};

export type MyClass = {
  id: string;
  name: string;
  department: string;
  programme: string;
  level: string;
  academic_session: string;
  semester: string;
  created_at: string;
  code: string | null;
  code_rotated_at: string | null;
};

export type ClassStudent = {
  id: string;
  student_id: string;
  photo_path: string | null;
  status: "pending" | "verified" | "rejected";
  created_at: string;
  full_name: string;
  matric_number: string | null;
};

export type CourseRow = {
  id: string;
  code: string;
  title: string;
  semester: string;
  description: string | null;
  status: "active" | "archived";
  session_count: number;
};

export type SessionRow = {
  id: string;
  course_id: string;
  ref_lat: number;
  ref_lng: number;
  venue: string | null;
  title: string;
  description: string | null;
  session_date: string;
  starts_at: string;
  ends_at: string;
  method: "qr" | "pin" | "qr_pin";
  radius_m: number;
  late_extension_minutes: number;
  status: "scheduled" | "open" | "closed";
  course_code: string;
  course_title: string;
  pin: string | null;
  qr_token: string | null;
  submissions: number;
};

export type LateRow = {
  id: string;
  status: "late_pending" | "present_late" | "rejected";
  submitted_at: string | null;
  student_name: string;
  matric_number: string | null;
  course_code: string;
  session_title: string;
};

export function useCrStats() {
  return useQuery({
    queryKey: [...CR_KEY, "stats"],
    queryFn: async (): Promise<CrStats> => {
      const { data, error } = await supabase.rpc("cr_stats");
      if (error) throw new Error(error.message);
      return data as CrStats;
    },
  });
}

export function useMyClass() {
  return useQuery({
    queryKey: [...CR_KEY, "class"],
    queryFn: async (): Promise<MyClass | null> => {
      const { data, error } = await supabase
        .from("class_groups")
        .select("id, name, department, programme, level, academic_session, semester, created_at, class_codes(code, rotated_at)")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const { class_codes, ...group } = data as unknown as Omit<MyClass, "code" | "code_rotated_at"> & {
        class_codes: Maybe<{ code: string; rotated_at: string }>;
      };
      const code = one(class_codes);
      return { ...group, code: code?.code ?? null, code_rotated_at: code?.rotated_at ?? null };
    },
  });
}

export function useClassStudents() {
  return useQuery({
    queryKey: [...CR_KEY, "students"],
    queryFn: async (): Promise<ClassStudent[]> => {
      const { data, error } = await supabase
        .from("student_memberships")
        .select("id, student_id, status, created_at, student:profiles!student_id(full_name, matric_number, photo_path)")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      type Raw = Omit<ClassStudent, "full_name" | "matric_number" | "photo_path"> & { student: Maybe<{ full_name: string; matric_number: string | null; photo_path: string | null }> };
      return ((data ?? []) as unknown as Raw[]).map(({ student, ...row }) => ({
        ...row,
        full_name: one(student)?.full_name ?? "Unknown student",
        matric_number: one(student)?.matric_number ?? null,
        photo_path: one(student)?.photo_path ?? null,
      }));
    },
  });
}

export function useCourses() {
  return useQuery({
    queryKey: [...CR_KEY, "courses"],
    queryFn: async (): Promise<CourseRow[]> => {
      const { data, error } = await supabase
        .from("courses")
        .select("id, code, title, semester, description, status, attendance_sessions(count)")
        .order("code");
      if (error) throw new Error(error.message);
      type Raw = Omit<CourseRow, "session_count"> & { attendance_sessions: { count: number }[] | null };
      return ((data ?? []) as unknown as Raw[]).map(({ attendance_sessions, ...row }) => ({ ...row, session_count: attendance_sessions?.[0]?.count ?? 0 }));
    },
  });
}

export function useSessions() {
  return useQuery({
    queryKey: [...CR_KEY, "sessions"],
    refetchInterval: 30_000,
    queryFn: async (): Promise<SessionRow[]> => {
      const { data, error } = await supabase
        .from("attendance_sessions")
        .select(
          "id, course_id, title, description, session_date, starts_at, ends_at, method, radius_m, ref_lat, ref_lng, venue, late_extension_minutes, status, course:courses(code, title), session_credentials(pin, qr_token), attendance_records(count)",
        )
        .order("starts_at", { ascending: false });
      if (error) throw new Error(error.message);
      type Raw = Omit<SessionRow, "course_code" | "course_title" | "pin" | "qr_token" | "submissions"> & {
        course: Maybe<{ code: string; title: string }>;
        session_credentials: Maybe<{ pin: string | null; qr_token: string | null }>;
        attendance_records: { count: number }[] | null;
      };
      return ((data ?? []) as unknown as Raw[]).map(({ course, session_credentials, attendance_records, ...row }) => ({
        ...row,
        course_code: one(course)?.code ?? "—",
        course_title: one(course)?.title ?? "",
        pin: one(session_credentials)?.pin ?? null,
        qr_token: one(session_credentials)?.qr_token ?? null,
        submissions: attendance_records?.[0]?.count ?? 0,
      }));
    },
  });
}

export function useLateRecords() {
  return useQuery({
    queryKey: [...CR_KEY, "late"],
    queryFn: async (): Promise<LateRow[]> => {
      const { data, error } = await supabase
        .from("attendance_records")
        .select("id, status, submitted_at, student:profiles!student_id(full_name, matric_number), session:attendance_sessions(title, course:courses(code))")
        .in("status", ["late_pending", "present_late", "rejected"])
        .not("submitted_at", "is", null)
        .order("submitted_at", { ascending: false });
      if (error) throw new Error(error.message);
      type Raw = Pick<LateRow, "id" | "status" | "submitted_at"> & {
        student: Maybe<{ full_name: string; matric_number: string | null }>;
        session: Maybe<{ title: string; course: Maybe<{ code: string }> }>;
      };
      return ((data ?? []) as unknown as Raw[]).map((row) => {
        const session = one(row.session);
        return {
          id: row.id,
          status: row.status,
          submitted_at: row.submitted_at,
          student_name: one(row.student)?.full_name ?? "Unknown student",
          matric_number: one(row.student)?.matric_number ?? null,
          course_code: one(session?.course)?.code ?? "—",
          session_title: session?.title ?? "—",
        };
      });
    },
  });
}

/** Runs a mutation and refreshes everything the CR dashboard and notification badge show. */
function useCrMutation<T>(fn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CR_KEY });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useCreateClass() {
  return useCrMutation(async (v: { name: string; department: string; programme: string; level: string; academicSession: string; semester: string }) => {
    const { error } = await supabase.rpc("create_class_group", {
      p_name: v.name,
      p_department: v.department,
      p_programme: v.programme,
      p_level: v.level,
      p_academic_session: v.academicSession,
      p_semester: v.semester,
    });
    if (error) throw failure(error);
  });
}

export function useRegenerateCode() {
  return useCrMutation<void>(async () => {
    const { error } = await supabase.rpc("regenerate_class_code");
    if (error) throw failure(error);
  });
}

export function useDecideMembership() {
  return useCrMutation(async (v: { id: string; verify: boolean }) => {
    const { error } = await supabase.rpc("decide_membership", { p_membership_id: v.id, p_verify: v.verify });
    if (error) throw failure(error);
  });
}

export function useSaveCourse() {
  return useCrMutation(async (v: { id?: string; classId: string; code: string; title: string; semester: string; description: string }) => {
    const fields = { code: v.code.trim(), title: v.title.trim(), semester: v.semester.trim(), description: v.description.trim() || null };
    const result = v.id
      ? await supabase.from("courses").update(fields).eq("id", v.id)
      : await supabase.from("courses").insert({ ...fields, class_group_id: v.classId });
    if (result.error) throw failure(result.error);
  });
}

export function useSetCourseStatus() {
  return useCrMutation(async (v: { id: string; status: "active" | "archived" }) => {
    const { error } = await supabase.from("courses").update({ status: v.status }).eq("id", v.id);
    if (error) throw failure(error);
  });
}

export type NewSession = {
  courseId: string;
  venue: string;
  title: string;
  description: string;
  sessionDate: string;
  startsAt: string;
  endsAt: string;
  method: "qr" | "pin" | "qr_pin";
  lat: number;
  lng: number;
  radius: number;
  lateMinutes: number;
};

export function useCreateSession() {
  return useCrMutation(async (v: NewSession) => {
    const { error } = await supabase.rpc("create_attendance_session", {
      p_course_id: v.courseId,
      p_title: v.title,
      p_description: v.description,
      p_session_date: v.sessionDate,
      p_starts_at: v.startsAt,
      p_ends_at: v.endsAt,
      p_method: v.method,
      p_ref_lat: v.lat,
      p_ref_lng: v.lng,
      p_radius_m: v.radius,
      p_late_extension_minutes: v.lateMinutes,
      p_venue: v.venue,
    });
    if (error) throw failure(error);
  });
}

export function useSessionAction() {
  return useCrMutation(async (v: { id: string; action: "open" | "close" }) => {
    const { error } = await supabase.rpc(v.action === "open" ? "open_session" : "close_session", { p_session_id: v.id });
    if (error) throw failure(error);
  });
}

export function useDecideLate() {
  return useCrMutation(async (v: { id: string; accept: boolean }) => {
    const { error } = await supabase.rpc("decide_late_attendance", { p_record_id: v.id, p_accept: v.accept });
    if (error) throw failure(error);
  });
}

export function useUpdateProfile() {
  return useMutation({
    mutationFn: async (v: { id: string; full_name: string; department: string; programme: string; level: string; academic_session: string; semester: string }) => {
      const { id, ...fields } = v;
      const { error } = await supabase.from("profiles").update(fields).eq("id", id);
      if (error) throw new Error(error.message);
    },
  });
}

export type ReportRecord = {
  id: string;
  status: "present" | "late_pending" | "present_late" | "rejected" | "absent";
  submitted_at: string | null;
  student_name: string;
  matric_number: string | null;
  session_id: string;
  session_title: string;
  session_date: string | null;
  course_id: string;
  course_code: string;
  course_title: string;
  semester: string;
};

/** Loads every attendance record of the CR's class (RLS limits it), page by page. */
export function useReportRecords() {
  return useQuery({
    queryKey: [...CR_KEY, "report"],
    queryFn: async (): Promise<ReportRecord[]> => {
      type Raw = {
        id: string;
        status: ReportRecord["status"];
        submitted_at: string | null;
        student: Maybe<{ full_name: string; matric_number: string | null }>;
        session: Maybe<{ id: string; title: string; session_date: string; course: Maybe<{ id: string; code: string; title: string; semester: string }> }>;
      };
      const out: ReportRecord[] = [];
      for (let from = 0; from < 20000; from += 1000) {
        const { data, error } = await supabase
          .from("attendance_records")
          .select("id, status, submitted_at, student:profiles!student_id(full_name, matric_number), session:attendance_sessions(id, title, session_date, course:courses(id, code, title, semester))")
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        const page = (data ?? []) as unknown as Raw[];
        for (const row of page) {
          const session = one(row.session);
          const course = one(session?.course);
          out.push({
            id: row.id,
            status: row.status,
            submitted_at: row.submitted_at,
            student_name: one(row.student)?.full_name ?? "Unknown student",
            matric_number: one(row.student)?.matric_number ?? null,
            session_id: session?.id ?? "",
            session_title: session?.title ?? "—",
            session_date: session?.session_date ?? null,
            course_id: course?.id ?? "",
            course_code: course?.code ?? "—",
            course_title: course?.title ?? "",
            semester: course?.semester ?? "",
          });
        }
        if (page.length < 1000) break;
      }
      return out;
    },
  });
}
