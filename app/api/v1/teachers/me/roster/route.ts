import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { sessionSupabase } from '../../../../../lib/supabase-session';

/**
 * GET /api/v1/teachers/me/roster - the students the signed-in teacher taught.
 *
 * =========================== NO ID, FOR THE SAME REASON ===========================
 * There is no teacher id in this path and nothing to pass. The client below
 * carries the VIEWER'S OWN JWT, so migration 0055's policies decide every query
 * here: `teacher` returns their own row and `student` the humans who turned up to
 * their sessions. A handler that forgot to filter would still return nothing it
 * should not.
 *
 * This route therefore contains NO authorisation logic at all, and that absence
 * is the design. The dashboard route beside it says the same thing at length.
 * ==================================================================================
 *
 * WHAT A ROSTER IS HERE: reachability through ATTENDANCE, not enrolment. A
 * student who enrolled and never came is on nobody's roster, because
 * `attendance_record` is what this database can actually prove. That rule lives
 * in `app.teaches_student()` (migration 0055), not in this file - two statements
 * of it would drift, and the drift would show a teacher a student the database
 * then refuses to return.
 *
 * STUDENTS ONLY, SINCE 30 DEC 2026. It also returned every session, its attendance
 * and the cohorts, for a roster screen no page opens. 0055's policies call a
 * function per row, and with some 50,000 sessions and 50,000 attendance rows the
 * request answered 500 after nine or ten seconds - so the one thing the page does
 * use, the note picker's students, never arrived. Do not add either table back
 * here while those policies are per-row.
 *
 * READ-ONLY. There is no POST here and there is no write policy behind it: a
 * teacher cannot mark attendance, and task 032 scoped that out deliberately.
 */
export const dynamic = 'force-dynamic';

interface StudentRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}

function fullName(first: string | null, last: string | null): string | null {
  const name = [first, last].filter((p) => p !== null && p !== '').join(' ').trim();
  return name === '' ? null : name;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  let session: ReturnType<typeof sessionSupabase>;

  try {
    session = sessionSupabase(request);
  } catch (error) {
    return NextResponse.json(
      { error: { code: 'not_configured', message: (error as Error).message } },
      { status: 500 },
    );
  }

  const { supabase: db, commit } = session;

  const { data: auth, error: authError } = await db.auth.getUser();

  if (authError || auth?.user == null) {
    return commit(
      NextResponse.json(
        { error: { code: 'not_signed_in', message: 'Sign in to read this.' } },
        { status: 401 },
      ),
    );
  }

  // No filter: `teacher_self_select` resolves the row from the JWT.
  const { data: teachers, error: teacherError } = await db
    .from('teacher')
    .select('id, first_name, last_name')
    .limit(1);

  if (teacherError) {
    return commit(
      NextResponse.json(
        { error: { code: 'query_failed', message: teacherError.message } },
        { status: 500 },
      ),
    );
  }

  const teacher = (teachers as (StudentRow & { id: string })[] | null)?.[0];

  if (teacher === undefined) {
    // Signed in, and row security returns no teacher row. Either this identity
    // is a student's, or it carries no role at all. Not a bad request, and
    // worth its own code so RUNBOOK §10a can be reached for rather than this
    // being read as "a teacher with no classes".
    return commit(
      NextResponse.json(
        {
          error: {
            code: 'no_teacher_for_session',
            message: 'This account is not linked to a teacher record.',
          },
        },
        { status: 404 },
      ),
    );
  }

  const { data: studentRows, error: studentError } = await db
    .from('student')
    .select('id, first_name, last_name, email')
    .order('last_name', { ascending: true });

  if (studentError) {
    return commit(
      NextResponse.json(
        { error: { code: 'query_failed', message: studentError.message } },
        { status: 500 },
      ),
    );
  }

  const students = (studentRows ?? []) as StudentRow[];

  return commit(
    NextResponse.json({
      teacher: {
        name: fullName(teacher.first_name, teacher.last_name),
      },
      /**
       * `email` IS included, and that is a decision rather than an oversight. A
       * teacher who takes a register needs to tell two students with the same
       * first name apart, and the address is how the studio already does it.
       * It is the viewer's own roster and nobody else's.
       */
      students: students.map((s) => ({
        id: s.id,
        name: fullName(s.first_name, s.last_name),
        email: s.email,
      })),
    }),
  );
}
