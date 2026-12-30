'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { AnimatePresence, m } from 'motion/react';

import NavItem from '../molecules/NavItem';
import ProfileMenu from '../molecules/ProfileMenu';
import Avatar from '../atoms/Avatar';
import Skeleton from '../atoms/Skeleton';
import MenuToggle from '../atoms/MenuToggle';
import Icon from '../atoms/Icon';
import Logo from '../atoms/Logo';
import { NAV_ITEMS } from '../../lib/fixtures';
import { railItem, RAIL_TIMES, spring } from '../../lib/motion';

const DRAWER_ID = 'sidebar-drawer';
const PROFILE_MENU_ID = 'sidebar-profile-menu';

/**
 * ORGANISM — Sidebar
 * Light rail with brand, primary navigation, profile block and logout.
 *
 * Desktop: the drawer is `display: contents`, so nav and footer stay direct
 * flex children of the rail and the footer can sit at the bottom.
 * Mobile (<=760px): collapses to a sticky header row with a hamburger, and
 * the drawer becomes a real dropdown that can animate both in and out.
 */
export default function Sidebar({
  user,
  activeTab,
  onTabChange,
  onLogout,
  onProfileClick,
  // Given (even empty), the profile block opens a card here instead of calling
  // `onProfileClick`. The student shell has a profile PAGE and passes nothing.
  profileMenu,
  loading = false,
  // The nav defaults to the student's items, so the student shell is unchanged.
  // The teacher shell passes its own (Private / Public notes) - one Sidebar,
  // two rosters of links, no second copy of the rail to keep responsive.
  navItems = NAV_ITEMS,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  // Opening the other portal takes seconds. The router's own update is a transition,
  // so wrapping it in one says when the new page has arrived.
  const [switching, startSwitch] = useTransition();
  const [switchTo, setSwitchTo] = useState(null);
  const railRef = useRef(null);
  const footerRef = useRef(null);
  const profileButtonRef = useRef(null);

  // Whether the rail is in its mobile form. The drawer can only animate out if
  // it actually unmounts, and it can only unmount on mobile — on desktop it is
  // `display: contents` and must always render so the nav and footer stay flex
  // children of the rail. So the layout has to be known in JS, not only CSS.
  //
  // Starts false so the server and the first client render agree on the
  // desktop tree; the effect corrects it after mount. On a phone the drawer is
  // closed at that point anyway, so nothing visible changes.
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const sync = () => setIsMobile(mq.matches);

    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Escape, or a press anywhere outside the rail, closes the mobile dropdown —
  // what anyone expects of a menu that floats over the page.
  useEffect(() => {
    if (!menuOpen) return undefined;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };

    const onPointerDown = (e) => {
      if (!railRef.current?.contains(e.target)) setMenuOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [menuOpen]);

  // The profile card closes the same way, but on a press anywhere outside ITSELF:
  // the rest of the rail counts as elsewhere. Escape hands focus back to the block
  // that opened it, or a keyboard user is left on an element that is gone.
  useEffect(() => {
    if (!profileOpen) return undefined;

    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      setProfileOpen(false);
      profileButtonRef.current?.focus();
    };

    const onPointerDown = (e) => {
      if (!footerRef.current?.contains(e.target)) setProfileOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [profileOpen]);

  const closeMenus = () => {
    setMenuOpen(false);
    setProfileOpen(false);
  };

  const handleTabChange = (id) => {
    onTabChange(id);
    closeMenus();
  };

  // Unlike a tab, this leaves the card open: it is what says the page is on its way.
  const handleSwitch = (id) => {
    setSwitchTo(id);
    startSwitch(() => onTabChange(id));
  };

  const handleProfileClick = () => {
    if (profileMenu) {
      setProfileOpen((v) => !v);
      return;
    }
    onProfileClick?.();
    setMenuOpen(false);
  };

  // Declared once and rendered into whichever shell the viewport calls for, so
  // the desktop rail and the mobile dropdown can never drift apart.
  const drawerContents = (
    <>
      <nav className="flex flex-col gap-[3px]" aria-label="Main">
        {navItems.map((item, idx) => (
          <NavItem
            key={item.id}
            icon={item.icon}
            label={item.label}
            active={activeTab === item.id}
            href={item.external ? item.href : undefined}
            delay={RAIL_TIMES.firstItem + idx * RAIL_TIMES.betweenItems}
            // The browser opens an external link; the menu only has to get out of the way.
            onClick={() => (item.external ? closeMenus() : handleTabChange(item.id))}
          />
        ))}
      </nav>

      {/* No divider rule: the wash's curved edge does that job on desktop, so
          the hairline only comes back once the wash is hidden. */}
      <m.div
        ref={footerRef}
        custom={RAIL_TIMES.firstItem + navItems.length * RAIL_TIMES.betweenItems}
        variants={railItem}
        initial="hidden"
        animate="show"
        className="relative z-[1] mt-auto pt-9 max-[760px]:mt-3 max-[760px]:flex max-[760px]:flex-wrap max-[760px]:items-center max-[760px]:justify-between max-[760px]:gap-3 max-[760px]:border-t max-[760px]:border-line max-[760px]:pt-3"
      >
        <AnimatePresence>
          {profileMenu && profileOpen && (
            <ProfileMenu
              id={PROFILE_MENU_ID}
              user={user}
              items={profileMenu}
              pendingId={switching ? switchTo : null}
              onSelect={handleSwitch}
            />
          )}
        </AnimatePresence>
        <button
          ref={profileButtonRef}
          type="button"
          onClick={handleProfileClick}
          aria-expanded={profileMenu ? profileOpen : undefined}
          aria-controls={profileMenu && profileOpen ? PROFILE_MENU_ID : undefined}
          aria-label={loading ? 'Loading your profile' : `${user.firstName}, ${user.role} — open profile`}
          className={`mb-3 flex w-full items-center gap-[11px] rounded-[10px] border-0 px-1.5 py-1 text-left transition-colors duration-150 ease-out hover:bg-purple-100/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple max-[760px]:mb-0 max-[760px]:w-auto ${
            profileOpen ? 'bg-surface/60' : 'bg-transparent'
          }`}
        >
          {/* The avatar waits too. It draws the INITIAL of whatever name it is
              given, so with the fixture still in place it showed an "A" and then
              became a "B" - the same wrong-name flash as the text beside it,
              one letter at a time. A circle of the identical size keeps the row
              from shifting when the real one lands. */}
          {loading ? (
            <span className="relative block h-[38px] w-[38px] shrink-0 overflow-hidden rounded-full">
              <Skeleton tone="light" rounded="rounded-full" />
            </span>
          ) : (
            <Avatar name={user.firstName} src={user.avatarUrl} size={38} ring />
          )}
          {/* Spans, not divs: a button may only contain phrasing content, and
              a div inside one breaks hydration. */}
          <span className="block">
            {/* The fixture's name would otherwise sit here and then change to
                the real one - a reader who glanced at the wrong second saw a
                name that was never theirs. */}
            {loading ? (
              <>
                <span className="relative block h-[13px] w-20 overflow-hidden rounded">
                  <Skeleton tone="light" rounded="rounded" />
                </span>
                <span className="relative mt-1.5 block h-[11px] w-14 overflow-hidden rounded">
                  <Skeleton tone="light" rounded="rounded" />
                </span>
              </>
            ) : (
              <>
                <span className="block text-[13px] font-bold">{user.firstName}</span>
                <span className="block text-[11.5px] text-muted">{user.role}</span>
              </>
            )}
          </span>
          {/* The card opens upwards, so its arrow points up until it is open. */}
          <span
            className={`ml-auto text-[11px] text-muted transition-transform duration-150 ease-out max-[760px]:hidden ${
              profileMenu && !profileOpen ? 'rotate-180' : ''
            }`}
          >
            <Icon name="chevronDown" size={14} />
          </span>
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-[10px] border border-transparent bg-transparent px-3 py-[9px] text-[13px] text-ink-soft transition-colors duration-150 ease-out hover:text-purple max-[760px]:w-auto max-[760px]:border-line max-[760px]:bg-surface"
          onClick={onLogout}
        >
          <Icon name="logout" /> Log out
        </button>
      </m.div>
    </>
  );

  // A LAYOUT ROOT, because the rail is sticky. The active nav pill animates by
  // `layoutId`, and Motion measures layout in PAGE coordinates. A sticky rail
  // keeps its place on screen while the page under it scrolls, so its page
  // position changes with scroll: after a navigation that lands at the top of
  // the page - the approvals pager sits at the foot of a long list - Motion
  // read the pill as having moved thousands of pixels up, and replayed the
  // pill sliding in from the bottom on every Next and Previous (measured 16
  // Dec 2026: 5917px, springing back to 0). `layoutRoot` makes layouts inside
  // the rail resolve relative to the rail, so only a real change of tab moves
  // the pill. `layout` is needed beside it: a root that is not itself measured
  // gives its children nothing to resolve against (layoutRoot alone left the
  // replay exactly as it was). A layout root's own changes are applied
  // instantly, never animated, so the rail itself does not move.
  return (
    <m.aside
      layout
      layoutRoot
      ref={railRef}
      className="sticky top-0 flex h-screen w-sidebar flex-[0_0_var(--spacing-sidebar)] flex-col overflow-hidden border-r border-line bg-surface px-3.5 pb-[18px] pt-[22px] max-[760px]:z-30 max-[760px]:block max-[760px]:h-auto max-[760px]:w-full max-[760px]:flex-none max-[760px]:overflow-visible max-[760px]:border-b max-[760px]:border-b-line max-[760px]:border-r-0 max-[760px]:px-4 max-[760px]:py-2.5"
    >
      {/* Soft lavender wash filling the foot of the rail. The crest is a drawn
          wave rather than an ellipse arc, so it reads as one gentle S across
          the full width instead of a dome rising out of the left edge. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[230px] max-[760px]:hidden"
      >
        <svg viewBox="0 0 216 230" preserveAspectRatio="none" className="h-full w-full">
          <defs>
            <linearGradient id="sidebar-wash" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#dcd0f9" />
              <stop offset="60%" stopColor="#ece5fd" />
              <stop offset="100%" stopColor="#f1ecfe" />
            </linearGradient>
          </defs>
          <path
            d="M0 46 C 54 6, 108 74, 162 40 C 184 26, 202 22, 216 26 L216 230 L0 230 Z"
            fill="url(#sidebar-wash)"
          />
        </svg>
      </div>

      <div className="max-[760px]:flex max-[760px]:items-center max-[760px]:justify-between max-[760px]:gap-3">
        {/* The wordmark returns to Home, the way a site logo is expected to. */}
        <m.button
          type="button"
          custom={RAIL_TIMES.logo}
          variants={railItem}
          initial="hidden"
          animate="show"
          onClick={() => handleTabChange('home')}
          aria-label="Spin DJ Pathways — go to Home"
          className="mb-[22px] block cursor-pointer rounded-[10px] border-0 bg-transparent px-1.5 transition-opacity duration-150 ease-out hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple max-[760px]:mb-0 max-[760px]:p-0"
        >
          <Logo width={150} priority className="max-[760px]:!w-[118px]" />
        </m.button>

        <MenuToggle
          open={menuOpen}
          controls={DRAWER_ID}
          onClick={() => setMenuOpen((v) => !v)}
        />
      </div>

      {/* Mobile renders the drawer inside AnimatePresence, which is what lets
          it animate out — CSS cannot animate an unmounting element, so before
          this the menu simply vanished on close. Desktop keeps it permanently
          mounted as `display: contents`. */}
      {isMobile ? (
        <AnimatePresence>
          {menuOpen && (
            <m.div
              id={DRAWER_ID}
              className="absolute inset-x-0 top-full z-30 rounded-b-lg border-b border-line bg-surface p-4 shadow-[0_18px_40px_rgba(20,18,31,0.16)]"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0, transition: spring }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.16, ease: 'easeIn' } }}
            >
              {drawerContents}
            </m.div>
          )}
        </AnimatePresence>
      ) : (
        <div id={DRAWER_ID} className="contents">
          {drawerContents}
        </div>
      )}
    </m.aside>
  );
}
