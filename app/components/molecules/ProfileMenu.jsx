'use client';

import { m } from 'motion/react';

import PortalSwitch from './PortalSwitch';
import { spring } from '../../lib/motion';

/**
 * MOLECULE — ProfileMenu
 * The card the profile block opens: who is signed in, and the switch to the other
 * portal for somebody who holds both. With no `items` it is the name and role
 * alone.
 *
 * Desktop: floats above the block, INSIDE the rail's width - the rail clips its
 * overflow. Mobile: an ordinary row under the block, because the drawer is already
 * a dropdown and one floating over another hides the links beneath it.
 */
export default function ProfileMenu({ id, user, items = [], pendingId = null, onSelect }) {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');
  const hasSwitch = items.length > 0;

  return (
    <m.div
      id={id}
      role="group"
      aria-label="Your profile"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: spring }}
      exit={{ opacity: 0, y: 6, transition: { duration: 0.12, ease: 'easeIn' } }}
      className="absolute inset-x-0 bottom-full z-10 -mb-6 rounded-[14px] border border-purple-100 bg-surface shadow-[0_14px_34px_rgba(91,33,182,0.16)] max-[760px]:static max-[760px]:order-last max-[760px]:mb-0 max-[760px]:w-full max-[760px]:shadow-none"
    >
      <div
        className={`bg-purple-50 px-3.5 py-3 ${hasSwitch ? 'rounded-t-[13px]' : 'rounded-[13px]'}`}
      >
        <p className="m-0 break-words text-[13.5px] font-bold leading-snug">
          {fullName || user.role}
        </p>
        {fullName !== '' && (
          <p className="m-0 mt-0.5 text-[11.5px] font-medium text-purple-600">{user.role}</p>
        )}
      </div>

      {hasSwitch && (
        <div className="p-2.5">
          <PortalSwitch items={items} pendingId={pendingId} onSelect={onSelect} />
        </div>
      )}

      {/* Points at the avatar of the block that opened it. */}
      <span
        aria-hidden="true"
        className={`absolute -bottom-[6px] left-[19px] h-[11px] w-[11px] rotate-45 border-b border-r border-purple-100 max-[760px]:hidden ${
          hasSwitch ? 'bg-surface' : 'bg-purple-50'
        }`}
      />
    </m.div>
  );
}
