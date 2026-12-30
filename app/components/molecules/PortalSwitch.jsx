'use client';

import { m } from 'motion/react';

import Icon from '../atoms/Icon';
import { spring } from '../../lib/motion';

/**
 * MOLECULE — PortalSwitch
 * Both portals side by side, with a pill on the one that is open.
 *
 * `pendingId` is the portal being opened. The pill moves there on the press and the
 * heading says so, because the page itself takes seconds to arrive and a switch that
 * does nothing in the meantime gets pressed again.
 *
 * The open portal is a span, not a disabled button: there is nothing to press.
 */
export default function PortalSwitch({ items, pendingId = null, onSelect }) {
  const pending = items.find((item) => item.id === pendingId);
  const marked = pending ?? items.find((item) => item.current);

  return (
    <div>
      <p role="status" className="m-0 mb-1.5 px-1 text-[11px] font-medium text-ink-soft">
        {pending ? `Opening ${pending.label}…` : 'Switch portal'}
      </p>
      <div className="flex gap-1 rounded-[10px] bg-purple-100/60 p-1">
        {items.map((item) => {
          const on = item === marked;
          const className = `relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[7px] border-0 bg-transparent px-1 py-[7px] text-[12px] transition-colors duration-150 ease-out max-[760px]:py-2.5 ${
            on ? 'font-semibold text-white' : 'font-medium text-ink-soft'
          }`;
          const contents = (
            <>
              {on && (
                <m.span
                  layoutId="portal-switch-pill"
                  aria-hidden="true"
                  className="absolute inset-0 rounded-[7px] bg-purple shadow-[0_3px_8px_rgba(124,58,237,0.28)]"
                  transition={spring}
                />
              )}
              <span
                className={`relative z-[1] inline-flex ${
                  item === pending ? 'motion-safe:animate-pulse' : ''
                }`}
              >
                <Icon name={item.icon} size={14} />
              </span>
              <span className="relative z-[1]">{item.label}</span>
            </>
          );

          return item.current ? (
            <span key={item.id} aria-current="true" className={className}>
              {contents}
            </span>
          ) : (
            <button
              key={item.id}
              type="button"
              aria-label={`Switch to ${item.label}`}
              // Not `disabled`, which would drop the keyboard's place on the press.
              aria-disabled={pending ? true : undefined}
              onClick={() => {
                if (!pending) onSelect(item.id);
              }}
              className={`${className} focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-purple ${
                on ? '' : 'hover:bg-surface hover:text-purple'
              }`}
            >
              {contents}
            </button>
          );
        })}
      </div>
    </div>
  );
}
