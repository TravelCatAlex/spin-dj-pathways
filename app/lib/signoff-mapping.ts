/**
 * The decisions the parent-mapping page makes, with no React and no database
 * around them — so they can be tested, and so the page cannot quietly disagree
 * with the database about who may sign.
 *
 * WHAT IS DELIBERATELY NOT HERE: the list of relationship types, and which of
 * them may sign. Both come from the database (`signoff_relationship_types()`,
 * migration 0076) because `app.student_parent`'s check constraint and
 * `app.signoff_can_sign()` are the real definitions. A copy here would be a
 * fourth statement of the same rule across two repositories, and the first time
 * one changed the page would either offer an option that fails on save or stop
 * offering one that is still valid.
 *
 * What IS here is how to SAY it to a human, which is this repository's job.
 */

/** One of WellnessLiving's ten, as the database stores it. */
export type RelationshipType = string;

export interface RelationshipOption {
  readonly value: RelationshipType;
  readonly can_sign: boolean;
}

export interface RosterRow {
  readonly uid: string;
  readonly student_name: string;
  readonly fi_titles: readonly string[];
  readonly parent_uid: string | null;
  readonly parent_name: string | null;
  readonly parent_email: string | null;
  readonly relationship_type: RelationshipType | null;
  readonly can_sign: boolean | null;
  readonly mapped_at: string | null;
}

/**
 * WellnessLiving writes "Care receiver"; the database stores `care_receiver`.
 *
 * Spelled out rather than title-cased from the stored value, because
 * `care_receiver` would become "Care Receiver" and WL's own screen - the one the
 * admin is reading in the next tab - says "Care receiver". An admin comparing
 * two screens should not have to wonder whether they are the same word.
 */
const LABELS: Readonly<Record<string, string>> = {
  parent: 'Parent',
  guardian: 'Guardian',
  spouse: 'Spouse',
  sibling: 'Sibling',
  child: 'Child',
  dependent: 'Dependent',
  friend: 'Friend',
  caregiver: 'Caregiver',
  care_receiver: 'Care receiver',
  other: 'Other',
};

export function relationshipLabel(value: RelationshipType): string {
  return LABELS[value] ?? value;
}

/**
 * The three types that describe someone who depends on the STUDENT.
 *
 * WellnessLiving names the same relationship from both ends - the student's
 * profile says "Parent(s) of Ryan", the parent's says "Children of Tara" - so a
 * type only means something once you say which side it is read from. These are
 * read from the student's side.
 *
 * This list exists in three places on purpose: here, in the sync's
 * `chooseRecipient`, and in migration 0075's trailing check. Duplication is
 * normally a defect; for the one rule whose failure emails a child's lesson
 * details to their own dependant, it is the design. Here it buys the page the
 * ability to warn in stronger words than "this will not send".
 */
const DEPENDS_ON_STUDENT: ReadonlyArray<RelationshipType> = ['child', 'dependent', 'care_receiver'];

export function dependsOnStudent(value: RelationshipType): boolean {
  return DEPENDS_ON_STUDENT.includes(value);
}

export type WarningLevel = 'none' | 'held' | 'wrong-direction';

export interface SaveWarning {
  readonly level: WarningLevel;
  readonly text: string;
}

/**
 * What to tell the admin at the moment they save.
 *
 * THREE OUTCOMES, NOT TWO. "Will send" and "will not send" misses the case that
 * matters: a type that points the wrong way is not merely ineligible, it is
 * almost certainly a mistake, and saying so in the same grey tone as "Spouse
 * cannot sign" invites the admin to click past it.
 *
 * None of these refuses the save. The studio may genuinely want a sibling on
 * file. What is not allowed is saving one SILENTLY, because a mapping that will
 * never send looks exactly like a mapping that works until the month-end report
 * arrives.
 */
export function saveWarning(
  value: RelationshipType,
  options: readonly RelationshipOption[],
): SaveWarning {
  if (dependsOnStudent(value)) {
    return {
      level: 'wrong-direction',
      text:
        `"${relationshipLabel(value)}" describes someone who depends on this student, ` +
        'not someone responsible for them. No sign-off form will ever be sent to them. ' +
        'If you meant the person who looks after the student, choose Parent or Guardian.',
    };
  }

  const option = options.find((o) => o.value === value);

  // An unknown type. The database would refuse it on save, so saying so now is
  // the difference between a sentence and a stack trace.
  if (option === undefined) {
    return {
      level: 'held',
      text: `"${value}" is not a relationship type WellnessLiving records. Choose one from the list.`,
    };
  }

  if (!option.can_sign) {
    return {
      level: 'held',
      text:
        `A ${relationshipLabel(value).toLowerCase()} cannot sign a lesson sign-off. ` +
        'The mapping will be saved, but this student’s lessons will be held and no ' +
        'form will go out until a parent or guardian is recorded.',
    };
  }

  return { level: 'none', text: '' };
}

/**
 * The one-line state of a row, for the list.
 *
 * `held` covers both "nobody is mapped" and "mapped to someone who cannot sign",
 * because the sync treats them identically - one skip reason, `no-parent` - and
 * what the admin does next is the same either way: open the mapping. The
 * *reason* column is what tells them which.
 */
export type RowState = 'unmapped' | 'held' | 'unreachable' | 'ready';

export function rowState(row: RosterRow): RowState {
  if (row.relationship_type === null) return 'unmapped';
  if (row.can_sign !== true) return 'held';

  // Mapped, eligible, and no address: the mapping looks finished on this screen
  // and sends nothing. Giving it its own state is the only way the admin finds
  // out here rather than from a month-end report.
  if ((row.parent_email ?? '').trim() === '') return 'unreachable';

  return 'ready';
}

/** Students who still need an admin's attention, which is what the page is for. */
export function needsAttention(rows: readonly RosterRow[]): RosterRow[] {
  return rows.filter((r) => rowState(r) !== 'ready');
}

/**
 * The student's FI, in the words the report uses.
 *
 * Two FI groups is a real state the royalty service refuses to guess at - it
 * holds the lesson as `multiple-fi` - so the page says so rather than showing
 * the first one and looking fine.
 */
export function fiSummary(fiTitles: readonly string[]): string {
  if (fiTitles.length === 0) return 'No FI group';
  if (fiTitles.length === 1) return fiTitles[0] as string;
  return `${fiTitles.join(', ')} (two FI groups — lessons are held)`;
}

/**
 * The student's WellnessLiving profile.
 *
 * The host is a constant here and nowhere else: this is the one place the portal
 * deliberately points at WellnessLiving, because the whole workflow is "read the
 * Relationships section, then come back". It is a link for a human to click, not
 * a call, and nothing is sent to it.
 */
export function wlProfileUrl(uid: string): string {
  return `https://app.wellnessliving.com/rs/profile.html?uid=${encodeURIComponent(uid)}`;
}
