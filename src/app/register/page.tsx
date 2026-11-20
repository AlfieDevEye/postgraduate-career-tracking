"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { InstitutionHeader } from "@/components/institution-header";
import { supabase } from "@/lib/supabase";
import { getStudentRegistration, registrationResumeStep } from "@/lib/student-registration";
import { RegistrationStepper } from "@/components/registration-stepper";
import { Toast } from "@/components/toast";
import { RegistrationSidebar } from "@/components/registration-sidebar";
import { employmentKind, facultyDisplayName, jobTitleChoice, jobTitleOptions } from "@/lib/career-fields";
import { deactivateFurtherStudies, saveEmploymentStatus, saveFurtherStudies, syncCustomSkills, syncWorkInterests } from "@/lib/student-features";
import { workInterestOptions as defaultWorkInterestOptions } from "@/lib/work-interests";

type Draft = {
  firstName: string; middleName: string; lastName: string; email: string; phone: string;
  country: string; state: string; city: string; programme: string; degreeType: string;
  admissionYear: string; programmeStartDate: string; academicStatus: string; graduationDate: string;
  skills: string[]; customSkills: string[]; newCustomSkill: string; noSideSkills: boolean; employmentStatus: string; currentEmployer: string; noPreviousExperience: boolean; jobTitle: string;
  workCountry: string; workState: string; workCity: string; yearsExperience: string; careerInterest: string;
  furtherInstitution: string; furtherCity: string; furtherCountry: string;
  workInterests: string[]; customWorkInterests: string[]; newCustomWorkInterest: string; othersSelected: boolean;
  previousEmployment: string[];
};
const DRAFT_KEY = "postgraduate-registration-draft";
const initial: Draft = {
  firstName: "", middleName: "", lastName: "", email: "", phone: "", country: "Nigeria", state: "", city: "",
  programme: "", degreeType: "", admissionYear: "", programmeStartDate: "", academicStatus: "In Progress", graduationDate: "",
  skills: [], customSkills: [], newCustomSkill: "", noSideSkills: false, employmentStatus: "", currentEmployer: "", noPreviousExperience: false, jobTitle: "Student", workCountry: "Nigeria", workState: "", workCity: "",
  yearsExperience: "", careerInterest: "", furtherInstitution: "", furtherCity: "", furtherCountry: "Nigeria",
  workInterests: [], customWorkInterests: [], newCustomWorkInterest: "", othersSelected: false, previousEmployment: [],
};
type Row = { id: string; name: string };
type Programme = { id: string; degree_type: string };
type Location = { id: string; name: string; state_id?: string };
type Skill = { id: string; name: string; category_id?: string | null; category?: string };
type InterestOption = { code: string; label: string; is_custom?: boolean };
const steps = ["Personal", "Academic", "Skills", "Career", "Review"];
const control = "w-full rounded-xl border border-slate-300 bg-card px-4 py-3 text-sm text-slate-800 outline-none transition focus-visible:border-[#1d56a0] focus-visible:ring-4 focus-visible:ring-teal-100 disabled:bg-slate-100 read-only:bg-slate-100";
const motion = "transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.02] hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-200";

export default function RegisterPage() {
  const router = useRouter();
  const [data, setData] = useState<Draft>(initial);
  const [step, setStep] = useState(1);
  const [faculties, setFaculties] = useState<Row[]>([]);
  const [departments, setDepartments] = useState<Row[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [statuses, setStatuses] = useState<Row[]>([]);
  const [states, setStates] = useState<Location[]>([]);
  const [cities, setCities] = useState<Location[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [interestOptions, setInterestOptions] = useState<InterestOption[]>(defaultWorkInterestOptions.map((option) => ({ ...option })));
  const [facultyId, setFacultyId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [skillQuery, setSkillQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [authed, setAuthed] = useState<boolean | null>(null);
  const wizardRef = useRef<HTMLElement>(null);
  const stepChangePendingFocus = useRef(false);
  const skillSearchRef = useRef<HTMLInputElement>(null);

  const setField = (name: keyof Draft, value: string) => setData((old) => ({ ...old, [name]: value }));
  const report = (label: string, cause: unknown) => {
    console.error(`${label}:`, cause);
    setError(`${label} could not be loaded. Please refresh and try again.`);
  };

  useEffect(() => {
    const restored = window.localStorage.getItem(DRAFT_KEY);
    if (restored) {
      try {
        const parsed = JSON.parse(restored) as Partial<Draft> & { data?: Partial<Draft>; step?: number };
        const savedData = parsed.data ?? parsed;
        const noSideSkills = Boolean(savedData.noSideSkills);
          const safeDraft = {
          ...initial, ...savedData,
          skills: noSideSkills ? [] : Array.isArray(savedData.skills) ? savedData.skills : [],
          customSkills: noSideSkills ? [] : Array.isArray(savedData.customSkills) ? savedData.customSkills : [],
          workInterests: Array.isArray(savedData.workInterests) ? savedData.workInterests : [],
          customWorkInterests: Array.isArray(savedData.customWorkInterests) ? savedData.customWorkInterests : [],
          othersSelected: Boolean(savedData.othersSelected) || (Array.isArray(savedData.customWorkInterests) && savedData.customWorkInterests.length > 0),
          previousEmployment: Array.isArray(savedData.previousEmployment) ? savedData.previousEmployment : [],
          noSideSkills,
        };
        setData(safeDraft);
        if (typeof parsed.step === "number" && parsed.step >= 1 && parsed.step <= 5) setStep(parsed.step);
      } catch (cause) { console.error("Could not restore registration draft:", cause); }
    }
    void (async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError && authError.name !== "AuthSessionMissingError") console.error("Could not check registration session:", authError);
      const confirmed = Boolean(authData.user?.email_confirmed_at);
      setAuthed(confirmed);
      const sessionEmail = authData.user?.email ?? "";
      if (confirmed && sessionEmail) setData((old) => ({ ...old, email: sessionEmail }));
      const params = new URLSearchParams(window.location.search);
      const resume = params.get("resume") === "1";
      if (resume && confirmed && authData.user) {
        try {
          const record = await getStudentRegistration(authData.user.id);
          const profile = record.profile ?? {};
          const academic = record.academic ?? {};
          const employment = record.employment ?? {};
          const selectedStatusName = record.employmentStatuses.find((status) => status.id === employment.employment_status_id)?.name ?? "";
          const selectedKind = employmentKind(selectedStatusName);
          const previousEmployment = record.employmentHistory
            .filter((row) => String(row.employer_name ?? "").trim())
            .filter((row) => {
              const kind = employmentKind(record.employmentStatuses.find((status) => status.id === row.employment_status_id)?.name ?? "");
              return kind !== "further_studies";
            })
            .map((row) => String(row.employer_name));
          const saved = {
            ...initial,
            firstName: String(profile.first_name ?? authData.user.user_metadata?.first_name ?? ""),
            middleName: String(profile.middle_name ?? authData.user.user_metadata?.middle_name ?? ""),
            lastName: String(profile.last_name ?? authData.user.user_metadata?.last_name ?? ""),
            email: String(profile.email ?? authData.user.email ?? ""), phone: String(profile.phone ?? ""), country: String(profile.country ?? "Nigeria"), state: String(profile.state ?? ""), city: String(profile.city ?? ""),
            programme: String(academic.programme_id ?? ""), degreeType: String(academic.degree_type ?? ""), admissionYear: academic.admission_year ? String(academic.admission_year) : "", programmeStartDate: String(academic.programme_start_date ?? ""), academicStatus: String(academic.academic_status ?? "In Progress"), graduationDate: String(academic.graduation_date ?? "").slice(0, 7),
            skills: record.skills.map((skill) => skill.skill_id), customSkills: record.customSkills.map((skill) => skill.name), noSideSkills: Boolean(record.preference?.no_side_skills),
            employmentStatus: String(employment.employment_status_id ?? ""), currentEmployer: selectedKind === "employed" || selectedKind === "other" ? String(employment.employer_name ?? "") : "", noPreviousExperience: previousEmployment.length === 0, previousEmployment, jobTitle: String(employment.job_title ?? "Student"), workCountry: "Nigeria", workState: "", workCity: "", yearsExperience: "", careerInterest: "",
            furtherInstitution: String(record.furtherStudies?.institution_name ?? ""), furtherCity: String(record.furtherStudies?.city ?? ""), furtherCountry: String(record.furtherStudies?.country ?? "Nigeria"),
            workInterests: record.workInterests.filter((item) => item.option_code !== "others").map((item) => item.option_code),
            customWorkInterests: record.workInterests.filter((item) => item.option_code === "others").map((item) => String(item.custom_interest ?? "")).filter(Boolean),
            othersSelected: record.workInterests.some((item) => item.option_code === "others"),
          };
          setData(saved);
          setStep(registrationResumeStep(record) || 5);
          if (record.academic?.programme_id) {
            const { data: programme } = await supabase.from("programmes").select("id,degree_type,department_id").eq("id", String(record.academic.programme_id)).maybeSingle();
            if (programme) {
              setField("degreeType", programme.degree_type);
              setDepartmentId(programme.department_id);
              const { data: department } = await supabase.from("departments").select("id,name,faculty_id").eq("id", programme.department_id).maybeSingle();
              if (department) { setFacultyId(department.faculty_id); }
            }
          }
          if (employment.state) {
            const { data: state } = await supabase.from("states").select("id,name").eq("name", String(employment.state)).maybeSingle();
            if (state) { setData((old) => ({ ...old, workState: state.id }));
              const { data: city } = await supabase.from("cities").select("id,name,state_id").eq("name", String(employment.city ?? "")).eq("state_id", state.id).maybeSingle();
              if (city) setData((old) => ({ ...old, workCity: city.id }));
            }
          }
          setNotice("Your saved registration details have been restored.");
        } catch (cause) { console.error("Could not load saved registration:", cause); setError("Your saved registration could not be loaded. Please retry or contact the College."); }
      } else if (params.get("continue") === "1" && confirmed) {
        setNotice("Email verified. Continue your registration.");
      } else if (params.get("continue") === "1") {
        setError("Verify your email before continuing.");
      }
      if (params.get("login") === "1") setNotice("Login successfully.");
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready || submitted) return;
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ data, step }));
  }, [data, ready, submitted, step]);

  useEffect(() => {
    if (!stepChangePendingFocus.current) return;
    stepChangePendingFocus.current = false;
    const wizard = wizardRef.current;
    if (!wizard) return;
    const target = wizard.querySelector<HTMLElement>("[data-autofocus]:not(:disabled)")
      ?? wizard.querySelector<HTMLElement>('input:not(:disabled):not([readonly]), select:not(:disabled):not([readonly]), textarea:not(:disabled):not([readonly])')
      ?? wizard.querySelector<HTMLElement>("#step-heading");
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [step]);

  useEffect(() => {
    if (!ready) return;
    void (async () => {
      const tasks = await Promise.all([
        supabase.from("faculties").select("id,name").order("name"),
        supabase.from("employment_statuses").select("id,name").order("name"),
        supabase.from("states").select("id,name").eq("country", "Nigeria").order("name"),
        supabase.from("skills").select("id,name,category_id,skill_categories(name)").order("name"),
        supabase.from("work_interest_options").select("code,label,is_custom").eq("is_active", true).order("label"),
      ]);
      const [facultyResult, statusResult, stateResult, skillResult, interestResult] = tasks;
      if (facultyResult.error) report("Faculties", facultyResult.error); else setFaculties(facultyResult.data ?? []);
      if (statusResult.error) report("Employment statuses", statusResult.error); else setStatuses(statusResult.data ?? []);
      if (stateResult.error) report("States", stateResult.error); else setStates(stateResult.data ?? []);
      if (skillResult.error) report("Skills", skillResult.error);
      else setSkills((skillResult.data ?? []).map((row) => {
        const rel = row.skill_categories as unknown as { name?: string } | { name?: string }[] | null;
        return { ...row, category: Array.isArray(rel) ? rel[0]?.name : rel?.name };
      }));
      if (interestResult.error) report("Work interests", interestResult.error);
      else setInterestOptions(interestResult.data?.length ? interestResult.data : defaultWorkInterestOptions.map((option) => ({ ...option })));
    })();
  }, [ready]);

  useEffect(() => {
    if (!facultyId) { setDepartments([]); return; }
    void (async () => {
      const { data: rows, error: cause } = await supabase.from("departments").select("id,name").eq("faculty_id", facultyId).order("name");
      if (cause) report("Departments", cause); else setDepartments(rows ?? []);
    })();
  }, [facultyId]);
  useEffect(() => {
    if (!departmentId) { setProgrammes([]); return; }
    void (async () => {
      const { data: rows, error: cause } = await supabase.from("programmes").select("id,degree_type").eq("department_id", departmentId).order("degree_type");
      if (cause) report("Programmes", cause); else setProgrammes(rows ?? []);
    })();
  }, [departmentId]);
  useEffect(() => {
    if (!data.workState) { setCities([]); return; }
    void (async () => {
      const { data: rows, error: cause } = await supabase.from("cities").select("id,name,state_id").eq("state_id", data.workState).order("name");
      if (cause) report("Cities", cause); else setCities(rows ?? []);
    })();
  }, [data.workState]);

  const selectedProgramme = programmes.find((item) => item.id === data.programme);
  const selectedStatus = statuses.find((item) => item.id === data.employmentStatus);
  const selectedEmploymentKind = employmentKind(selectedStatus?.name ?? "");
  const selectedJobTitle = jobTitleChoice(data.jobTitle);
  const selectedFaculty = faculties.find((item) => item.id === facultyId);
  const selectedDepartment = departments.find((item) => item.id === departmentId);
  const graduationRequired = data.academicStatus === "Completed" || data.academicStatus === "Graduated";
  const groupedSkills = useMemo(() => {
    const seen = new Set<string>();
    const matches = skills.filter((skill) => {
      const key = skill.name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return skill.name.toLowerCase().includes(skillQuery.toLowerCase());
    });
    const groupFor = (skill: Skill) => {
      const category = (skill.category ?? "").toLowerCase();
      if (category.includes("side")) return "Side Skills";
      if (category.includes("other")) return "Other Skills";
      return "Professional Skills";
    };
    return ["Professional Skills", "Side Skills", "Other Skills"].map((title) => ({ title, items: matches.filter((skill) => groupFor(skill) === title) }));
  }, [skills, skillQuery]);
  const academicReview: [string, string][] = [
    ["Faculty", selectedFaculty ? facultyDisplayName(selectedFaculty.name) : ""],
    ["Department", selectedDepartment?.name ?? ""],
    ["Programme / Degree", selectedProgramme?.degree_type ?? ""],
    ["Admission Year", data.admissionYear],
    ["Academic Status", data.academicStatus],
    ...(graduationRequired ? [["Graduation Date (Date of Senate Approval)", data.graduationDate ? new Date(`${data.graduationDate}-01T00:00:00`).toLocaleDateString("en", { month: "long", year: "numeric" }) : ""] as [string, string]] : []),
  ];

  async function createAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (pw.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (pw !== pw2) { setError("Passwords do not match."); return; }
    setLoading(true);
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ data, step: 1 }));
    const { error: cause } = await supabase.auth.signUp({ email: data.email.trim(), password: pw, options: { emailRedirectTo: `${window.location.origin}/register/verify` } });
    setLoading(false);
    if (cause) { console.error("Registration sign up failed:", cause); setError("We could not create your account. Check the email address or sign in if it is already registered."); return; }
    router.push(`/register/verify?email=${encodeURIComponent(data.email.trim())}`);
  }

  function go(next: number) {
    const bounded = Math.max(1, Math.min(5, next)); stepChangePendingFocus.current = true; setStep(bounded); setError("");
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ data, step: bounded }));
  }
  function updateFaculty(value: string) { setFacultyId(value); setDepartmentId(""); setProgrammes([]); setField("programme", ""); setField("degreeType", ""); }
  function updateDepartment(value: string) { setDepartmentId(value); setProgrammes([]); setField("programme", ""); setField("degreeType", ""); }

  async function submitRegistration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError("");
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const user = authData.user;
    if (authError || !user?.email_confirmed_at) { setLoading(false); setError("Verify your email before submitting registration."); setStep(2); return; }
    const uid = user.id;
    const { error: profileError } = await supabase.from("student_profiles").upsert({ student_id: uid, first_name: data.firstName, middle_name: data.middleName || null, last_name: data.lastName, email: data.email, phone: data.phone, country: data.country, state: data.state, city: data.city }, { onConflict: "student_id" });
    if (profileError) { console.error("Profile save failed:", profileError); setError("Your profile could not be saved. Please check required details and try again."); setLoading(false); return; }
    const academic = { student_id: uid, programme_id: data.programme, degree_type: selectedProgramme?.degree_type ?? data.degreeType, admission_year: Number(data.admissionYear), programme_start_date: data.programmeStartDate, academic_status: data.academicStatus, graduation_date: graduationRequired && data.graduationDate ? `${data.graduationDate}-01` : null };
    const { data: academicRecord, error: academicLookupError } = await supabase.from("student_academic_records").select("id").eq("student_id", uid).limit(1).maybeSingle();
    if (academicLookupError) { console.error("Academic record lookup failed:", academicLookupError); setError("Academic details could not be saved. Please try again later."); setLoading(false); return; }
    const academicWrite = academicRecord?.id
      ? await supabase.from("student_academic_records").update(academic).eq("id", academicRecord.id)
      : await supabase.from("student_academic_records").insert(academic);
    const academicError = academicWrite.error;
    if (academicError) { console.error("Academic record save failed:", academicError); setError("Academic details could not be saved. Please confirm your programme and dates."); setLoading(false); return; }
    const { error: preferenceError } = await supabase.from("student_skill_preferences").upsert({ student_id: uid, no_side_skills: data.noSideSkills }, { onConflict: "student_id" });
    if (preferenceError) { console.error("Student skill preference save failed:", preferenceError); setError("Your profile and academic details were saved, but the skills choice could not be saved. Please try again."); setLoading(false); return; }
    const { data: savedSkills, error: savedSkillsError } = await supabase.from("student_skills").select("skill_id").eq("student_id", uid);
    if (savedSkillsError) { console.error("Student skills lookup failed:", savedSkillsError); setError("Your skills could not be updated. Please try again."); setLoading(false); return; }
    const selectedSkills = data.noSideSkills ? [] : data.skills;
    const staleSkillIds = (savedSkills ?? []).map((row) => row.skill_id).filter((skillId) => !selectedSkills.includes(skillId));
    if (staleSkillIds.length) {
      const { error: deleteSkillsError } = await supabase.from("student_skills").delete().eq("student_id", uid).in("skill_id", staleSkillIds);
      if (deleteSkillsError) { console.error("Student skills clear failed:", deleteSkillsError); setError("Your skills could not be updated. Please try again."); setLoading(false); return; }
    }
    if (selectedSkills.length) {
      const { error: skillsError } = await supabase.from("student_skills").upsert(selectedSkills.map((skill_id) => ({ student_id: uid, skill_id, proficiency: "Beginner" })), { onConflict: "student_id,skill_id" });
      if (skillsError) { console.error("Student skills save failed:", skillsError); setError("Your profile and academic details were saved, but skills could not be saved. Please try again."); setLoading(false); return; }
    }
    try {
      if (selectedEmploymentKind === "further_studies") {
        await saveFurtherStudies(uid, { institution_name: data.furtherInstitution, city: data.furtherCity, country: data.furtherCountry });
      } else await deactivateFurtherStudies(uid);
      const jobStatus = selectedEmploymentKind === "employed" || selectedEmploymentKind === "other";
      await saveEmploymentStatus(uid, data.employmentStatus, selectedStatus?.name ?? "", {
        job_title: jobStatus ? data.jobTitle.trim() || "Student" : null,
        employer_name: jobStatus ? data.currentEmployer.trim() || null : null,
        country: jobStatus ? "Nigeria" : null,
        state: jobStatus ? states.find((item) => item.id === data.workState)?.name ?? null : null,
        city: jobStatus ? cities.find((item) => item.id === data.workCity)?.name ?? null : null,
      });
      await syncWorkInterests(uid, [
        ...data.workInterests.map((option_code) => ({ option_code, custom_interest: null })),
        ...data.customWorkInterests.map((custom_interest) => ({ option_code: "others", custom_interest })),
      ]);
      await syncCustomSkills(uid, data.customSkills);
    } catch (cause) {
      console.error("Student career details save failed:", cause);
      setError("Your employment, further-study, work-interest, or custom-skill details could not be saved. Please try again.");
      setLoading(false);
      return;
    }
    window.localStorage.removeItem(DRAFT_KEY); setSubmitted(true); window.location.assign("/dashboard?registered=1");
  }

  const input = (label: string, name: keyof Draft, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="block text-sm font-medium text-slate-700">{label}{props.required && <span className="ml-1 text-red-500">*</span>}<input {...props} name={name} value={String(data[name])} onChange={(e) => setField(name, e.target.value)} className={`${control} mt-2`} /></label>;
  const select = (label: string, name: keyof Draft, options: { value: string; label: string }[], props: React.SelectHTMLAttributes<HTMLSelectElement> = {}) => <label className="block text-sm font-medium text-slate-700">{label}{props.required && <span className="ml-1 text-red-500">*</span>}<select {...props} name={name} value={String(data[name])} onChange={(e) => { const value = e.target.value; setField(name, value); if (name === "academicStatus" && value === "In Progress") setField("graduationDate", ""); }} className={`${control} mt-2`}><option value="">Select...</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>;

  return <main id="main-content" className="registration-page flex min-h-dvh flex-col text-slate-900"><InstitutionHeader brandTitle="Postgraduate Career Tracking"><Link href="/login" className="button-secondary">Student Login</Link></InstitutionHeader>
    <div data-account={authed === false ? "true" : undefined} className={`registration-content mx-auto max-w-6xl flex-1 px-4 sm:px-6 ${authed === false ? "py-8 sm:py-10 md:py-4 lg:py-6" : "py-8 sm:py-10"}`}><h1 className="text-3xl font-bold tracking-tight text-[#16265c]">Postgraduate Career Registration</h1><p className="registration-subtitle mt-2 text-slate-600">Create your career profile and stay connected with postgraduate opportunities.</p>
      {authed && <p className="mt-5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-slate-700"><strong>Instruction:</strong> Fill in your details correctly and cross-check everything before you submit. Completing the form takes about 5 to 10 minutes.</p>}
      <p className="sr-only" aria-live="polite" aria-atomic="true">Step {step} of {steps.length}: {steps[step - 1]}</p>
      <Toast message={notice} onClose={() => setNotice("")} />
            {authed === null ? <p role="status" className="mt-8 text-sm text-slate-600">Loading...</p> : !authed ? (
        <section className="registration-auth-section mx-auto mt-5 max-w-xl rounded-3xl border border-slate-200 bg-card/95 p-5 shadow-xl shadow-slate-900/5 sm:p-8 lg:p-6">
          <form onSubmit={createAccount}>
            <Heading title="Create your account" description="Enter your email address and choose a password. We will send a verification link before you continue." />
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="lg:col-span-2">{input("Email Address", "email", { type: "email", required: true, autoComplete: "email" })}</div>
              <label className="block text-sm font-medium text-slate-700">Password<input name="password" type="password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} className={`${control} mt-2`} autoComplete="new-password"/></label>
              <label className="block text-sm font-medium text-slate-700">Confirm Password<input name="confirmPassword" type="password" minLength={6} required value={pw2} onChange={(e) => setPw2(e.target.value)} className={`${control} mt-2`} autoComplete="new-password"/></label>
            </div>
            <div className="mt-4 h-12 min-h-6 overflow-hidden text-sm leading-6" aria-live="polite">
              {error ? <p role="alert" className="text-red-700">{error}</p> : pw2 ? <p role="status" className={pw === pw2 ? "text-emerald-700" : "text-red-700"}>{pw === pw2 ? "\u2713 Passwords match" : "Passwords do not match yet"}</p> : null}
            </div>
            <div className="mt-3 flex justify-end"><button disabled={loading} className={`rounded-xl bg-[#16265c] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#101c48] disabled:opacity-60 ${motion}`}>{loading ? "Creating account..." : "Create Account & Verify Email"}</button></div>
            <p className="mt-5 text-sm text-slate-600">Already registered? <Link href="/login" className="font-semibold text-teal-800 underline">Sign in</Link>. Waiting for a verification email? <Link href="/register/verify" className="font-semibold text-teal-800 underline">Check your status</Link>.</p>
          </form>
        </section>
      ) : (
        <div className="mt-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <RegistrationSidebar steps={steps} current={submitted ? steps.length : step - 1} />
          <div className="min-w-0">
            <div className="lg:hidden"><RegistrationStepper steps={steps} current={submitted ? steps.length : step - 1} /></div>
            <section ref={wizardRef} className="registration-form-section rounded-3xl border border-slate-200 bg-card/95 p-5 shadow-xl shadow-slate-900/5 sm:p-8">
              {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {step === 1 && <form onSubmit={(event) => { event.preventDefault(); go(2); }}><Heading title="Personal Information" description="Tell us about yourself. Your verified email address is shown below."/><div className="grid gap-5 sm:grid-cols-2">{input("First Name", "firstName", { required: true })}{input("Middle Name", "middleName")}{input("Last Name", "lastName", { required: true })}{input("Email Address", "email", { type: "email", required: true, readOnly: true })}{input("Phone / WhatsApp Number", "phone", { required: true })}{select("Country", "country", [{ value: "Nigeria", label: "Nigeria" }], { required: true })}{input("State", "state", { required: true })}{input("City", "city", { required: true })}</div><ActionBar><span aria-hidden="true" /><button className={`rounded-xl bg-[#16265c] px-6 py-3 text-sm font-semibold text-white ${motion}`}>Continue</button></ActionBar></form>}
        {step === 2 && <><Heading title="Academic Information" description="Select your faculty, department, and programme in order."/><div className="grid gap-5 sm:grid-cols-2"><label className="text-sm font-medium text-slate-700">Faculty<select className={`${control} mt-2`} value={facultyId} required onChange={(e) => updateFaculty(e.target.value)}><option value="">Select faculty</option>{faculties.map((x) => <option key={x.id} value={x.id}>{facultyDisplayName(x.name)}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Department<select className={`${control} mt-2`} value={departmentId} required disabled={!facultyId} onChange={(e) => updateDepartment(e.target.value)}><option value="">{facultyId ? "Select department" : "Select faculty first"}</option>{departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Programme / Degree<select className={`${control} mt-2`} value={data.programme} required disabled={!departmentId} onChange={(e) => { const p = programmes.find((x) => x.id === e.target.value); setField("programme", e.target.value); setField("degreeType", p?.degree_type ?? ""); }}><option value="">{departmentId ? "Select programme" : "Select department first"}</option>{programmes.map((x) => <option key={x.id} value={x.id}>{x.degree_type}</option>)}</select></label>{input("Admission Year", "admissionYear", { type: "number", min: "1950", max: "2100", required: true })}{input("Programme Start Date", "programmeStartDate", { type: "date", required: true })}{select("Academic Status", "academicStatus", ["In Progress", "Completed", "Graduated"].map((x) => ({ value: x, label: x })), { required: true })}{graduationRequired && input("Graduation Date (Date of Senate Approval)", "graduationDate", { type: "month", required: true })}</div><Nav back={() => go(1)} next={() => { if (!selectedProgramme || !data.admissionYear || !data.programmeStartDate || !data.academicStatus || (graduationRequired && !data.graduationDate)) { setError("Complete the faculty, department, programme, admission year, start date, and applicable graduation date before continuing."); return; } go(3); }}/></>}
        {step === 3 && <>
          <Heading title="Skills" description="Select one or more standard skills or add your own." />
          <p className="mb-4 text-sm leading-6 text-slate-600">Skills you add can work in your favour when job opportunities and recommendations are considered. Certification in a skill is an added advantage.</p>
          <label className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-card px-4 py-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={data.noSideSkills} onChange={(event) => setData((old) => ({ ...old, noSideSkills: event.target.checked, skills: event.target.checked ? [] : old.skills }))} />I have no side skills to add</label>
          <input ref={skillSearchRef} data-autofocus disabled={data.noSideSkills} className={control} placeholder="Try: Communication, Teamwork, Research, Data analysis, Project management" aria-label="Search skills" value={skillQuery} onChange={(e) => setSkillQuery(e.target.value)} />
          {data.skills.length > 0 && !data.noSideSkills && <ul className="mt-4 flex flex-wrap gap-2" aria-label="Selected skills">{skills.filter((s) => data.skills.includes(s.id)).map((s) => <li key={s.id}><button type="button" onClick={() => setData((old) => ({ ...old, skills: old.skills.filter((id) => id !== s.id) }))} className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900">{s.name}<span aria-hidden="true">&times;</span><span className="sr-only"> remove</span></button></li>)}</ul>}
          <div className="mt-5 max-h-96 space-y-5 overflow-y-auto pr-1">{skillQuery.trim() ? groupedSkills.map((group) => <fieldset key={group.title} disabled={data.noSideSkills} className="rounded-2xl border border-slate-200 p-4 disabled:opacity-50"><legend className="px-2 font-semibold text-[#16265c]">{group.title}</legend><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{group.items.map((skill) => <label key={skill.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-blue-50"><input type="checkbox" checked={data.skills.includes(skill.id)} onChange={(e) => { const adding = e.target.checked; setData((old) => ({ ...old, noSideSkills: false, skills: adding ? [...old.skills, skill.id] : old.skills.filter((id) => id !== skill.id) })); if (adding) skillSearchRef.current?.focus(); }} />{skill.name}</label>)}</div>{!group.items.length && <p className="text-sm text-slate-500">No skills found in this group.</p>}</fieldset>) : <p className="mt-3 text-sm text-slate-500">Start typing to display available skills.</p>}</div>
          <fieldset disabled={data.noSideSkills} className="mt-6 rounded-2xl border border-slate-200 p-4 disabled:opacity-50"><legend className="px-2 font-semibold text-[#16265c]">Others</legend><p className="mb-3 text-sm text-slate-600">Add a skill that is not in the shared catalogue.</p><div className="flex flex-col gap-2 sm:flex-row"><input className={control} value={data.newCustomSkill} onChange={(event) => setField("newCustomSkill", event.target.value)} placeholder="Enter a skill" aria-label="Custom skill" /><button type="button" className="button-secondary" onClick={() => { const name = data.newCustomSkill.trim().replace(/\s+/g, " "); if (!name) return; if (data.customSkills.some((skill) => skill.trim().toLowerCase() === name.toLowerCase())) { setError("That custom skill is already selected."); return; } setData((old) => ({ ...old, noSideSkills: false, customSkills: [...old.customSkills, name], newCustomSkill: "" })); setError(""); }}>Add skill</button></div>{data.customSkills.length > 0 && <ul className="mt-4 flex flex-wrap gap-2" aria-label="Custom skills">{data.customSkills.map((skill) => <li key={skill} className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900">{skill}<button type="button" onClick={() => setData((old) => ({ ...old, customSkills: old.customSkills.filter((item) => item !== skill) }))} aria-label={`Remove ${skill}`}>&times;</button></li>)}</ul>}</fieldset>
          <Nav back={() => go(2)} next={() => go(4)} />
        </>}
        {step === 4 && <><Heading title="Career Information" description="Tell us about your employment status and career details."/><div className="grid gap-5 sm:grid-cols-2"><label className="text-sm font-medium text-slate-700">Employment Status<select className={`${control} mt-2`} required value={data.employmentStatus} onChange={(event) => { setField("employmentStatus", event.target.value); setField("workState", ""); setField("workCity", ""); }}><option value="">Select status</option>{statuses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          {selectedEmploymentKind === "employed" && <>
            <label className="text-sm font-medium text-slate-700">Current Employer<input className={`${control} mt-2`} required value={data.currentEmployer} onChange={(event) => setData((current) => ({ ...current, currentEmployer: event.target.value }))} /></label>
            <label className="text-sm font-medium text-slate-700">Current Job Title<select className={`${control} mt-2`} value={selectedJobTitle.choice} onChange={(event) => setField("jobTitle", event.target.value === "Other" ? "" : event.target.value)}><option value="Other">Other</option>{jobTitleOptions.map((title) => <option key={title} value={title}>{title}</option>)}</select></label>
            {selectedJobTitle.choice === "Other" && <label className="text-sm font-medium text-slate-700">Enter job title<input className={`${control} mt-2`} required value={selectedJobTitle.custom} onChange={(event) => setField("jobTitle", event.target.value)} /></label>}
            {select("Years of Work Experience", "yearsExperience", ["No experience", "Less than 1 year", "1–3 years", "4–6 years", "7–10 years", "More than 10 years"].map((item) => ({ value: item, label: item })))}
            <label className="text-sm font-medium text-slate-700">Work State<select className={`${control} mt-2`} required value={data.workState} onChange={(event) => { setField("workState", event.target.value); setField("workCity", ""); }}><option value="">Select state</option>{states.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-sm font-medium text-slate-700">Work City<select className={`${control} mt-2`} required disabled={!data.workState} value={data.workCity} onChange={(event) => setField("workCity", event.target.value)}><option value="">{data.workState ? "Select city" : "Select state first"}</option>{cities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          </>}
          {selectedEmploymentKind === "unemployed" && <>
            <div className="sm:col-span-2"><p className="text-sm font-medium text-slate-700">Previous work experience</p><p className="mt-2 text-sm text-slate-600">{data.previousEmployment.length ? data.previousEmployment.join(", ") : "None"}</p></div>
          </>}
          {selectedEmploymentKind === "further_studies" && <>
            <label className="text-sm font-medium text-slate-700">Current School<input className={`${control} mt-2`} required value={data.furtherInstitution} onChange={(event) => setField("furtherInstitution", event.target.value)} /></label>
            <label className="text-sm font-medium text-slate-700">City<input className={`${control} mt-2`} required value={data.furtherCity} onChange={(event) => setField("furtherCity", event.target.value)} /></label>
            <label className="text-sm font-medium text-slate-700">Country<input className={`${control} mt-2`} required value={data.furtherCountry} onChange={(event) => setField("furtherCountry", event.target.value)} /></label>
          </>}
          {selectedEmploymentKind === "other" && <>{input("Current Employer / Organization", "currentEmployer", { placeholder: "Leave blank if not applicable" })}{input("Current Job Title", "jobTitle", { placeholder: "Student" })}<label className="text-sm font-medium text-slate-700">Work State<select className={`${control} mt-2`} value={data.workState} onChange={(event) => { setField("workState", event.target.value); setField("workCity", ""); }}><option value="">Select state</option>{states.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-medium text-slate-700">Work City<select className={`${control} mt-2`} disabled={!data.workState} value={data.workCity} onChange={(event) => setField("workCity", event.target.value)}><option value="">Select city</option>{cities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></>}
          <fieldset className="sm:col-span-2 rounded-2xl border border-slate-200 p-4"><legend className="px-2 font-semibold text-[#16265c]">Work interests</legend><p className="mb-3 text-sm text-slate-600">Select all the areas that interest you.</p><div className="grid gap-2 sm:grid-cols-2">{interestOptions.filter((option) => option.code !== "others").map((option) => <label key={option.code} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={data.workInterests.includes(option.code)} onChange={(event) => setData((old) => ({ ...old, workInterests: event.target.checked ? [...old.workInterests, option.code] : old.workInterests.filter((code) => code !== option.code) }))} />{option.label}</label>)}</div><label className="mt-4 flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={data.othersSelected} onChange={(event) => setData((old) => ({ ...old, othersSelected: event.target.checked, customWorkInterests: event.target.checked ? old.customWorkInterests : [], newCustomWorkInterest: "" }))} />Others</label>{data.othersSelected && <div className="mt-3"><div className="flex flex-col gap-2 sm:flex-row"><input className={control} value={data.newCustomWorkInterest} onChange={(event) => setField("newCustomWorkInterest", event.target.value)} placeholder="Enter another work interest" aria-label="Custom work interest" /><button type="button" className="button-secondary" onClick={() => { const interest = data.newCustomWorkInterest.trim().replace(/\s+/g, " "); if (!interest) return; if (data.customWorkInterests.some((item) => item.trim().toLowerCase() === interest.toLowerCase())) { setError("That work interest is already selected."); return; } setData((old) => ({ ...old, customWorkInterests: [...old.customWorkInterests, interest], newCustomWorkInterest: "" })); setError(""); }}>Add interest</button></div>{data.customWorkInterests.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{data.customWorkInterests.map((interest) => <li key={interest} className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-900">{interest}<button type="button" onClick={() => setData((old) => ({ ...old, customWorkInterests: old.customWorkInterests.filter((item) => item !== interest) }))} aria-label={`Remove ${interest}`}>&times;</button></li>)}</ul>}</div>}</fieldset>
        </div><Nav back={() => go(3)} next={() => { const locationMissing = selectedEmploymentKind === "employed" ? !data.workState || !data.workCity : selectedEmploymentKind === "further_studies" ? !data.furtherCountry.trim() || !data.furtherCity.trim() || !data.furtherInstitution.trim() : selectedEmploymentKind === "other" && (!data.workState || !data.workCity); if (!data.employmentStatus || locationMissing) { setError("Complete the fields required for the selected employment status."); return; } go(5); }}/></>}
        {step === 5 && <form onSubmit={submitRegistration}><Heading title="Review Your Information" description="Confirm the details below before saving your registration."/><Review title="Personal Information" items={[["Name", `${data.firstName} ${data.middleName} ${data.lastName}`], ["Email", data.email], ["Phone", data.phone], ["Location", `${data.city}, ${data.state}, ${data.country}`]]}/><Review title="Academic Information" items={academicReview}/><Review title="Skills" items={[["Selected skills", data.noSideSkills ? "No side skills" : [...skills.filter((s) => data.skills.includes(s.id)).map((s) => s.name), ...data.customSkills].join(", ") || "Not provided"]]}/><Review title="Career Information" items={[["Employment Status", selectedStatus?.name ?? ""], [selectedEmploymentKind === "further_studies" ? "Current School" : selectedEmploymentKind === "unemployed" ? "Previous Work Experience" : "Employer", selectedEmploymentKind === "further_studies" ? data.furtherInstitution : selectedEmploymentKind === "unemployed" ? data.previousEmployment.join(", ") || "None" : data.currentEmployer || "Not provided"], ["Location", selectedEmploymentKind === "further_studies" ? `${data.furtherCity}, ${data.furtherCountry}` : `${cities.find((x) => x.id === data.workCity)?.name ?? ""}, ${states.find((x) => x.id === data.workState)?.name ?? ""}, Nigeria`], ["Work interests", [...interestOptions.filter((option) => data.workInterests.includes(option.code)).map((option) => option.label), ...data.customWorkInterests].join(", ") || "Not provided"]]}/>{!submitted && <Nav back={() => go(4)} submit busy={loading}/>}</form>}
            </section>
          </div>
        </div>
      )}
    </div></main>;
}

function Heading({ title, description }: { title: string; description: string }) { return <div className="mb-7"><h2 id="step-heading" tabIndex={-1} className="text-xl font-bold text-[#16265c] outline-none">{title}</h2><p className="mt-1 text-sm text-slate-500">{description}</p></div>; }
function ActionBar({ children }: { children: React.ReactNode }) { return <div className="mt-8 flex items-center justify-between gap-4 lg:sticky lg:bottom-0 lg:z-10 lg:-mx-8 lg:-mb-8 lg:rounded-b-3xl lg:border-t lg:border-slate-200 lg:bg-card/95 lg:px-8 lg:py-4 lg:backdrop-blur">{children}</div>; }
function Nav({ back, next, submit = false, busy = false }: { back: () => void; next?: () => void; submit?: boolean; busy?: boolean }) { return <ActionBar><button type="button" onClick={back} className={`rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 ${motion}`}>Back</button>{submit ? <button disabled={busy} className={`rounded-xl bg-[#16265c] px-6 py-3 text-sm font-semibold text-white ${motion}`}>{busy ? "Saving…" : "Submit Registration"}</button> : <button type="button" onClick={next} className={`rounded-xl bg-[#16265c] px-6 py-3 text-sm font-semibold text-white ${motion}`}>Continue</button>}</ActionBar>; }
function Review({ title, items }: { title: string; items: [string, string][] }) { return <section className="mb-5 rounded-2xl border border-slate-200 bg-slate-50/80 p-5"><h3 className="mb-3 font-semibold text-[#16265c]">{title}</h3><dl className="space-y-2">{items.map(([key, value]) => <div key={key} className="grid gap-1 border-b border-slate-200 pb-2 last:border-0 sm:grid-cols-3"><dt className="text-sm font-medium text-slate-500">{key}</dt><dd className="text-sm text-slate-800 sm:col-span-2">{value || "Not provided"}</dd></div>)}</dl></section>; }
