import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

type Maybe<T> = T | T[] | null | undefined;

/** PostgREST returns a to-one embed as an object, but guard against an array. */
function one<T>(value: Maybe<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type AdminStats = {
  total_crs: number;
  pending_applications: number;
  approved_crs: number;
  suspended_crs: number;
  class_groups: number;
  students: number;
};

export type ApplicantInfo = {
  id: string;
  full_name: string;
  email: string | null;
  matric_number: string | null;
  department: string | null;
  programme: string | null;
  level: string | null;
  academic_session: string | null;
  semester: string | null;
};

export type ApplicationRow = {
  id: string;
  status: "pending" | "approved" | "rejected";
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  applicant: ApplicantInfo | null;
};

export type ApprovedCrRow = {
  id: string;
  full_name: string;
  email: string | null;
  department: string | null;
  status: "pending" | "active" | "suspended" | "rejected";
  created_at: string;
  class_name: string | null;
};

export type ClassGroupRow = {
  id: string;
  name: string;
  department: string;
  programme: string;
  level: string;
  academic_session: string;
  semester: string;
  created_at: string;
  cr_name: string | null;
  cr_status: string | null;
  student_count: number;
};

export type StudentRow = {
  id: string;
  full_name: string;
  matric_number: string | null;
  created_at: string;
  membership_status: "pending" | "verified" | "rejected" | null;
  class_id: string | null;
  class_name: string | null;
  cr_name: string | null;
};

export type ActivityRow = {
  id: number;
  event: string;
  created_at: string;
  actor_name: string | null;
  subjects: string[];
};

const ADMIN_KEY = ["admin"] as const;

export function useAdminStats() {
  return useQuery({
    queryKey: [...ADMIN_KEY, "stats"],
    queryFn: async (): Promise<AdminStats> => {
      const { data, error } = await supabase.rpc("admin_stats");
      if (error) throw new Error(error.message);
      return data as AdminStats;
    },
  });
}

export function useApplications() {
  return useQuery({
    queryKey: [...ADMIN_KEY, "applications"],
    queryFn: async (): Promise<ApplicationRow[]> => {
      const { data, error } = await supabase
        .from("cr_applications")
        .select(
          "id, status, rejection_reason, created_at, reviewed_at, applicant:profiles!applicant_id(id, full_name, email, matric_number, department, programme, level, academic_session, semester)",
        )
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as unknown as (Omit<ApplicationRow, "applicant"> & { applicant: Maybe<ApplicantInfo> })[];
      return rows.map((row) => ({ ...row, applicant: one(row.applicant) }));
    },
  });
}

export function useApprovedCrs() {
  return useQuery({
    queryKey: [...ADMIN_KEY, "crs"],
    queryFn: async (): Promise<ApprovedCrRow[]> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, department, status, created_at, class_groups(name)")
        .eq("role", "cr")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as unknown as (Omit<ApprovedCrRow, "class_name"> & { class_groups: Maybe<{ name: string }> })[];
      return rows.map(({ class_groups, ...row }) => ({ ...row, class_name: one(class_groups)?.name ?? null }));
    },
  });
}

export function useClassGroups() {
  return useQuery({
    queryKey: [...ADMIN_KEY, "class-groups"],
    queryFn: async (): Promise<ClassGroupRow[]> => {
      const { data, error } = await supabase
        .from("class_groups")
        .select(
          "id, name, department, programme, level, academic_session, semester, created_at, cr:profiles!cr_id(full_name, status), student_memberships(count)",
        )
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      type Raw = Omit<ClassGroupRow, "cr_name" | "cr_status" | "student_count"> & {
        cr: Maybe<{ full_name: string; status: string }>;
        student_memberships: { count: number }[] | null;
      };
      return ((data ?? []) as unknown as Raw[]).map(({ cr, student_memberships, ...row }) => ({
        ...row,
        cr_name: one(cr)?.full_name ?? null,
        cr_status: one(cr)?.status ?? null,
        student_count: student_memberships?.[0]?.count ?? 0,
      }));
    },
  });
}

export function useAllStudents() {
  return useQuery({
    queryKey: [...ADMIN_KEY, "students"],
    queryFn: async (): Promise<StudentRow[]> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, matric_number, created_at, student_memberships!student_id(status, class_group_id, class_groups(name, cr:profiles!cr_id(full_name)))")
        .eq("role", "student")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      type Group = { name: string; cr: Maybe<{ full_name: string }> };
      type Membership = { status: StudentRow["membership_status"]; class_group_id: string; class_groups: Maybe<Group> };
      type Raw = Omit<StudentRow, "membership_status" | "class_id" | "class_name" | "cr_name"> & { student_memberships: Maybe<Membership> };
      return ((data ?? []) as unknown as Raw[]).map(({ student_memberships, ...row }) => {
        const membership = one(student_memberships);
        const group = one(membership?.class_groups);
        return {
          ...row,
          membership_status: membership?.status ?? null,
          class_id: membership?.class_group_id ?? null,
          class_name: group?.name ?? null,
          cr_name: one(group?.cr)?.full_name ?? null,
        };
      });
    },
  });
}

const SUBJECT_KEYS = ["applicant_id", "cr_id", "student_id"] as const;

export function useActivityLogs() {
  return useQuery({
    queryKey: [...ADMIN_KEY, "activity"],
    queryFn: async (): Promise<ActivityRow[]> => {
      const { data, error } = await supabase
        .from("activity_logs")
        .select("id, event, details, created_at, actor:profiles!actor_id(full_name, email)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      type Raw = {
        id: number;
        event: string;
        details: Record<string, unknown> | null;
        created_at: string;
        actor: Maybe<{ full_name: string; email: string | null }>;
      };
      const logs = (data ?? []) as unknown as Raw[];

      const ids = new Set<string>();
      for (const log of logs) {
        for (const key of SUBJECT_KEYS) {
          const value = log.details?.[key];
          if (typeof value === "string") ids.add(value);
        }
      }
      const names = new Map<string, string>();
      if (ids.size > 0) {
        const lookup = await supabase.from("profiles").select("id, full_name").in("id", [...ids]);
        for (const person of (lookup.data ?? []) as { id: string; full_name: string }[]) names.set(person.id, person.full_name);
      }

      return logs.map((log) => ({
        id: log.id,
        event: log.event,
        created_at: log.created_at,
        actor_name: one(log.actor)?.full_name ?? null,
        subjects: SUBJECT_KEYS.flatMap((key) => {
          const value = log.details?.[key];
          const name = typeof value === "string" ? names.get(value) : undefined;
          return name ? [name] : [];
        }),
      }));
    },
  });
}

export function useReviewApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; approve: boolean; reason?: string }) => {
      const { error } = await supabase.rpc("review_cr_application", {
        p_application_id: input.id,
        p_approve: input.approve,
        p_reason: input.reason ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEY });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useSetCrStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; status: "active" | "suspended" }) => {
      const { error } = await supabase.rpc("set_cr_account_status", { p_cr_id: input.id, p_status: input.status });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEY });
    },
  });
}
