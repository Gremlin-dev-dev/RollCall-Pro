import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { NewSession } from "@/lib/cr-data";
import { supabase } from "@/lib/supabase";

export type AttendanceStatus = "present" | "late_pending" | "present_late" | "rejected" | "absent";

export type SessionRecord = {
  student_id: string;
  status: AttendanceStatus;
  submitted_at: string | null;
  override_reason: string | null;
};

/** Runs a mutation, then refreshes everything the CR screens and notification badge show. */
function useCrAction<T>(fn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cr"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useSessionRecords(sessionId: string) {
  return useQuery({
    queryKey: ["cr", "session-records", sessionId],
    queryFn: async (): Promise<SessionRecord[]> => {
      const { data, error } = await supabase
        .from("attendance_records")
        .select("student_id, status, submitted_at, override_reason")
        .eq("session_id", sessionId);
      if (error) throw new Error(error.message);
      return (data ?? []) as SessionRecord[];
    },
  });
}

export function useOverrideAttendance() {
  return useCrAction(async (v: { sessionId: string; studentId: string; status: AttendanceStatus; reason: string }) => {
    const { error } = await supabase.rpc("override_attendance", {
      p_session_id: v.sessionId,
      p_student_id: v.studentId,
      p_status: v.status,
      p_reason: v.reason,
    });
    if (error) throw new Error(error.message);
  });
}

export function useUpdateSession() {
  return useCrAction(async (v: NewSession & { id: string }) => {
    const { error } = await supabase.rpc("update_attendance_session", {
      p_session_id: v.id,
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
    if (error) throw new Error(error.message);
  });
}

export function useDeleteSession() {
  return useCrAction(async (sessionId: string) => {
    const { error } = await supabase.rpc("delete_attendance_session", { p_session_id: sessionId });
    if (error) throw new Error(error.message);
  });
}

export function useUpdateClass() {
  return useCrAction(
    async (v: { id: string; name: string; department: string; programme: string; level: string; academicSession: string; semester: string }) => {
      const { error } = await supabase
        .from("class_groups")
        .update({
          name: v.name.trim(),
          department: v.department.trim(),
          programme: v.programme.trim(),
          level: v.level.trim(),
          academic_session: v.academicSession.trim(),
          semester: v.semester.trim(),
        })
        .eq("id", v.id);
      if (error) throw new Error(error.message);
    },
  );
}






export type DeviceRequest = {
  id: string;
  label: string | null;
  created_at: string;
  student_name: string;
  matric_number: string | null;
  photo_path: string | null;
};

/** Students asking to use a new phone, waiting for this CR. */
export function useDeviceRequests() {
  return useQuery({
    queryKey: ["cr", "device-requests"],
    queryFn: async (): Promise<DeviceRequest[]> => {
      const { data, error } = await supabase
        .from("student_devices")
        .select("id, label, created_at, student:profiles!student_id(full_name, matric_number, photo_path)")
        .eq("status", "pending")
        .order("created_at");
      if (error) throw new Error(error.message);
      type Person = { full_name: string; matric_number: string | null; photo_path: string | null };
      type Raw = { id: string; label: string | null; created_at: string; student: Person | Person[] | null };
      return ((data ?? []) as unknown as Raw[]).map((row) => {
        const person = Array.isArray(row.student) ? row.student[0] : row.student;
        return {
          id: row.id,
          label: row.label,
          created_at: row.created_at,
          student_name: person?.full_name ?? "Unknown student",
          matric_number: person?.matric_number ?? null,
          photo_path: person?.photo_path ?? null,
        };
      });
    },
  });
}

export function useDecideDevice() {
  return useCrAction(async (v: { id: string; approve: boolean }) => {
    const { error } = await supabase.rpc("decide_device_change", { p_device_id: v.id, p_approve: v.approve });
    if (error) throw new Error(error.message);
  });
}


