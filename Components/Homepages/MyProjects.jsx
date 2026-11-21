import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, FolderGit2 } from 'lucide-react';
import { projects } from '@/data/projects';
import { socialLinks } from '@/data/site';

const github = socialLinks.find(({ name }) => name === 'GitHub');
const GITHUB_URL = github?.href;
const GithubIcon = github?.Icon;
const DESKTOP = '(min-width: 768px)';
const pad = (n) => String(n).padStart(2, '0');

/**
 * Desktop: the section pins to the screen and the cards slide sideways as you scroll down.
 * The wrapper is made exactly tall enough (screen height + sideways distance) that one pixel
 * of scroll moves the rail one pixel. Phones: a normal swipeable row with snap points.
 */
const usePinnedRail = (pinRef, trackRef, counterRef, count) => {
    useEffect(() => {
        const pin = pinRef.current;
        const track = trackRef.current;
        const desktop = window.matchMedia(DESKTOP);
        let distance = 0;
        let frame = 0;

        const update = () => {
            frame = 0;
            if (!distance) return;
            const progress = Math.min(1, Math.max(0, -pin.getBoundingClientRect().top / distance));
            track.style.transform = `translate3d(${(-progress * distance).toFixed(1)}px, 0, 0)`;
            pin.style.setProperty('--rail-progress', progress.toFixed(4));
            counterRef.current.textContent = pad(Math.min(count, Math.round(progress * (count - 1)) + 1));
        };

        const measure = () => {
            if (!desktop.matches) {
                distance = 0;
                pin.style.height = '';
                track.style.transform = '';
                return;
            }
            distance = Math.max(0, track.scrollWidth - track.parentElement.clientWidth);
            pin.style.height = `${window.innerHeight + distance}px`;
            update();
        };

        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };

        // re-measure when fonts load or cards change size, not just on window resize
        const resizeObserver = new ResizeObserver(measure);
        resizeObserver.observe(track);
        measure();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', measure);
        desktop.addEventListener('change', measure);
        return () => {
            cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', measure);
            desktop.removeEventListener('change', measure);
        };
    }, [pinRef, trackRef, counterRef, count]);
};

const MyProjects = () => {
    const pinRef = useRef(null);
    const trackRef = useRef(null);
    const counterRef = useRef(null);
    usePinnedRail(pinRef, trackRef, counterRef, projects.length);

    return (
        <div className="projectsPin" ref={pinRef}>
            <div className="projectsSticky">
                <div className="container">
                    <div className="railHead">
                        <div className="main-head" data-reveal="up">
                            <h3 className="head">
                                <span className="text-green">MY</span> Projects
                            </h3>
                            <h5 className="sub_head">
                                Projects <span className="text-green text-cursive">I&apos;ve Worked on</span>
                            </h5>
                        </div>
                        <div className="railMeta" aria-hidden="true">
                            <span className="railCount"><b ref={counterRef}>01</b> / {pad(projects.length)}</span>
                            <span className="railHint">
                                <span className="desktopOnly">Scroll</span>
                                <span className="mobileOnly">Swipe</span>
                                <ArrowRight />
                            </span>
                        </div>
                    </div>

                    <div className="SkillsSec projectsRail">
                        <div className="railTrack" ref={trackRef}>
                            {projects.map(({ name, category, description, link, tech }, i) => (
                                <div key={name} className="railItem" data-reveal="up" style={{ '--reveal-delay': `${Math.min(i, 3) * 90}ms` }}>
                                    <div className="skillsCard projectCard">
                                        <span className="railIndex" aria-hidden="true">{pad(i + 1)}</span>
                                        <span className="cardIcon"><FolderGit2 aria-hidden="true" /></span>
                                        <div className="category">{category}</div>
                                        <div className="header">
                                            <div className="name">{name}</div>
                                        </div>
                                        <div className="description">{description}</div>
                                        <ul className="tags">
                                            {tech.map((t) => (
                                                <li key={t} className="tag">{t}</li>
                                            ))}
                                        </ul>
                                        <div className="card-footer">
                                            {link
                                                ? (
                                                    <Link href={link} target="_blank" rel="noopener noreferrer" data-cursor="Open ↗">
                                                        View Project <ArrowUpRight aria-hidden="true" />
                                                    </Link>
                                                )
                                                : <span className="private">Client project · private</span>}
                                        </div>
                                    </div>
                                </div>
                            ))}

                            {GITHUB_URL && (
                                <div className="railItem railEnd" data-reveal="up">
                                    <Link href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="railEndCard" data-cursor="GitHub ↗">
                                        <span className="ghIcon" aria-hidden="true"><GithubIcon /></span>
                                        <span className="title">Want to see more?</span>
                                        <span className="sub">Code, experiments and side projects on GitHub</span>
                                    </Link>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="railProgress" aria-hidden="true"><span /></div>
                </div>
            </div>
        </div>
    );
};

export default MyProjects;
