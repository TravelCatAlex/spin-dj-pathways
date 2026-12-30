'use client';

import { m } from 'motion/react';

import Icon from '../atoms/Icon';
import { spring } from '../../lib/motion';

/**
 * MOLECULE — ProfileMenu
 * The card the profile block opens: who is signed in, and the way to the other
 * portal for somebody who holds both. With no `items` it is the name and role
 * alone.
 *
 * Desktop: floats above the block, INSIDE the rail's width - the rail clips its
 * overflow. Mobile: an ordinary row under the block, because the drawer is already
 * a dropdown and one floating over another hides the links beneath it.
 */
export default function ProfileMenu({ id, user, items = [], onSelect }) {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');

  return (
    <m.div
      id={id}
      role="group"
      aria-label="Your profile"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: spring }}
      exit={{ opacity: 0, y: 6, transition: { duration: 0.12, ease: 'easeIn' } }}
      className="absolute inset-x-0 bottom-full z-10 -mb-7 rounded-[12px] border border-line bg-surface p-2 shadow-[0_12px_30px_rgba(20,18,31,0.14)] max-[760px]:static max-[760px]:order-last max-[760px]:mb-0 max-[760px]:w-full max-[760px]:shadow-none"
    >
      <div className="px-2 py-1.5">
        <p className="m-0 break-words text-[13px] font-bold">{fullName || user.role}</p>
        {fullName !== '' && <p className="m-0 text-[11.5px] text-muted">{user.role}</p>}
      </div>

      {items.length > 0 && (
        <div className="mt-1 border-t border-line pt-1">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className="flex w-full items-center gap-2 rounded-[8px] border-0 bg-transparent px-2 py-2 text-left text-[12.5px] font-medium text-ink-soft transition-colors duration-150 ease-out hover:bg-purple-100/60 hover:text-purple focus-visible:outline-2 focus-visible:outline-purple"
            >
              <Icon name={item.icon} size={15} />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </m.div>
  );
}
