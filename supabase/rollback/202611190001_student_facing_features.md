# Rollback: student-facing feature tables

This migration has not been applied to a live database as part of the code change.
If it is applied later and must be rolled back, first export and review all rows
from `student_further_studies`, `student_work_interests`, and
`student_custom_skills`. Dropping these tables permanently deletes student-entered
data. Retain the exported data or obtain explicit approval before doing so.

After backing up the new-table data, the database operator may drop only these
objects, in dependency order:

1. Drop `public.save_student_employment_status(uuid,text,text,text,text,text)`.
   Dropping the function also removes its execute grant.
2. Drop all seven policies created by the migration from their corresponding new
   tables.
3. Drop `student_work_interests`, then `work_interest_options`.
4. Drop `student_custom_skills` and `student_further_studies`.
5. Drop the indexes created for student work interests and custom skills.
6. Drop `employment_history_one_current_per_student` only if it was absent before
   this migration and this migration created it. The index was already present in
   the checked-in `202610250002_student_dashboard_and_deduplication.sql` history,
   so preserve it when its prior existence cannot be ruled out.

Do not roll back any pre-existing table, policy, grant, tracking object, or job
opportunity object as part of this procedure.
