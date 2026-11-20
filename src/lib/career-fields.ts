export const jobTitleOptions = [
  "Manager",
  "Lecturer",
  "Professor",
  "Accountant",
  "Engineer",
  "Software Developer",
  "Consultant",
  "Researcher",
  "Administrator",
  "Director",
  "Teacher",
] as const;

export function jobTitleChoice(value: string) {
  return jobTitleOptions.some((title) => title.toLowerCase() === value.trim().toLowerCase())
    ? { choice: jobTitleOptions.find((title) => title.toLowerCase() === value.trim().toLowerCase()) ?? "Other", custom: "" }
    : { choice: "Other", custom: value };
}

export type EmploymentKind = "employed" | "unemployed" | "further_studies" | "other";

export function employmentKind(statusName: string): EmploymentKind {
  const normalized = statusName.trim().toLowerCase().replace(/\s+/g, " ");
  if (["employed", "self-employed", "freelancer", "internship / temporary work"].includes(normalized)) return "employed";
  if (normalized === "unemployed") return "unemployed";
  if (normalized === "further studies") return "further_studies";
  return "other";
}

const facultyNames: Record<string, string> = {
  "basic medical sciences": "Faculty of Basic Medical Sciences",
  "built environment studies": "Faculty of Built Environment Studies",
  "computer and digital technologies": "Faculty of Computer and Digital Technologies",
  humanities: "Faculty of Humanities",
  law: "Faculty of Law",
  "management science": "Faculty of Management Sciences",
  "management sciences": "Faculty of Management Sciences",
  "natural science": "Faculty of Natural Sciences",
  "natural sciences": "Faculty of Natural Sciences",
  "social sciences": "Faculty of Social Sciences",
};

export function facultyDisplayName(name: string) {
  const normalized = name.trim().toLowerCase().replace(/^faculty of\s+/, "");
  return facultyNames[normalized] ?? name;
}
