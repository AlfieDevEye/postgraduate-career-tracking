import { supabase } from "@/lib/supabase";
import { employmentKind } from "@/lib/career-fields";

export type WorkInterestSelection = { option_code: string; custom_interest: string | null };

const normalized = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export async function saveEmploymentStatus(
  studentId: string,
  statusId: string,
  statusName: string,
  details: { job_title: string | null; employer_name: string | null; country: string | null; state: string | null; city: string | null },
) {
  const nextKind = employmentKind(statusName);
  const nextIsStatusOnly = nextKind === "unemployed" || nextKind === "further_studies";
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user || auth.user.id !== studentId) throw new Error("The authenticated student does not match the employment record owner.");

  const employmentDetails = nextIsStatusOnly
    ? { p_job_title: null, p_employer_name: null, p_country: null, p_state: null, p_city: null }
    : {
      p_job_title: details.job_title,
      p_employer_name: details.employer_name,
      p_country: details.country,
      p_state: details.state,
      p_city: details.city,
    };
  const { error } = await supabase.rpc("save_student_employment_status", {
    p_status_id: statusId,
    ...employmentDetails,
  });
  if (error) throw error;
}

export async function syncWorkInterests(studentId: string, selections: WorkInterestSelection[]) {
  const clean = selections
    .filter((item) => item.option_code !== "others" || Boolean(item.custom_interest?.trim()))
    .map((item) => ({ option_code: item.option_code, custom_interest: item.option_code === "others" ? item.custom_interest!.trim().replace(/\s+/g, " ") : null }));
  const unique = new Map<string, WorkInterestSelection>();
  for (const item of clean) {
    const key = item.option_code === "others" ? `others:${normalized(item.custom_interest ?? "")}` : item.option_code;
    unique.set(key, item);
  }
  const desired = [...unique.entries()];
  const requestedOptions = [...new Set(desired.map(([, item]) => item.option_code))];
  if (requestedOptions.length) {
    const { data: activeOptions, error: optionsError } = await supabase.from("work_interest_options").select("code").eq("is_active", true).in("code", requestedOptions);
    if (optionsError) throw optionsError;
    const activeCodes = new Set((activeOptions ?? []).map((option) => option.code));
    if (requestedOptions.some((code) => !activeCodes.has(code))) throw new Error("One or more selected work-interest options are inactive or unavailable.");
  }
  const { data: existing, error: readError } = await supabase.from("student_work_interests").select("id,option_code,custom_interest").eq("student_id", studentId);
  if (readError) throw readError;
  const remaining = [...(existing ?? [])];
  for (const [key, item] of desired) {
    const index = remaining.findIndex((row) => (row.option_code === "others"
      ? `others:${normalized(String(row.custom_interest ?? ""))}`
      : row.option_code) === key);
    if (index >= 0) remaining.splice(index, 1);
    else {
      const { error } = await supabase.from("student_work_interests").insert({ student_id: studentId, ...item });
      if (error) throw error;
    }
  }
  if (remaining.length) {
    const { error } = await supabase.from("student_work_interests").delete().eq("student_id", studentId).in("id", remaining.map((row) => row.id));
    if (error) throw error;
  }
}

export async function syncCustomSkills(studentId: string, skillNames: string[]) {
  const uniqueNames = new Map<string, string>();
  for (const rawName of skillNames) {
    const name = rawName.trim().replace(/\s+/g, " ");
    const key = normalized(name);
    if (key && !uniqueNames.has(key)) uniqueNames.set(key, name);
  }
  const desired = [...uniqueNames.values()];
  const { data: existing, error: readError } = await supabase.from("student_custom_skills").select("id,name").eq("student_id", studentId);
  if (readError) throw readError;
  const remaining = [...(existing ?? [])];
  for (const name of desired) {
    const index = remaining.findIndex((row) => normalized(String(row.name)) === normalized(name));
    if (index >= 0) remaining.splice(index, 1);
    else {
      const { error } = await supabase.from("student_custom_skills").insert({ student_id: studentId, name });
      if (error) throw error;
    }
  }
  if (remaining.length) {
    const { error } = await supabase.from("student_custom_skills").delete().eq("student_id", studentId).in("id", remaining.map((row) => row.id));
    if (error) throw error;
  }
}

export async function saveFurtherStudies(studentId: string, details: { institution_name: string; city: string; country: string }) {
  const institution_name = details.institution_name.trim();
  const city = details.city.trim();
  const country = details.country.trim();
  if (!institution_name || !city || !country) throw new Error("Complete the current school, city, and country fields.");
  const { error } = await supabase.from("student_further_studies").upsert({ student_id: studentId, institution_name, city, country, is_current: true, updated_at: new Date().toISOString() }, { onConflict: "student_id" });
  if (error) throw error;
}

export async function deactivateFurtherStudies(studentId: string) {
  const { error } = await supabase.from("student_further_studies").update({ is_current: false, updated_at: new Date().toISOString() }).eq("student_id", studentId).eq("is_current", true);
  if (error) throw error;
}
