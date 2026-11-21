import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useDispatch, useSelector } from 'react-redux';
import { projects } from '@/data/projects';
import { skills } from '@/data/skills';
import { experience, careerYears } from '@/data/experience';
import { navLinks, socialLinks } from '@/data/site';
import { gimage, gradient, lightMode, nightMode, THEMES } from '@/store/themeSlice';
import { switchTheme } from '@/Components/Homepages/NavbarScreen/ThemePicker';
import { scrollToTarget, setScrollLocked } from '@/utils/scrollEffects';

/** Fired by the command palette (and anything else) to open the terminal. */
export const OPEN_TERMINAL_EVENT = 'open-terminal';
export const openTerminal = () => window.dispatchEvent(new Event(OPEN_TERMINAL_EVENT));

const PROMPT = 'ajay@portfolio:~$';

const THEME_ARGS = {
    light: { theme: THEMES.light, action: lightMode },
    night: { theme: THEMES.dark, action: nightMode },
    dark: { theme: THEMES.dark, action: nightMode },
    gradient: { theme: THEMES.gradient, action: gradient },
    ocean: { theme: THEMES.gradientImage, action: gimage },
};

const SECTIONS = Object.fromEntries(navLinks.map(({ href }) => {
    const id = href.split('#')[1];
    return [id, id];
}));

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const findProject = (query) => {
    const q = slug(query);
    const n = parseInt(query, 10);
    if (!Number.isNaN(n) && projects[n - 1]) return projects[n - 1];
    return projects.find((p) => slug(p.name) === q) || projects.find((p) => slug(p.name).includes(q));
};
const monthLabel = (ym) => (ym ? new Date(`${ym}-01`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : 'Present');

const HELP = [
    ['help', 'show this list'],
    ['whoami', 'who is this guy?'],
    ['about', 'a short intro'],
    ['neofetch', 'system info, developer edition'],
    ['ls [projects|skills|experience]', 'list things'],
    ['projects', 'all projects, numbered'],
    ['open <name|number>', 'open a project'],
    ['skills', 'what I work with'],
    ['experience', 'where I have worked'],
    ['socials', 'where to find me'],
    ['contact', 'jump to the contact form'],
    ['goto <section>', 'scroll to a section'],
    ['theme <light|night|gradient|ocean>', 'switch theme'],
    ['games', 'take a break'],
    ['date', 'current date and time'],
    ['echo <text>', 'say something'],
    ['history', 'commands you ran'],
    ['clear', 'clear the screen (or Ctrl+L)'],
    ['exit', 'close the terminal (or Esc)'],
];

const COMMAND_NAMES = ['help', 'whoami', 'about', 'neofetch', 'ls', 'cat', 'projects', 'open', 'skills', 'experience', 'socials',
    'contact', 'goto', 'theme', 'games', 'date', 'echo', 'history', 'clear', 'exit', 'sudo'];

// second-word completions
const ARG_COMPLETIONS = {
    ls: ['projects', 'skills', 'experience', 'socials'],
    cat: ['contact.txt', 'skills', 'experience'],
    goto: Object.keys(SECTIONS),
    theme: Object.keys(THEME_ARGS),
    open: projects.map((p) => slug(p.name)),
    sudo: ['hire-ajay'],
};

const Banner = () => (
    <div className="termBanner">
        <pre className="ascii">{String.raw`    _     _
   / \   (_) __ _ _   _
  / _ \  | |/ _\` | | | |
 / ___ \ | | (_| | |_| |
/_/   \_\/ |\__,_|\__, |
       |__/       |___/  `}</pre>
        <div>Welcome to Ajay&apos;s portfolio terminal. Type <b className="hl">help</b> to see what you can do.</div>
        <div className="dim">Tip: Tab completes commands, ↑ / ↓ goes through history.</div>
    </div>
);

/** A small fake shell: `~` (or the Ctrl+K menu) opens it, and it can navigate and control the site. */
const Terminal = () => {
    const [open, setOpen] = useState(false);
    const [lines, setLines] = useState(() => [{ id: 0, node: <Banner /> }]);
    const [input, setInput] = useState('');
    const [history, setHistory] = useState([]);
    const [historyIndex, setHistoryIndex] = useState(-1);
    const inputRef = useRef(null);
    const bodyRef = useRef(null);
    const nextId = useRef(1);
    const returnFocus = useRef(null);
    const router = useRouter();
    const dispatch = useDispatch();
    const theme = useSelector((state) => state.themeMode.value);

    const print = useCallback((...nodes) => {
        setLines((prev) => [...prev, ...nodes.map((node) => ({ id: nextId.current++, node }))]);
    }, []);

    // close, then run something on the page once scrolling is unlocked again
    const closeThen = useCallback((fn) => {
        setOpen(false);
        setTimeout(fn, 80);
    }, []);

    const years = useMemo(() => careerYears(new Date()), []);

    const run = useCallback((raw) => {
        const [cmd = '', ...args] = raw.trim().split(/\s+/);
        const arg = args.join(' ');
        const name = cmd.toLowerCase();

        switch (name) {
            case '':
                return;
            case 'help':
                print(
                    <div className="termTable">
                        {HELP.map(([c, d]) => (
                            <React.Fragment key={c}><span className="hl">{c}</span><span className="dim">{d}</span></React.Fragment>
                        ))}
                    </div>,
                );
                return;
            case 'whoami':
                print(<span>Ajay Choudhary: Frontend &amp; App Developer at <b className="hl">TELUS Digital</b>, Noida, India.</span>);
                return;
            case 'about':
                print(
                    <span>
                        I build fast, accessible web apps with React.js, Next.js and TypeScript. {years}+ years in, I care about
                        clean code, smooth UX and shipping things people actually enjoy using. When I&apos;m not coding I&apos;m
                        probably building tiny games, like the ones in <b className="hl">games</b>.
                    </span>,
                );
                return;
            case 'neofetch':
                print(
                    <div className="neofetch">
                        <pre className="ascii">{String.raw`   ___
  / _ \
 | (_) |
  \__,_|
  </>    `}</pre>
                        <div>
                            <div><b className="hl">ajay</b>@<b className="hl">portfolio</b></div>
                            <div className="dim">-----------------</div>
                            <div><span className="hl">Role</span>: Frontend &amp; App Developer</div>
                            <div><span className="hl">Company</span>: {experience[0].company}</div>
                            <div><span className="hl">Uptime</span>: {years}+ years</div>
                            <div><span className="hl">Shell</span>: React {React.version}</div>
                            <div><span className="hl">Packages</span>: {projects.length} projects, {skills.length} skill sets</div>
                            <div><span className="hl">Location</span>: Noida, IN</div>
                            <div className="swatches"><i /><i /><i /><i /><i /></div>
                        </div>
                    </div>,
                );
                return;
            case 'ls': {
                const what = args[0]?.replace(/\/$/, '');
                if (!what) {
                    print(<span><b className="dir">projects/</b>  <b className="dir">skills/</b>  <b className="dir">experience/</b>  <b className="dir">socials/</b>  contact.txt</span>);
                    return;
                }
                if (['projects', 'skills', 'experience', 'socials'].includes(what)) {
                    run(what);
                    return;
                }
                print(<span className="err">ls: cannot access &apos;{what}&apos;: No such file or directory</span>);
                return;
            }
            case 'cat': {
                const what = args[0]?.replace(/\/$/, '');
                if (what === 'contact.txt') {
                    print(<span>Best way to reach me: the contact form (run <b className="hl">contact</b>) or LinkedIn (run <b className="hl">socials</b>).</span>);
                } else if (['skills', 'experience', 'projects', 'socials'].includes(what)) {
                    run(what);
                } else if (what && findProject(what)) {
                    run(`open ${what}`);
                } else {
                    print(<span className="err">cat: {what || 'missing file operand'}: No such file</span>);
                }
                return;
            }
            case 'projects':
                print(
                    <div className="termTable">
                        {projects.map((p, i) => (
                            <React.Fragment key={p.name}>
                                <span><span className="dim">{String(i + 1).padStart(2, '0')}</span> <span className="hl">{p.name}</span></span>
                                <span className="dim">{p.category}</span>
                            </React.Fragment>
                        ))}
                    </div>,
                    <span className="dim">Run <b className="hl">open &lt;name or number&gt;</b> to open one.</span>,
                );
                return;
            case 'open': {
                if (!arg) {
                    print(<span className="err">open: which project? Try <b>projects</b> first.</span>);
                    return;
                }
                const project = findProject(arg);
                if (!project) {
                    print(<span className="err">open: no project matching &apos;{arg}&apos;</span>);
                    return;
                }
                print(
                    <div>
                        <div><b className="hl">{project.name}</b> <span className="dim">· {project.category}</span></div>
                        <div>{project.description}</div>
                        <div className="dim">[{project.tech.join(', ')}]</div>
                    </div>,
                );
                if (project.link) {
                    print(<span className="ok">→ opening {project.link}</span>);
                    window.open(project.link, '_blank', 'noopener,noreferrer');
                } else {
                    print(<span className="dim">This is client work, so there&apos;s no public link. Happy to walk you through it on a call.</span>);
                }
                return;
            }
            case 'skills':
                print(<div className="termTable">{skills.map((s) => <React.Fragment key={s.head}><span className="hl">✓</span><span>{s.head}</span></React.Fragment>)}</div>);
                return;
            case 'experience':
                print(
                    <div className="termTable">
                        {experience.map((e) => (
                            <React.Fragment key={e.company}>
                                <span className="dim">{monthLabel(e.start)} – {monthLabel(e.end)}</span>
                                <span><b className="hl">{e.role}</b> @ {e.company}</span>
                            </React.Fragment>
                        ))}
                    </div>,
                );
                return;
            case 'socials':
                print(
                    <div className="termTable">
                        {socialLinks.map((s) => (
                            <React.Fragment key={s.name}>
                                <span className="hl">{s.name.toLowerCase()}</span>
                                <a href={s.href} target="_blank" rel="noopener noreferrer">{s.href.replace(/^https?:\/\/(www\.)?/, '')}</a>
                            </React.Fragment>
                        ))}
                    </div>,
                );
                return;
            case 'contact':
                print(<span className="ok">→ taking you to the contact form…</span>);
                closeThen(() => scrollToTarget('contact'));
                return;
            case 'goto': {
                const id = SECTIONS[args[0]?.toLowerCase()];
                if (!id) {
                    print(<span className="err">goto: unknown section. Try one of: {Object.keys(SECTIONS).join(', ')}</span>);
                    return;
                }
                print(<span className="ok">→ scrolling to {id}…</span>);
                closeThen(() => scrollToTarget(id));
                return;
            }
            case 'theme': {
                const choice = THEME_ARGS[args[0]?.toLowerCase()];
                if (!choice) {
                    print(<span className="err">theme: pick one of {Object.keys(THEME_ARGS).filter((k) => k !== 'dark').join(', ')}</span>);
                    return;
                }
                if (choice.theme === theme) {
                    print(<span className="dim">Already using that theme.</span>);
                    return;
                }
                print(<span className="ok">✓ theme set to {args[0].toLowerCase()}</span>);
                switchTheme(() => dispatch(choice.action()), window.innerWidth / 2, window.innerHeight / 2);
                return;
            }
            case 'games':
            case 'play':
                print(<span className="ok">→ loading the arcade…</span>);
                closeThen(() => router.push('/games'));
                return;
            case 'date':
            case 'time':
                print(<span>{new Date().toString()}</span>);
                return;
            case 'echo':
                print(<span>{arg}</span>);
                return;
            case 'history':
                print(<div>{history.length ? history.map((h, i) => <div key={i}><span className="dim">{String(i + 1).padStart(3)}</span>  {h}</div>) : <span className="dim">No history yet.</span>}</div>);
                return;
            case 'clear':
                setLines([]);
                return;
            case 'exit':
            case 'quit':
                setOpen(false);
                return;
            case 'sudo':
                if (slug(arg) === 'hire-ajay') {
                    print(
                        <span className="ok">[sudo] password for recruiter: ********</span>,
                        <span className="ok">✓ Permission granted. Excellent decision.</span>,
                        <span>→ opening the contact form so we can talk…</span>,
                    );
                    setTimeout(() => closeThen(() => scrollToTarget('contact')), 1400);
                } else {
                    print(<span className="err">Nice try. This incident will be reported. 👀 (hint: sudo hire-ajay)</span>);
                }
                return;
            case 'rm':
                print(<span className="err">rm: permission denied. This portfolio is staying right here. 😏</span>);
                return;
            case 'vim':
            case 'nano':
                print(<span className="dim">You&apos;ll never get out. Let&apos;s not risk it.</span>);
                return;
            case 'coffee':
            case 'chai':
                print(<span>☕ Brewing… done. Productivity +10.</span>);
                return;
            default:
                print(<span className="err">command not found: {cmd}. Type <b>help</b> for the list.</span>);
        }
    }, [print, closeThen, years, history, theme, dispatch, router]);

    // open with ` or ~ (outside text fields), close with Esc; also listen for the open event
    useEffect(() => {
        const onKey = (e) => {
            const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
            if ((e.key === '`' || e.key === '~') && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                setOpen(true);
            }
        };
        const onOpen = () => setOpen(true);
        window.addEventListener('keydown', onKey);
        window.addEventListener(OPEN_TERMINAL_EVENT, onOpen);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener(OPEN_TERMINAL_EVENT, onOpen);
        };
    }, []);

    useEffect(() => {
        if (!open) return undefined;
        returnFocus.current = document.activeElement;
        setScrollLocked(true);
        const timer = setTimeout(() => inputRef.current?.focus(), 40);
        return () => {
            clearTimeout(timer);
            setScrollLocked(false);
            returnFocus.current?.focus?.({ preventScroll: true });
        };
    }, [open]);

    // keep the newest output in view
    useEffect(() => {
        const body = bodyRef.current;
        if (body) body.scrollTop = body.scrollHeight;
    }, [lines]);

    const complete = () => {
        const parts = input.trimStart().split(/\s+/);
        const options = parts.length <= 1 ? COMMAND_NAMES : ARG_COMPLETIONS[parts[0].toLowerCase()] || [];
        const word = parts[parts.length - 1].toLowerCase();
        const hits = options.filter((o) => o.startsWith(word));
        if (hits.length === 1) {
            setInput([...parts.slice(0, -1), hits[0]].join(' ') + ' ');
        } else if (hits.length > 1) {
            print(<span><span className="prompt">{PROMPT}</span> {input}</span>, <span className="dim">{hits.join('   ')}</span>);
        }
    };

    const onKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            print(<span><span className="prompt">{PROMPT}</span> {input}</span>);
            if (input.trim()) setHistory((h) => [...h, input.trim()]);
            setHistoryIndex(-1);
            run(input);
            setInput('');
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (!history.length) return;
            const step = e.key === 'ArrowUp' ? -1 : 1;
            const start = historyIndex === -1 ? history.length : historyIndex;
            const next = Math.min(history.length, Math.max(0, start + step));
            setHistoryIndex(next === history.length ? -1 : next);
            setInput(next === history.length ? '' : history[next]);
        } else if (e.key === 'Tab') {
            e.preventDefault();
            complete();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
        } else if (e.key.toLowerCase() === 'l' && e.ctrlKey) {
            e.preventDefault();
            setLines([]);
        } else if (e.key.toLowerCase() === 'c' && e.ctrlKey && !window.getSelection()?.toString()) {
            e.preventDefault();
            print(<span><span className="prompt">{PROMPT}</span> {input}^C</span>);
            setInput('');
        }
    };

    return (
        <div className={`terminal ${open ? 'open' : ''}`} aria-hidden={!open} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
            <div className="termWindow" role="dialog" aria-modal="true" aria-label="Terminal">
                <div className="termBar">
                    <span className="lights">
                        <button type="button" className="red" aria-label="Close terminal" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />
                        <i className="yellow" />
                        <i className="green" />
                    </span>
                    <span className="termTitle">ajay@portfolio — zsh</span>
                </div>
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
                <div
                    className="termBody"
                    ref={bodyRef}
                    data-lenis-prevent
                    onClick={() => !window.getSelection()?.toString() && inputRef.current?.focus()}
                >
                    <div role="log" aria-live="polite">
                        {lines.map(({ id, node }) => <div key={id} className="termLine">{node}</div>)}
                    </div>
                    <label className="termInput">
                        <span className="prompt">{PROMPT}</span>
                        <input
                            ref={inputRef}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={onKeyDown}
                            aria-label="Terminal command"
                            autoComplete="off"
                            autoCapitalize="off"
                            spellCheck="false"
                            tabIndex={open ? 0 : -1}
                        />
                    </label>
                </div>
            </div>
        </div>
    );
};

export default Terminal;
