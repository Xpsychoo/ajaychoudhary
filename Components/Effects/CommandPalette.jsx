import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowRight, Check, CornerDownLeft, ExternalLink, Gamepad2, Hash, Image as ImageIcon, Moon, Paintbrush, Search, SquareTerminal, Sun } from 'lucide-react';
import { openTerminal } from '@/Components/Effects/Terminal';
import { navLinks, socialLinks } from '@/data/site';
import { gimage, gradient, lightMode, nightMode, THEMES } from '@/store/themeSlice';
import { switchTheme } from '@/Components/Homepages/NavbarScreen/ThemePicker';
import { scrollToTarget, setScrollLocked } from '@/utils/scrollEffects';

/** Fired by the navbar button (and anything else) to open the palette. */
export const OPEN_PALETTE_EVENT = 'open-command-palette';
export const openCommandPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));

const THEME_COMMANDS = [
    { theme: THEMES.light, action: lightMode, label: 'Light theme', Icon: Sun },
    { theme: THEMES.dark, action: nightMode, label: 'Night theme', Icon: Moon },
    { theme: THEMES.gradient, action: gradient, label: 'Gradient theme', Icon: Paintbrush },
    { theme: THEMES.gradientImage, action: gimage, label: 'Ocean theme', Icon: ImageIcon },
];

const useCommands = () => {
    const router = useRouter();
    const dispatch = useDispatch();
    const theme = useSelector((state) => state.themeMode.value);

    return useMemo(() => [
        ...navLinks.map(({ href, label }) => ({
            id: `nav-${href}`,
            group: 'Go to',
            label,
            Icon: Hash,
            keywords: 'section scroll jump',
            run: () => scrollToTarget(href.split('#')[1]),
        })),
        ...THEME_COMMANDS.map(({ theme: value, action, label, Icon }) => ({
            id: `theme-${value}`,
            group: 'Theme',
            label,
            Icon,
            keywords: 'appearance colour color mode dark light',
            active: value === theme,
            run: () => value !== theme && switchTheme(() => dispatch(action()), window.innerWidth / 2, window.innerHeight / 2),
        })),
        {
            id: 'terminal',
            group: 'Fun',
            label: 'Open terminal',
            Icon: SquareTerminal,
            keywords: 'console shell command line cli ~',
            run: openTerminal,
        },
        {
            id: 'games',
            group: 'Fun',
            label: 'Play a game',
            Icon: Gamepad2,
            keywords: 'games play break snake quiz',
            run: () => router.push('/games'),
        },
        ...socialLinks.map(({ name, href, Icon }) => ({
            id: `social-${name}`,
            group: 'Connect',
            label: `Open ${name}`,
            Icon,
            external: true,
            keywords: 'social profile follow',
            run: () => window.open(href, '_blank', 'noopener,noreferrer'),
        })),
    ], [router, dispatch, theme]);
};

const matches = (command, query) => {
    const haystack = `${command.group} ${command.label} ${command.keywords}`.toLowerCase();
    return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
};

/** Ctrl/⌘ + K menu for jumping around the site, switching themes and opening profiles. */
const CommandPalette = () => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const returnFocus = useRef(null);
    const commands = useCommands();

    const results = useMemo(() => commands.filter((c) => matches(c, query)), [commands, query]);

    const close = useCallback(() => setOpen(false), []);

    // global shortcut + open event
    useEffect(() => {
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setOpen((v) => !v);
            }
        };
        const onOpen = () => setOpen(true);
        window.addEventListener('keydown', onKey);
        window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
        };
    }, []);

    // reset, lock scrolling and move focus while open
    useEffect(() => {
        if (!open) return undefined;
        returnFocus.current = document.activeElement;
        setQuery('');
        setActiveIndex(0);
        setScrollLocked(true);
        const focusTimer = setTimeout(() => inputRef.current?.focus(), 30);
        return () => {
            clearTimeout(focusTimer);
            setScrollLocked(false);
            returnFocus.current?.focus?.({ preventScroll: true });
        };
    }, [open]);

    // keep the highlighted row in view
    useEffect(() => {
        listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }, [activeIndex, results]);

    const execute = (command) => {
        if (!command) return;
        setOpen(false);
        // let the dialog close first, so scroll-lock is released before scrolling starts
        setTimeout(command.run, 60);
    };

    const onInputKey = (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!results.length) return;
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setActiveIndex((i) => (i + step + results.length) % results.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            execute(results[activeIndex]);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            close();
        } else if (e.key === 'Tab') {
            e.preventDefault(); // focus stays in the dialog; arrows move the selection
        }
    };

    let lastGroup = null;

    return (
        <div className={`cmdk ${open ? 'open' : ''}`} aria-hidden={!open} onMouseDown={(e) => e.target === e.currentTarget && close()}>
            <div className="cmdkPanel" role="dialog" aria-modal="true" aria-label="Command menu">
                <div className="cmdkSearch">
                    <Search aria-hidden="true" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        placeholder="Type a command or search…"
                        role="combobox"
                        aria-expanded="true"
                        aria-controls="cmdk-list"
                        aria-activedescendant={results[activeIndex] ? `cmdk-${results[activeIndex].id}` : undefined}
                        aria-autocomplete="list"
                        autoComplete="off"
                        spellCheck="false"
                        tabIndex={open ? 0 : -1}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setActiveIndex(0);
                        }}
                        onKeyDown={onInputKey}
                    />
                    <kbd>Esc</kbd>
                </div>

                <ul className="cmdkList" id="cmdk-list" role="listbox" ref={listRef} data-lenis-prevent>
                    {results.map((command, index) => {
                        const header = command.group !== lastGroup ? command.group : null;
                        lastGroup = command.group;
                        const selected = index === activeIndex;
                        return (
                            <React.Fragment key={command.id}>
                                {header && <li className="cmdkGroup" role="presentation">{header}</li>}
                                <li
                                    id={`cmdk-${command.id}`}
                                    role="option"
                                    aria-selected={selected}
                                    className={`cmdkItem ${selected ? 'selected' : ''}`}
                                    onMouseMove={() => !selected && setActiveIndex(index)}
                                    onClick={() => execute(command)}
                                >
                                    <span className="icon"><command.Icon aria-hidden="true" /></span>
                                    <span className="label">{command.label}</span>
                                    {command.active && <Check className="trail" aria-label="current" />}
                                    {command.external && <ExternalLink className="trail" aria-hidden="true" />}
                                    {!command.active && !command.external && <ArrowRight className="trail go" aria-hidden="true" />}
                                </li>
                            </React.Fragment>
                        );
                    })}
                    {!results.length && <li className="cmdkEmpty" role="presentation">No results for “{query}”</li>}
                </ul>

                <div className="cmdkFooter" aria-hidden="true">
                    <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
                    <span><kbd><CornerDownLeft /></kbd> select</span>
                    <span><kbd>Esc</kbd> close</span>
                </div>
            </div>
        </div>
    );
};

export default CommandPalette;
