import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/utils/scrollEffects';

// the blob swells over anything clickable
const INTERACTIVE = 'a, button, [role="button"], [role="option"], label, select, summary, [data-magnetic], .slick-dots li, .slick-arrow';
// hands back to the native cursor: text caret in fields, and iframes (their content has its own cursor)
const NATIVE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea, [contenteditable="true"], iframe';
const FOLLOW_EASE = 0.35; // how quickly the blob catches up with the pointer (0..1 per frame)

/**
 * A single dot that inverts whatever is under it (mix-blend-mode: difference).
 * Over links and buttons it swells into a larger blob; text inside it stays readable, just inverted.
 * Over `[data-cursor="..."]` elements it grows bigger still and shows that word.
 * Mouse / trackpad only; touch screens and reduced-motion visitors keep the normal cursor.
 */
const CustomCursor = () => {
    const blobRef = useRef(null);
    const labelRef = useRef(null);

    useEffect(() => {
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || prefersReducedMotion()) return undefined;

        const root = document.documentElement;
        const blob = blobRef.current;
        const label = labelRef.current;
        const mouse = { x: -100, y: -100 };
        const pos = { x: -100, y: -100 };
        let frame = 0;
        let shown = false;
        let tailAnchor = null; // { el, y } when the hovered element wants a thought-bubble tail

        root.classList.add('has-custom-cursor');

        // points the bubble's trail of dots at the anchor (e.g. the face in the portrait)
        const aimTail = () => {
            const rect = tailAnchor.el.getBoundingClientRect();
            const dx = rect.left + rect.width / 2 - pos.x;
            const dy = rect.top + rect.height * tailAnchor.y - pos.y;
            const distance = Math.hypot(dx, dy);
            blob.style.setProperty('--tail-angle', `${Math.atan2(dy, dx).toFixed(3)}rad`);
            // fade out when the bubble is right on top of the face: no room for a tail
            blob.style.setProperty('--tail-opacity', Math.min(1, Math.max(0, (distance - 70) / 50)).toFixed(2));
        };

        // eases toward the pointer; the loop stops itself once it has caught up
        const loop = () => {
            pos.x += (mouse.x - pos.x) * FOLLOW_EASE;
            pos.y += (mouse.y - pos.y) * FOLLOW_EASE;
            // `translate` (not `transform`), so size changes never shift the position
            blob.style.translate = `${pos.x}px ${pos.y}px`;
            if (tailAnchor) aimTail();
            frame = Math.abs(mouse.x - pos.x) + Math.abs(mouse.y - pos.y) > 0.1 ? requestAnimationFrame(loop) : 0;
        };

        const onMove = (e) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
            if (!shown) {
                // first move: start at the pointer instead of flying in from the corner
                shown = true;
                pos.x = mouse.x;
                pos.y = mouse.y;
                root.classList.add('cursor-visible');
            }
            if (!frame) frame = requestAnimationFrame(loop);
        };

        const onOver = (e) => {
            const target = e.target instanceof Element ? e.target : null;
            const native = !!target?.closest(NATIVE);
            const labelled = native ? null : target?.closest('[data-cursor]');
            const text = labelled?.getAttribute('data-cursor') || '';

            root.classList.toggle('cursor-native', native);
            blob.classList.toggle('is-link', !native && !text && !!target?.closest(INTERACTIVE));
            blob.classList.toggle('has-label', !!text);
            if (text) label.textContent = text;

            // data-cursor-tail="0.35": dots point at the image's centre, 35% down from its top
            const tailY = parseFloat(labelled?.getAttribute('data-cursor-tail'));
            tailAnchor = Number.isNaN(tailY) ? null : { el: labelled.querySelector('img') || labelled, y: tailY };
            blob.classList.toggle('has-tail', !!tailAnchor);
            if (tailAnchor) aimTail();
        };

        const onDown = () => blob.classList.add('is-down');
        const onUp = () => blob.classList.remove('is-down');
        const onLeave = (e) => {
            if (!e.relatedTarget) root.classList.remove('cursor-visible');
        };
        const onEnter = () => shown && root.classList.add('cursor-visible');

        document.addEventListener('pointermove', onMove, { passive: true });
        document.addEventListener('pointerover', onOver, { passive: true });
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointerout', onLeave);
        root.addEventListener('pointerenter', onEnter);
        return () => {
            cancelAnimationFrame(frame);
            root.classList.remove('has-custom-cursor', 'cursor-visible', 'cursor-native');
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerover', onOver);
            document.removeEventListener('pointerdown', onDown);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointerout', onLeave);
            root.removeEventListener('pointerenter', onEnter);
        };
    }, []);

    return (
        <div className="cursorBlob" ref={blobRef} aria-hidden="true">
            <span className="cursorLabel" ref={labelRef} />
            {/* thought-bubble trail, rotated toward the anchor via --tail-angle */}
            <span className="cursorTail">
                <i /><i /><i />
            </span>
        </div>
    );
};

export default CustomCursor;
