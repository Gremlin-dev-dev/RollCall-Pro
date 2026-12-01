import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

type Maybe<T> = T | T[] | null | undefined;
function one<T>(value: Maybe<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

const KEY = ["student"] as const;

export type StudentClass = {
  id: string;
  name: string;
  department: string;
  programme: string;
  level: string;
  academic_session: string;
  semester: string;
  cr_name: string | null;
};

export type StudentStats = { registered_courses: number; attendance_rate: number | null };

export type CourseSummary = {
  course_id: string;
  course_code: string;
  course_title: string;
  course_semester: string;
  sessions_total: number;
  sessions_accepted: number;
};

export type OpenSession = {
  id: string;
  title: string;
  description: string | null;
  course_code: string;
  course_title: string;
  session_date: string;
  starts_at: string;
  ends_at: string;
  method: "qr" | "pin" | "qr_pin";
  late_extension_minutes: number;
  venue: string | null;
};

export type HistoryRow = {
  id: string;
  session_id: string;
  status: "present" | "late_pending" | "present_late" | "rejected" | "absent";
  submitted_at: string | null;
  course_code: string;
  course_title: string;
  session_title: string;
  session_date: string | null;
  venue: string | null;
};

export type SubmitResult = { ok: boolean; code?: string; message: string; status?: string };

export function useStudentClass() {
  return useQuery({
    queryKey: [...KEY, "class"],
    queryFn: async (): Promise<StudentClass | null> => {
      const { data, error } = await supabase
        .from("class_groups")
        .select("id, name, department, programme, level, academic_session, semester, cr:profiles!cr_id(full_name)")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const { cr, ...group } = data as unknown as Omit<StudentClass, "cr_name"> & { cr: Maybe<{ full_name: string }> };
      return { ...group, cr_name: one(cr)?.full_name ?? null };
    },
  });
}

export function useStudentStats() {
  return useQuery({
    queryKey: [...KEY, "stats"],
    queryFn: async (): Promise<StudentStats> => {
      const { data, error } = await supabase.rpc("student_stats");
      if (error) throw new Error(error.message);
      return data as StudentStats;
    },
  });
}

export function useStudentCourses() {
  return useQuery({
    queryKey: [...KEY, "courses"],
    queryFn: async (): Promise<CourseSummary[]> => {
      const { data, error } = await supabase.rpc("student_course_summary");
      if (error) throw new Error(error.message);
      return (data ?? []) as CourseSummary[];
    },
  });
}

const SESSION_COLUMNS = "id, course_code, course_title, title, description, session_date, starts_at, ends_at, method, late_extension_minutes, status, venue";

export function useOpenSessions() {
  return useQuery({
    queryKey: [...KEY, "open-sessions"],
    refetchInterval: 20_000,
    queryFn: async (): Promise<OpenSession[]> => {
      const { data, error } = await supabase.from("student_sessions").select(SESSION_COLUMNS).eq("status", "open").order("starts_at", { ascending: false });
      if (error) throw new Error(error.message);
      // Hide sessions whose window (end time + late extension) has already passed, without waiting for the server timer.
      return ((data ?? []) as unknown as OpenSession[]).filter((session) => Date.now() <= new Date(session.ends_at).getTime() + session.late_extension_minutes * 60_000);
    },
  });
}

export function useHistory() {
  return useQuery({
    queryKey: [...KEY, "history"],
    queryFn: async (): Promise<HistoryRow[]> => {
      const [records, sessions] = await Promise.all([
        supabase.from("attendance_records").select("id, session_id, status, submitted_at, created_at").order("created_at", { ascending: false }),
        supabase.from("student_sessions").select("id, course_code, course_title, title, session_date, venue"),
      ]);
      if (records.error) throw new Error(records.error.message);
      if (sessions.error) throw new Error(sessions.error.message);
      const byId = new Map<string, { course_code: string; course_title: string; title: string; session_date: string; venue: string | null }>();
      for (const s of (sessions.data ?? []) as unknown as { id: string; course_code: string; course_title: string; title: string; session_date: string; venue: string | null }[]) byId.set(s.id, s);
      return ((records.data ?? []) as unknown as Pick<HistoryRow, "id" | "session_id" | "status" | "submitted_at">[]).map((r) => {
        const session = byId.get(r.session_id);
        return {
          ...r,
          course_code: session?.course_code ?? "—",
          course_title: session?.course_title ?? "",
          session_title: session?.title ?? "—",
          session_date: session?.session_date ?? null,
          venue: session?.venue ?? null,
        };
      });
    },
  });
}

export function useSubmitAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { sessionId: string; pin: string; qrToken: string; lat: number; lng: number; accuracy: number }): Promise<SubmitResult> => {
      const { data, error } = await supabase.rpc("submit_attendance", {
        p_session_id: v.sessionId,
        p_pin: v.pin || null,
        p_qr_token: v.qrToken || null,
        p_lat: v.lat,
        p_lng: v.lng,
        p_accuracy: v.accuracy,
      });
      if (error) throw new Error(error.message);
      return data as SubmitResult;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
