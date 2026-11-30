-- Let owners assign work to every employee in their actual roster.
-- Index 0 remains the owner/CEO and is intentionally not assignable.
CREATE OR REPLACE FUNCTION public.office_assign_task(
  p_idx integer,
  p_title text,
  p_instr text DEFAULT ''::text,
  p_est integer DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  uid uuid := auth.uid();
  new_id uuid;
  nm text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING errcode = '28000';
  END IF;

  PERFORM office_ensure(uid);

  IF p_idx IS NULL OR p_idx < 1 OR NOT EXISTS (
    SELECT 1 FROM office_employees WHERE owner_id = uid AND idx = p_idx
  ) THEN
    RAISE EXCEPTION 'Karyawan tidak valid untuk pemilik ini';
  END IF;

  IF COALESCE(BTRIM(p_title), '') = '' THEN
    RAISE EXCEPTION 'Judul tugas wajib diisi';
  END IF;

  IF (
    SELECT count(*) FROM office_tasks
    WHERE owner_id = uid AND status IN ('queued', 'in_progress', 'revision')
  ) >= 30 THEN
    RAISE EXCEPTION 'Antrean penuh (maks 30 tugas aktif)';
  END IF;

  INSERT INTO office_tasks(owner_id, employee_idx, title, instructions, est_minutes)
  VALUES (
    uid, p_idx, LEFT(BTRIM(p_title), 200), LEFT(COALESCE(p_instr, ''), 4000),
    GREATEST(1, LEAST(COALESCE(p_est, 5), 1440))
  )
  RETURNING id INTO new_id;

  SELECT name INTO nm
  FROM office_employees
  WHERE owner_id = uid AND idx = p_idx;

  INSERT INTO office_activity(owner_id, employee_idx, task_id, kind, message)
  VALUES (
    uid, p_idx, new_id, 'assigned',
    'Pemilik memberi tugas "' || LEFT(BTRIM(p_title), 120) || '" kepada ' || COALESCE(nm, 'karyawan')
  );

  RETURN new_id;
END
$function$;
