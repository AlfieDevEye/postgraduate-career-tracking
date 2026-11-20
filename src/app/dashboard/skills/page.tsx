"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Skeleton } from "@/components/dashboard-ui";
import { Toast } from "@/components/toast";

type Skill = { id: string; name: string };
type CustomSkill = { id: string; name: string };

export default function StudentSkillsPage() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customSkills, setCustomSkills] = useState<CustomSkill[]>([]);
  const [customSkillName, setCustomSkillName] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        setError("Your session could not be verified. Please sign in again.");
        setBusy(false);
        return;
      }
      const [skillsResult, selectedResult, customResult] = await Promise.all([
        supabase.from("skills").select("id,name").order("name"),
        supabase.from("student_skills").select("skill_id").eq("student_id", auth.user.id),
        supabase.from("student_custom_skills").select("id,name").eq("student_id", auth.user.id).order("name"),
      ]);
      if (!active) return;
      if (skillsResult.error || selectedResult.error || customResult.error) {
        const cause = skillsResult.error ?? selectedResult.error ?? customResult.error;
        console.error("Student skills load failed:", cause);
        setError("Your skills could not be loaded. Please try again later.");
      } else {
        setSkills(skillsResult.data ?? []);
        setSelectedIds((selectedResult.data ?? []).map((row) => row.skill_id));
        setCustomSkills(customResult.data ?? []);
      }
      setBusy(false);
    })();
    return () => { active = false; };
  }, []);

  const selectedSkills = useMemo(() => skills.filter((skill) => selectedIds.includes(skill.id)), [skills, selectedIds]);
  const availableSkills = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return skills.filter((skill) => !selectedIds.includes(skill.id) && skill.name.toLowerCase().includes(normalized));
  }, [query, selectedIds, skills]);

  async function updateSkill(skill: Skill, add: boolean) {
    setSavingId(skill.id);
    setError("");
    setNotice("");
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setError("Your session could not be verified. Please sign in again.");
      setSavingId("");
      return;
    }

    const result = add
      ? await supabase.from("student_skills").upsert({ student_id: auth.user.id, skill_id: skill.id, proficiency: "Beginner" }, { onConflict: "student_id,skill_id" })
      : await supabase.from("student_skills").delete().eq("student_id", auth.user.id).eq("skill_id", skill.id);
    if (result.error) {
      console.error(`Student skill ${add ? "add" : "delete"} failed:`, result.error);
      setError(`The skill could not be ${add ? "added" : "removed"}. Please try again.`);
      setSavingId("");
      return;
    }

    setSelectedIds((current) => add ? [...current, skill.id] : current.filter((id) => id !== skill.id));
    setNotice(add ? `${skill.name} added to your skills.` : `${skill.name} removed from your skills.`);
    setSavingId("");
  }

  async function addCustomSkill(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = customSkillName.trim().replace(/\s+/g, " ");
    if (!name) return;
    if (customSkills.some((skill) => skill.name.trim().toLowerCase() === name.toLowerCase())) {
      setError("That custom skill is already on your profile.");
      return;
    }
    setError("");
    setNotice("");
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) { setError("Your session could not be verified. Please sign in again."); return; }
    setSavingId("custom");
    const { data, error: cause } = await supabase.from("student_custom_skills").insert({ student_id: auth.user.id, name }).select("id,name").single();
    if (cause) {
      console.error("Custom skill add failed:", cause);
      setError(cause.code === "23505" ? "That custom skill is already on your profile." : "The custom skill could not be added. Please try again.");
    } else {
      setCustomSkills((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
      setCustomSkillName("");
      setNotice(`${name} added to your skills.`);
    }
    setSavingId("");
  }

  async function removeCustomSkill(skill: CustomSkill) {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) { setError("Your session could not be verified. Please sign in again."); return; }
    setSavingId(skill.id);
    setError("");
    const { error: cause } = await supabase.from("student_custom_skills").delete().eq("student_id", auth.user.id).eq("id", skill.id);
    if (cause) {
      console.error("Custom skill delete failed:", cause);
      setError("The custom skill could not be removed. Please try again.");
    } else {
      setCustomSkills((current) => current.filter((item) => item.id !== skill.id));
      setNotice(`${skill.name} removed from your skills.`);
    }
    setSavingId("");
  }

  return <div className="page-wrap-narrow space-y-6 py-8">
    <header>
      <p className="section-kicker">Student portal</p>
      <h1 className="mt-2 text-3xl font-semibold text-[#122b55]">Your skills</h1>
      <p className="mt-2 text-sm text-slate-600">View and manage the skills on your postgraduate profile.</p>
    </header>
    <Toast message={notice} onClose={() => setNotice("")} />
    {error && <p role="alert" className="status-panel" data-tone="error">{error}</p>}
    <section className="surface-card rounded-2xl p-5 sm:p-7" aria-labelledby="submitted-skills-heading">
      <h2 id="submitted-skills-heading" className="text-lg font-semibold text-[#122b55]">Submitted skills</h2>
      {busy ? <div role="status" aria-label="Loading submitted skills" className="mt-4 flex flex-wrap gap-2">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-8 w-24 rounded-full" />)}</div> : selectedSkills.length || customSkills.length ? <ul className="mt-4 flex flex-wrap gap-2">{selectedSkills.map((skill) => <li key={skill.id} className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-900">{skill.name}<button type="button" disabled={savingId === skill.id} onClick={() => void updateSkill(skill, false)} className="rounded-full px-1 text-blue-800 hover:bg-blue-100 disabled:opacity-50" aria-label={`Remove ${skill.name}`}>&times;</button></li>)}{customSkills.map((skill) => <li key={skill.id} className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-sm font-medium text-teal-900">{skill.name}<button type="button" disabled={savingId === skill.id} onClick={() => void removeCustomSkill(skill)} className="rounded-full px-1 text-teal-800 hover:bg-teal-100 disabled:opacity-50" aria-label={`Remove ${skill.name}`}>&times;</button></li>)}</ul> : <p className="mt-4 text-sm text-slate-600">No skills have been added to your profile yet.</p>}
    </section>
    <section className="surface-card rounded-2xl p-5 sm:p-7" aria-labelledby="add-skills-heading">
      <h2 id="add-skills-heading" className="text-lg font-semibold text-[#122b55]">Add a skill</h2>
      <label className="mt-4 block text-sm font-medium text-slate-700">Search available skills<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className="mt-2 w-full" placeholder="Search skills" /></label>
      {busy ? <div role="status" aria-label="Loading available skills" className="mt-4 space-y-3">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-10 w-full rounded-lg" />)}</div> : <ul className="mt-4 max-h-80 divide-y divide-slate-100 overflow-y-auto">{availableSkills.slice(0, 100).map((skill) => <li key={skill.id} className="flex items-center justify-between gap-4 py-2"><span className="text-sm text-slate-700">{skill.name}</span><button type="button" disabled={savingId === skill.id} onClick={() => void updateSkill(skill, true)} className="button-secondary !min-h-9 !px-3 !py-1 text-xs disabled:opacity-50">{savingId === skill.id ? "Saving..." : "Add"}</button></li>)}</ul>}
      {!busy && !availableSkills.length && <p className="mt-4 text-sm text-slate-500">No more matching skills are available.</p>}
    </section>
    <section className="surface-card rounded-2xl p-5 sm:p-7" aria-labelledby="custom-skills-heading">
      <h2 id="custom-skills-heading" className="text-lg font-semibold text-[#122b55]">Others</h2>
      <p className="mt-2 text-sm text-slate-600">Add a skill that is not in the shared catalogue. It will only appear on your profile.</p>
      <form onSubmit={(event) => void addCustomSkill(event)} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="custom-skill-name">Custom skill name</label>
        <input id="custom-skill-name" required maxLength={120} value={customSkillName} onChange={(event) => setCustomSkillName(event.target.value)} className="w-full" placeholder="Enter a skill" />
        <button type="submit" disabled={savingId === "custom"} className="button-secondary disabled:opacity-50">{savingId === "custom" ? "Saving..." : "Add skill"}</button>
      </form>
    </section>
  </div>;
}
