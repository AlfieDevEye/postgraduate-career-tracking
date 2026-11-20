import { supabase } from "@/lib/supabase";

export type StudentRegistration = {
  profile: Record<string, unknown> | null;
  academic: Record<string, unknown> | null;
  skills: { skill_id: string }[];
  customSkills: { id: string; name: string }[];
  preference: { no_side_skills: boolean } | null;
  employment: Record<string, unknown> | null;
  employmentHistory: Record<string, unknown>[];
  employmentStatuses: { id: string; name: string }[];
  furtherStudies: { institution_name: string; city: string; country: string } | null;
  workInterests: { option_code: string; custom_interest: string | null }[];
};

// Queries only columns already used by registration writes, plus explicit known lookup IDs.
export async function getStudentRegistration(studentId: string): Promise<StudentRegistration> {
  const [profileResult, academicResult, skillsResult, customSkillsResult, preferenceResult, employmentResult, statusesResult, furtherStudiesResult, workInterestsResult] = await Promise.all([
    supabase.from("student_profiles").select("student_id,first_name,middle_name,last_name,email,phone,country,state,city").eq("student_id", studentId).maybeSingle(),
    supabase.from("student_academic_records").select("id,student_id,programme_id,degree_type,admission_year,programme_start_date,academic_status,graduation_date").eq("student_id", studentId).limit(1).maybeSingle(),
    supabase.from("student_skills").select("skill_id").eq("student_id", studentId),
    supabase.from("student_custom_skills").select("id,name").eq("student_id", studentId),
    supabase.from("student_skill_preferences").select("no_side_skills").eq("student_id", studentId).maybeSingle(),
    supabase.from("employment_history").select("id,student_id,employment_status_id,job_title,employer_name,country,state,city,is_current").eq("student_id", studentId),
    supabase.from("employment_statuses").select("id,name").order("name"),
    supabase.from("student_further_studies").select("institution_name,city,country,is_current").eq("student_id", studentId).eq("is_current", true).maybeSingle(),
    supabase.from("student_work_interests").select("option_code,custom_interest").eq("student_id", studentId),
  ]);
  const failed = [profileResult, academicResult, skillsResult, customSkillsResult, preferenceResult, employmentResult, statusesResult, furtherStudiesResult, workInterestsResult].find((result) => result.error);
  if (failed?.error) throw failed.error;
  const employmentHistory = employmentResult.data ?? [];
  return {
    profile: profileResult.data,
    academic: academicResult.data,
    skills: skillsResult.data ?? [],
    customSkills: customSkillsResult.data ?? [],
    preference: preferenceResult.data,
    employment: employmentHistory.find((row) => row.is_current) ?? null,
    employmentHistory,
    employmentStatuses: statusesResult.data ?? [],
    furtherStudies: furtherStudiesResult.data,
    workInterests: workInterestsResult.data ?? [],
  };
}

export function registrationResumeStep(record: StudentRegistration): number {
  if (!record.profile) return 1;
  if (!record.academic) return 2;
  // Before the explicit preference existed, a completed registration could have no skill rows.
  if (record.employment) return 0;
  if (record.skills.length || record.preference) return 4;
  if (!record.skills.length && !record.preference) return 3;
  return 3;
}
