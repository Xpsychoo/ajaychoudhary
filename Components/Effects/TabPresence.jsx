import { useEffect } from 'react';

const AWAY_TITLES = ['👋 Come back!', '🥺 I miss you…'];
const SWAP_EVERY = 1600; // ms between the two "away" titles

const emojiFavicon = (emoji) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${emoji}</text></svg>`)}`;

/**
 * When the visitor switches to another tab, the title and favicon change to a little
 * "come back" message; both are restored as soon as they return.
 */
const TabPresence = () => {
    useEffect(() => {
        let savedTitle = '';
        let savedIcon = null;
        let timer = 0;

        const iconLink = () => {
            let link = document.querySelector('link[rel~="icon"]');
            if (!link) {
                link = document.createElement('link');
                link.rel = 'icon';
                document.head.appendChild(link);
            }
            return link;
        };

        const onVisibility = () => {
            const link = iconLink();
            if (document.hidden) {
                savedTitle = document.title;
                savedIcon = link.getAttribute('href');
                let i = 0;
                document.title = AWAY_TITLES[0];
                link.href = emojiFavicon('👋');
                timer = setInterval(() => {
                    i = (i + 1) % AWAY_TITLES.length;
                    document.title = AWAY_TITLES[i];
                    link.href = emojiFavicon(i ? '🥺' : '👋');
                }, SWAP_EVERY);
            } else if (savedTitle) {
                clearInterval(timer);
                document.title = savedTitle;
                if (savedIcon) link.setAttribute('href', savedIcon);
                savedTitle = '';
            }
        };

        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            clearInterval(timer);
        };
    }, []);

    return null;
};

export default TabPresence;
