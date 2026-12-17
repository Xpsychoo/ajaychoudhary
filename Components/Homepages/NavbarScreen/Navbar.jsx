import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { navLinks } from '@/data/site';
import { Command, Gamepad2 } from 'lucide-react';
import ThemePicker from './ThemePicker';
import { openCommandPalette } from '@/Components/Effects/CommandPalette';

const sectionId = (href) => href.split('#')[1];

// The homepage sections plus the arcade. Games is added here rather than in data/site.js because the
// command menu and terminal treat every navLinks entry as a section to scroll to.
const LINKS = [
    ...navLinks.map((link) => ({ ...link, id: sectionId(link.href) })),
    { href: '/games', label: 'Games', id: 'games', Icon: Gamepad2 },
];

// useLayoutEffect warns during SSR; fall back to useEffect on the server.
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * scrolled: page has left the very top (navbar tightens into a pill)
 * hidden:   user is scrolling down (navbar slides away, comes back on scroll up)
 * activeId: id of the section currently on screen
 */
const HIDE_AFTER = 300; // px from the top before the bar is allowed to hide
const DIRECTION_THRESHOLD = 24; // px of travel in one direction before hiding / showing

const useNavScroll = () => {
    const [state, setState] = useState({ scrolled: false, hidden: false, activeId: null });

    useEffect(() => {
        const root = document.documentElement;
        let lastY = window.scrollY;
        let travel = 0; // distance moved in the current direction (+ down, - up)
        let hidden = false;
        let frame = 0;

        const update = () => {
            frame = 0;
            // clamp: iOS rubber-band overscroll reports y < 0 or past the end, which used to toggle the bar
            const maxY = Math.max(0, root.scrollHeight - window.innerHeight);
            const y = Math.min(Math.max(window.scrollY, 0), maxY);
            const delta = y - lastY;
            lastY = y;

            if (delta !== 0) {
                // reset the counter whenever the direction flips, so small jitters never add up
                travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
            }
            if (y < HIDE_AFTER) hidden = false;
            else if (travel > DIRECTION_THRESHOLD) hidden = true;
            else if (travel < -DIRECTION_THRESHOLD) hidden = false;

            const sections = [...document.querySelectorAll('main section[id]')];
            const current = sections.filter((s) => s.getBoundingClientRect().top <= window.innerHeight * 0.4).pop();
            const next = { scrolled: y > 40, hidden, activeId: current ? current.id : null };
            setState((prev) => (
                prev.scrolled === next.scrolled && prev.hidden === next.hidden && prev.activeId === next.activeId ? prev : next
            ));
        };
        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };

        update();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('scroll', onScroll);
        };
    }, []);

    return state;
};

/** Desktop links with a pill that slides to the hovered link, or back to the active one. */
const DesktopLinks = ({ activeId }) => {
    const listRef = useRef(null);
    const [hoverId, setHoverId] = useState(null);
    const [pill, setPill] = useState(null);
    const targetId = hoverId || activeId;

    const measure = useCallback(() => {
        const li = targetId && listRef.current?.querySelector(`[data-id="${targetId}"]`);
        setPill(li ? { left: li.offsetLeft, width: li.offsetWidth } : null);
    }, [targetId]);

    useIsoLayoutEffect(measure, [measure]);
    useEffect(() => {
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [measure]);

    return (
        <div className="navlinksWrap m-auto" ref={listRef} onMouseLeave={() => setHoverId(null)}>
            <span
                className={`navPill ${pill ? 'show' : ''}`}
                aria-hidden="true"
                style={pill ? { transform: `translateX(${pill.left}px)`, width: pill.width } : undefined}
            />
            <ul className="navlinks">
                {LINKS.map(({ href, label, id, Icon }) => (
                    <li
                        key={href}
                        data-id={id}
                        className={`list-item text-capitalize ${id === targetId ? 'active' : ''} ${Icon ? 'withIcon' : ''}`}
                        onMouseEnter={() => setHoverId(id)}
                    >
                        <Link href={href} aria-current={id === activeId ? (id === 'games' ? 'page' : 'location') : undefined}>
                            {Icon && <Icon aria-hidden="true" />}
                            {label}
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
};

/** Full-screen overlay menu for small screens. */
const MobileMenu = ({ open, onClose, activeId }) => {
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => e.key === 'Escape' && onClose();
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open, onClose]);

    return (
        <div className={`mobileMenu ${open ? 'open' : ''}`} id="mobile-menu" aria-hidden={!open} onClick={onClose}>
            <ul className="mobileLinks">
                {LINKS.map(({ href, label, id }, i) => (
                    <li key={href} style={{ '--i': i }} className={id === activeId ? 'active' : ''}>
                        <Link href={href} onClick={onClose} tabIndex={open ? 0 : -1}>
                            <span className="num">{String(i + 1).padStart(2, '0')}</span>
                            {label}
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
};

/** Desktop button that opens the Ctrl/⌘ + K command palette. */
const CommandTrigger = () => {
    // decided after mount, so the server and first client render match
    const [modKey, setModKey] = useState('Ctrl');
    useEffect(() => {
        if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setModKey('⌘');
    }, []);

    return (
        <button
            type="button"
            className="cmdkTrigger"
            onClick={openCommandPalette}
            aria-label="Open command menu"
            title="Quick actions"
            data-magnetic="0.25"
        >
            <Command aria-hidden="true" />
            <kbd>{modKey}</kbd><kbd>K</kbd>
        </button>
    );
};

/**
 * `tools` replaces the command-menu button and theme picker on the right, e.g. on the games pages,
 * where the arcade has a fixed look and the command menu isn't mounted.
 */
const Navbar = ({ tools }) => {
    const [menuOpen, setMenuOpen] = useState(false);
    const { scrolled, hidden, activeId: sectionActive } = useNavScroll();
    const { pathname } = useRouter();
    const activeId = pathname.startsWith('/games') ? 'games' : sectionActive;
    const closeMenu = useCallback(() => setMenuOpen(false), []);

    const navClass = ['navbar', scrolled && 'scrolled', hidden && !menuOpen && 'navHidden', menuOpen && 'menuOpen']
        .filter(Boolean)
        .join(' ');

    return (
        <nav className={navClass}>
            <div className="container">
                <Link href="/" aria-label="Home">
                    <div className="main-icon">
                        <Image src="/images/main-icon.webp" width={30} height={30} title="Ajay Choudhary" alt="Ajay Choudhary" />
                    </div>
                </Link>

                <DesktopLinks activeId={activeId} />

                {tools === undefined && <CommandTrigger />}

                <div className="theme-btns">
                    {tools === undefined ? <ThemePicker /> : tools}
                </div>

                <div className="nav-toggler">
                    <button
                        type="button"
                        className={`menuToggle ${menuOpen ? 'open' : ''}`}
                        onClick={() => setMenuOpen((open) => !open)}
                        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                        aria-expanded={menuOpen}
                        aria-controls="mobile-menu"
                    >
                        <span /><span /><span />
                    </button>
                </div>
            </div>

            {/* outside .container: its transform would make this fixed overlay position relative to the bar */}
            <MobileMenu open={menuOpen} onClose={closeMenu} activeId={activeId} />
        </nav>
    );
};

export default Navbar;
