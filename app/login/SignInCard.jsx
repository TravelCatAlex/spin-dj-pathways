'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { m } from 'motion/react';

import Logo from '../components/atoms/Logo';
import { gate, gateItem, gateButton, GATE_TIMES } from '../lib/motion';

/**
 * The sign-in card — email, then the code that was emailed.
 *
 * AN ADDRESS THAT CANNOT SIGN IN IS TOLD SO, by request since 30 Dec 2026. It
 * used to get the same "a code is on its way" as everybody else, because a form that
 * answers differently can be used to find out who attends this studio - and a person who
 * mistyped waited for a code that never came. `lib/refused-address.ts` limits how often
 * one connection is told; past that the screen reads as it always did.
 *
 * A WRONG CODE STILL HAS ONE SENTENCE, whatever the reason.
 *
 * SIGNING IN NEVER CREATES AN ACCOUNT. The server sends `shouldCreateUser:
 * false`, so an address nobody holds gets no code, only the message above.
 *
 * The visual language is the role gate's, unchanged — same card, same logo,
 * same staggered entrance — because this is the same door with a real lock on
 * it, and relearning the screen is not part of what sign-in should cost.
 */

/** One sentence for every refused code. See the header. */
const REFUSED = 'That code did not work. Check it and try again, or send a new one.';

/** What `/auth/otp` refuses by name. Any other answer moves on to the code. */
const CANNOT_SIGN_IN = {
  not_registered: 'This email is not registered.',
  // Shared by several people, or on a record with no login. "Not registered" would be
  // false, and the studio is who can fix either.
  not_usable: 'This email is registered but cannot be used to sign in. Please contact the studio.',
};

/** Said when a code was requested and nothing says it was refused. */
const SENT = 'If that address is on your account, a six-digit code is on its way.';

/** Said only when the request never reached us, which is about the network. */
const UNREACHABLE = 'Could not reach the server. Check your connection and try again.';

/** Said on the code stage when the send was skipped deliberately. */
const DEV_READY = 'Enter the code from the dev-otp script.';

/** Said while the dev-otp route is fetching the token. */
const DEV_FETCHING = 'Fetching code…';

/** Said after the token is autofilled. */
const DEV_FILLED = 'Code autofilled — press Sign in.';

/**
 * A DEV-ONLY shortcut to the code field that does NOT send an email.
 *
 * Off unless `NEXT_PUBLIC_DEV_OTP_ENTRY=true`. When on, the email stage offers a
 * link that jumps straight to the code field without calling `/auth/otp`, so a
 * code minted by `scripts/dev-otp.mjs` can be entered with no mail sent at all.
 *
 * IT IS NOT A SECURITY HOLE, even if the flag were left on in production. All it
 * skips is DELIVERY. `/auth/verify` still demands a real code, and the only
 * thing that can produce one is the service-role script - a stranger who reaches
 * the code field this way has nothing to type. The flag exists to keep the extra
 * link out of a real student's view, not to guard access.
 */
const DEV_OTP_ENTRY = process.env.NEXT_PUBLIC_DEV_OTP_ENTRY === 'true';

export default function SignInCard({ next }) {
  const router = useRouter();

  const [stage, setStage] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // The code field, focused when the stage changes. `autoFocus` as an attribute
  // only fires on mount, and this input mounts once and then stays.
  const codeRef = useRef(null);

  async function requestCode(event) {
    if (event) event.preventDefault();
    if (busy || email.trim() === '') return;

    setBusy(true);
    setError(null);

    let refusal;

    try {
      const response = await fetch('/auth/otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        refusal = CANNOT_SIGN_IN[body?.error];
      }
    } catch {
      setError(UNREACHABLE);
      setBusy(false);
      return;
    }

    if (refusal) {
      // Also from "Send another code": the address is what has to change.
      setError(refusal);
      setStage('email');
      setCode('');
      setBusy(false);
      return;
    }

    setNotice(SENT);
    setStage('code');
    setBusy(false);
    requestAnimationFrame(() => codeRef.current?.focus());
  }

  // DEV ONLY. Reach the code field without sending an email - see DEV_OTP_ENTRY.
  // Calls /auth/dev-otp to generate a real OTP via the admin API and autofills
  // it so the developer never has to open their inbox.
  async function skipToCode() {
    if (email.trim() === '') return;
    setError(null);
    setBusy(true);
    setNotice(DEV_FETCHING);
    setStage('code');

    try {
      const res = await fetch('/auth/dev-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.token) {
        setCode(json.token);
        setNotice(DEV_FILLED);
      } else {
        setNotice(DEV_READY);
      }
    } catch {
      setNotice(DEV_READY);
    }

    setBusy(false);
    requestAnimationFrame(() => codeRef.current?.focus());
  }

  async function submitCode(event) {
    event.preventDefault();
    if (busy || code.trim() === '') return;

    setBusy(true);
    setError(null);

    let payload = null;

    try {
      const response = await fetch('/auth/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), token: code.trim(), next }),
      });

      payload = await response.json().catch(() => null);

      if (!response.ok) {
        // A wrong code, an unknown address, an address shared by sixteen
        // students, an identity already linked to somebody else — the server
        // returns one status for all of them and this reads one sentence.
        setError(REFUSED);
        setCode('');
        setBusy(false);
        codeRef.current?.focus();
        return;
      }
    } catch {
      setError(UNREACHABLE);
      setBusy(false);
      return;
    }

    // replace, not push: the sign-in screen should not be a back-button step
    // once it has done its job. refresh() re-runs the server components with
    // the cookie that was just set, so the dashboard renders as this student
    // rather than as nobody.
    router.replace(payload?.next ?? '/student');
    router.refresh();
  }

  const onEmailStage = stage === 'email';

  return (
    // suppressHydrationWarning on this subtree, not decoration: extensions like
    // Bitdefender stamp attributes (bis_skin_checked) onto every div before
    // React hydrates, and React reports those as mismatches. React only
    // suppresses one level deep, so each wrapper needs its own.
    <m.div
      suppressHydrationWarning
      className="grid min-h-screen place-items-center bg-[linear-gradient(135deg,#faf8ff_0%,#e7dcff_100%)] p-6 text-center text-ink max-[380px]:p-4"
      variants={gate}
      initial="hidden"
      animate="show"
    >
      <div
        suppressHydrationWarning
        className="w-full max-w-[520px] rounded-[20px] border border-line bg-surface px-10 py-12 shadow-[0_24px_60px_rgba(124,58,237,0.14)] max-[520px]:px-6 max-[520px]:py-9"
      >
        {/* The logo is transparent and the card is white, so it needs no
            backing panel of its own. */}
        <m.div
          suppressHydrationWarning
          variants={gateItem}
          custom={GATE_TIMES.logo}
          initial="hidden"
          animate="show"
        >
          <Logo width={260} priority className="mx-auto mb-[26px]" />
        </m.div>

        <m.p
          suppressHydrationWarning
          className="m-0 mb-7 text-balance text-ink-soft"
          variants={gateItem}
          custom={GATE_TIMES.prompt}
          initial="hidden"
          animate="show"
        >
          {onEmailStage ? 'Enter the email address your studio has for you' : notice}
        </m.p>

        <form onSubmit={onEmailStage ? requestCode : submitCode}>
          {onEmailStage ? (
            <>
              <label htmlFor="email" className="sr-only">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  // It was about the address that is being changed.
                  setError(null);
                }}
                placeholder="you@example.com"
                className="mb-4 w-full rounded-[10px] border border-line bg-white px-4 py-3 text-center text-ink outline-none focus:border-purple"
              />
            </>
          ) : (
            <>
              <label htmlFor="code" className="sr-only">
                Six-digit code
              </label>
              <input
                id="code"
                name="code"
                ref={codeRef}
                // `one-time-code` is what lets a phone offer the code straight
                // from the notification instead of making someone switch apps
                // to read it and come back.
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="000000"
                className="mb-4 w-full rounded-[10px] border border-line bg-white px-4 py-3 text-center text-[22px] tracking-[0.4em] text-ink outline-none focus:border-purple"
              />
            </>
          )}

          {/* aria-live, so a screen reader hears the refusal. Without it the
              message appears silently and the field simply empties.

              min-h is one line of text-sm, held whether or not there is a
              message. It is the only thing keeping the button still: let this
              collapse and a refusal shoves the button 20px down the screen,
              under a thumb already travelling toward where it used to be. */}
          <p
            role="status"
            aria-live="polite"
            className="m-0 mb-4 min-h-[1.25rem] text-sm text-rose-600"
          >
            {error}
          </p>

          <m.button
            suppressHydrationWarning
            type="submit"
            disabled={busy}
            className="w-full rounded-[10px] border-0 bg-purple px-[26px] py-[13px] font-bold text-white shadow-[0_3px_8px_rgba(124,58,237,0.22)] disabled:opacity-60"
            variants={gateButton}
            custom={GATE_TIMES.firstButton}
            initial="hidden"
            animate="show"
            whileHover={busy ? undefined : 'hover'}
            whileTap={busy ? undefined : 'tap'}
          >
            {onEmailStage
              ? busy
                ? 'Sending…'
                : 'Email me a code'
              : busy
                ? 'Checking…'
                : 'Sign in'}
          </m.button>
        </form>

        {onEmailStage && DEV_OTP_ENTRY && (
          <div className="mt-5 text-sm text-ink-soft">
            <button
              type="button"
              className="underline underline-offset-4 disabled:opacity-60"
              disabled={busy}
              onClick={skipToCode}
            >
              I already have a code (dev)
            </button>
          </div>
        )}

        {!onEmailStage && (
          <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-ink-soft">
            <button
              type="button"
              className="underline underline-offset-4 disabled:opacity-60"
              disabled={busy}
              onClick={requestCode}
            >
              Send another code
            </button>
            <button
              type="button"
              className="underline underline-offset-4 disabled:opacity-60"
              disabled={busy}
              onClick={() => {
                setStage('email');
                setCode('');
                setError(null);
                setNotice(null);
              }}
            >
              Use a different address
            </button>
          </div>
        )}
      </div>
    </m.div>
  );
}
