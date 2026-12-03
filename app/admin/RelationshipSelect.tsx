"use client";

import { useEffect, useRef, useState } from "react";

import type { RelationshipOption } from "../lib/signoff-mapping";
import { optionStartingWith, relationshipLabel } from "../lib/signoff-mapping";

/**
 * The relationship picker.
 *
 * WHY THIS IS NOT A `<select>`. It was one, and the closed control was made to
 * match the name field beside it. The OPEN list could not be: a browser draws
 * that list itself, with the operating system's own highlight, corners and
 * font, and no CSS reaches it. Beside a panel of rounded borders and brand
 * purple it read as a control borrowed from another application.
 *
 * Replacing a native select means owning what it gave away for free, so this
 * implements the listbox pattern rather than an approximation of it:
 *
 *   - Enter, Space, Arrow Down and Arrow Up open it
 *   - Arrow keys move, Home and End jump, Escape closes without choosing
 *   - Enter and Space choose the highlighted option
 *   - Typing letters jumps to the option that starts with them
 *   - Tab or a click elsewhere closes it, and focus returns to the button
 *   - `role="listbox"`, `aria-activedescendant` and `aria-selected`, so a
 *     screen reader is told the same things the native element would tell it
 *
 * The one thing deliberately NOT copied: a native select on a phone opens the
 * platform's own wheel or sheet, which is better than anything here. This is an
 * admin screen used beside WellnessLiving on a desktop, so that trade is worth
 * making; if this ever has to work on a phone, the honest answer is a native
 * select and a different-looking dropdown there.
 */
export default function RelationshipSelect({
  id,
  value,
  options,
  onChange,
}: {
  id: string;
  value: string;
  options: readonly RelationshipOption[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedAt = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  // Which option the keyboard is on. Separate from the chosen value: moving
  // through the list must not change the mapping until Enter is pressed.
  const [activeAt, setActiveAt] = useState(selectedAt);

  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef<{ text: string; at: number }>({ text: "", at: 0 });

  const listId = `${id}-listbox`;
  const optionId = (index: number) => `${id}-option-${index}`;

  // Opening starts from the chosen option, not from wherever the keyboard was
  // left last time.
  function show() {
    setActiveAt(selectedAt);
    setOpen(true);
  }

  function hide({ refocus }: { refocus: boolean }) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }

  function choose(index: number) {
    const option = options[index];
    if (option === undefined) return;
    onChange(option.value);
    hide({ refocus: true });
  }

  // Focus moves into the list so the arrow keys belong to it, and the
  // highlighted option is scrolled into view as it moves.
  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector(`#${CSS.escape(optionId(activeAt))}`)
      ?.scrollIntoView({ block: "nearest" });
    // optionId is derived from id, which does not change for a mounted row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeAt]);

  // A click anywhere else closes it. `pointerdown` rather than `click` so the
  // list is gone before the thing underneath reacts.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  /**
   * Jump to the option starting with what was typed, as a select does.
   *
   * Keystrokes accumulate while they keep coming and reset after a pause, so
   * "gu" reaches Guardian but a later "g" starts again rather than searching
   * for "gug". The matching itself is `optionStartingWith`, which is tested.
   */
  function typeAhead(key: string) {
    const now = Date.now();
    const text = now - typed.current.at > 700 ? key : typed.current.text + key;
    typed.current = { text, at: now };

    const match = optionStartingWith(options, text);
    if (match !== -1) setActiveAt(match);
  }

  function onListKeyDown(event: React.KeyboardEvent) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveAt((at) => Math.min(at + 1, options.length - 1));
        return;
      case "ArrowUp":
        event.preventDefault();
        setActiveAt((at) => Math.max(at - 1, 0));
        return;
      case "Home":
        event.preventDefault();
        setActiveAt(0);
        return;
      case "End":
        event.preventDefault();
        setActiveAt(options.length - 1);
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(activeAt);
        return;
      case "Escape":
        event.preventDefault();
        hide({ refocus: true });
        return;
      case "Tab":
        // Not prevented: Tab should move on, and the list should not be left
        // hanging open behind it.
        setOpen(false);
        return;
      default:
        if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          typeAhead(event.key);
        }
    }
  }

  function onButtonKeyDown(event: React.KeyboardEvent) {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      show();
    }
  }

  const chosen = options[selectedAt];

  return (
    <div className="relative" ref={rootRef}>
      {/*
        The same classes as the name field, so the two agree: border, radius,
        padding, text size and the purple focus edge. `text-left` because a
        button centres its label and an input does not.
      */}
      <button
        ref={buttonRef}
        id={id}
        type="button"
        onClick={() => (open ? hide({ refocus: false }) : show())}
        onKeyDown={onButtonKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-line bg-surface px-3 py-2 text-left text-[13px] text-ink outline-none focus:border-purple"
      >
        <span className="truncate">
          {chosen === undefined ? "" : relationshipLabel(chosen.value)}
          {chosen !== undefined && !chosen.can_sign ? (
            <span className="text-ink-soft"> &mdash; cannot sign</span>
          ) : null}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          className={`h-4 w-4 shrink-0 text-ink-soft transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path
            d="M6 8l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={optionId(activeAt)}
          onKeyDown={onListKeyDown}
          className="absolute left-0 right-0 z-20 mt-1 max-h-60 overflow-y-auto rounded-[10px] border border-line bg-surface py-1 text-[13px] shadow-lg outline-none"
        >
          {options.map((option, index) => {
            const isActive = index === activeAt;
            const isChosen = option.value === value;
            return (
              <li
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-selected={isChosen}
                // onMouseDown, not onClick: the document-level pointerdown
                // above would otherwise close the list before a click lands.
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(index);
                }}
                onMouseEnter={() => setActiveAt(index)}
                className={`cursor-pointer px-3 py-2 ${
                  isActive ? "bg-purple text-white" : "text-ink"
                }`}
              >
                <span className={isChosen && !isActive ? "font-semibold text-purple" : ""}>
                  {relationshipLabel(option.value)}
                </span>
                {/*
                  Kept visible and selectable. A type that cannot sign is a real
                  thing an admin may need to record - the row then reads "held"
                  rather than pretending a form will go out - so hiding these
                  would hide the truth about a student.
                */}
                {option.can_sign ? null : (
                  <span className={isActive ? "text-white/80" : "text-ink-soft"}>
                    {" "}
                    &mdash; cannot sign
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
