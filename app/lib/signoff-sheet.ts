/**
 * The address of the "Lesson sign-offs" sheet: every form sent, held or signed, which
 * the royalty service writes and an admin reads.
 *
 * IT IS CONFIGURATION, NOT SOURCE. The sheet holds children's and parents' details and
 * this repository is public, so the address comes from `SIGNOFF_SHEET_URL`. Read on the
 * server and handed only to the admin shell, behind `requireAdmin()` - never
 * NEXT_PUBLIC_, which would put it in the bundle every visitor downloads.
 *
 * A LINK, NOT ACCESS. Google decides who can open the sheet.
 *
 * Undefined when unset, or when it is not an https address: the sidebar then has no entry,
 * rather than one that leads nowhere.
 */
export function signoffSheetUrl(value = process.env.SIGNOFF_SHEET_URL): string | undefined {
  const address = value?.trim() ?? '';
  return URL.canParse(address) && new URL(address).protocol === 'https:' ? address : undefined;
}
