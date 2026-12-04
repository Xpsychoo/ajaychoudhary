/** Professional work first, then personal projects. */
export const projects = [
    {
        name: 'CureKind',
        category: 'Healthcare · Professional',
        link: '',
        tech: ['React.js', 'Redux', 'REST API', 'Bootstrap'],
        description:
            'A healthcare operations platform for managing patients, clients, doctors and audit staff. ' +
            'I built the frontend modules for patient records and disease tracking, medical-camp scheduling, ' +
            'doctor assignment and adding patients to camps, with role-based dashboards and validated forms.',
    },
    {
        name: 'Leadshyne',
        category: 'CRM / SaaS · Professional',
        link: '',
        tech: ['React.js', 'JavaScript', 'REST API', 'Charts'],
        description:
            'A CRM suite where admins add users, assign leads and tasks, and manage attendance and leave. ' +
            'I developed the lead pipeline, task assignment, product catalogue with configurable tax rates ' +
            'and the reporting screens used to track sales operations.',
    },
    {
        name: 'Hillberg',
        category: 'B2B E-Commerce · Professional',
        link: '',
        tech: ['React.js', 'Redux', 'REST API'],
        description:
            'A B2B ordering catalogue where admins manage products, product types, retailers and sales staff. ' +
            'Retailers and sales reps place orders in-app while admins track every order end to end. ' +
            'I built the catalogue, ordering flow and order-tracking dashboard.',
    },
    {
        name: 'Neosim',
        category: 'Medical Products · Website',
        link: '',
        tech: ['HTML', 'CSS', 'JavaScript', 'Responsive'],
        description:
            'A medical-supplies website presenting a product range with detailed specifications so that ' +
            'healthcare professionals and individual buyers can compare and choose products easily. ' +
            'Focused on clean navigation and a fully responsive layout.',
    },
    {
        name: 'Maverick Solution',
        category: 'Business Website',
        link: '',
        tech: ['HTML', 'CSS', 'Bootstrap', 'JavaScript'],
        description:
            'A company website showcasing medical supplies, software products and printing services. ' +
            'Built as a fast static site with Bootstrap, structured product pages and a responsive, ' +
            'SEO-friendly layout.',
    },
    {
        name: 'ImageCraft',
        category: 'Image Toolkit · Personal Project',
        link: 'https://image-toolkit-pi.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'Web Workers', 'Canvas API', 'PWA'],
        description:
            'A private, in-browser image toolkit: batch compress, resize, crop, convert (WebP, AVIF, JPEG, PNG), ' +
            'edit, watermark and annotate images, plus a favicon generator, colour palette picker, EXIF viewer ' +
            'and remover, and Base64 converter. Images never leave the device — processing runs in Web Workers ' +
            'with OffscreenCanvas, and it installs as an offline-ready app with light and dark themes.',
    },
    {
        name: 'ResumeCraft',
        category: 'Resume Builder · Personal Project',
        link: 'https://resume-builder-beta-tawny.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'Tailwind CSS', 'Vitest'],
        description:
            'A free, privacy-first resume builder with a live A4 preview and seven templates, including ' +
            'Oxford and Harvard styles. Reorder sections by drag and drop, download an ATS-friendly PDF and ' +
            'share a read-only link that carries the resume inside the URL itself — no backend, database ' +
            'or sign-up, with autosave in the browser.',
    },
    {
        name: 'PriceDekho',
        category: 'Price Comparison · Personal Project',
        link: 'https://pricedekho-drab.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'Tailwind CSS', 'Supabase', 'Turborepo'],
        description:
            'A price comparison platform for Indian online stores that compares the exact same product variant ' +
            'across stores, with price history and clear source and freshness labels on every price. ' +
            'Built as a TypeScript monorepo with a pluggable price-provider layer, SEO and social share cards. ' +
            'The live demo runs on clearly labelled dummy data — no real store prices yet.',
    },
    {
        name: 'Shopora',
        category: 'E-Commerce Store · Personal Project',
        link: 'https://fakestore-2s8h.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'Tailwind CSS', 'REST API', 'Vitest'],
        description:
            'An online store built on the Fake Store API. Filter by category and price, search, sort and ' +
            'share any filtered view through its URL. Includes product pages with related items, a wishlist, ' +
            'a cart with a free-shipping meter, validated checkout and a demo sign-in that fills in the ' +
            'saved address. Every product page is pre-rendered, and it supports light and dark mode.',
    },
    {
        name: 'YouTube Clone',
        category: 'Video Streaming · Personal Project',
        link: 'https://youtubexaj.netlify.app/',
        tech: ['React.js', 'Redux', 'React Router', 'Netlify Functions', 'YouTube Data API'],
        description:
            'A YouTube-style video app with a home feed, search, watch page with comments and related videos, ' +
            'channel pages and playlists. API calls go through a Netlify serverless function, so the ' +
            'YouTube API key never reaches the browser.',
    },
    {
        name: 'Live TV',
        category: 'IPTV Player · Personal Project',
        link: 'https://live-tvxaj.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'hls.js', 'Vercel Functions', 'PWA'],
        description:
            'A live TV player for the web: paste any M3U playlist or stream URL and watch free ' +
            'channels on a phone, laptop or TV. Checks which channels are online, shows a now-and-next program ' +
            'guide, and has TV-style channel numbers with a remote-friendly grid. Also includes ' +
            'picture-in-picture, quality and audio pickers, and an ambient glow. A serverless proxy unblocks ' +
            'streams the browser would refuse, and it installs as an app.',
    },
    {
        name: 'Live Radio',
        category: 'Internet Radio · Personal Project',
        link: 'https://cloudradio.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'hls.js', 'Media Session API', 'PWA'],
        description:
            'Thousands of live radio stations from around the world, free in the browser. Search by name, ' +
            'filter by genre and pick a country from a searchable list that starts on your own country. ' +
            'A full-screen player with retro radio and turntable skins changes station with a swipe, drag or ' +
            'arrow key, and works with lock-screen controls. Share any station as a link with its own preview ' +
            'card; favorites, recent stations and filters are remembered, and it installs as an app.',
    },
    {
        name: 'SnapSplit',
        category: 'Bill Splitter · Personal Project',
        link: 'https://snap-split-exp.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'tesseract.js (OCR)', 'Web Workers', 'PWA'],
        description:
            'Photograph a restaurant bill and SnapSplit reads the items, GST and service charge right on the ' +
            'phone, with no server or AI subscription. Tap who had each dish and it splits everything to the ' +
            'paisa, with tax shared by what each person ordered. Everyone gets a UPI QR code for their exact ' +
            'share, and the whole bill travels inside a WhatsApp link, so nothing is uploaded. Works offline ' +
            'and installs as an app.',
    },
    {
        name: 'Kharcha',
        category: 'Expense Tracker · Personal Project',
        link: 'https://kharcha-khata-book.vercel.app/',
        tech: ['Next.js', 'TypeScript', 'Tailwind CSS', 'Vitest', 'PWA'],
        description:
            'A private expense tracker: add expenses for any date, tag events like a wedding or New Year, and see ' +
            'what you spend each week, month and year with charts, a calendar heatmap, budgets and plain-language ' +
            'insights. Paste a bank SMS to fill in an expense, set monthly repeats for rent and EMIs, and export to ' +
            'CSV. Everything stays on the device and it works offline.',
    },
    {
        name: 'AppBucket',
        category: 'Mini Apps Suite · Personal Project',
        link: 'https://appsbucket.netlify.app',
        tech: ['Angular 22', 'TypeScript', 'Signals', 'Vitest'],
        description:
            'Thirteen handy mini apps in one themeable Angular app: weather, tasks, a Pomodoro timer, ' +
            'calculator, world clocks, password generator, a mood journal, a live 3D globe with the ISS ' +
            'and small games. Adds a Ctrl+K command palette, 23 unlockable achievements and an animated ' +
            'backdrop that matches the live weather. Built with standalone components, signals and lazy routes.',
    },
    {
        name: 'Contact QR',
        category: 'QR Card Maker · Personal Project',
        link: 'https://appsbucket.netlify.app/contact-qr',
        tech: ['Angular', 'TypeScript', 'Canvas API', 'QR Codes'],
        description:
            'Design printable "scan to contact owner" QR cards for a front door, vehicle, lost item or ' +
            'business. A scan can call, open WhatsApp, send an email, open a link or save a contact card. ' +
            'Pick a template, colour and QR style, see a live preview and export a print-ready PDF or PNG.',
    },
    {
        name: 'Browser Games',
        category: 'Games · Personal Project',
        link: '/games',
        tech: ['React.js', 'Next.js', 'Canvas', 'Touch Controls'],
        description:
            'Eleven small games built right into this portfolio: Tic Tac Toe, Memory Match, Bug Smash, ' +
            'Code Snake, Speed Typer, Pattern Recall, Reaction Time, Number Slide, Dev Quiz, Word Unscramble ' +
            'and Tech Merge. Each one works with a keyboard, mouse or touch screen.',
    },
];
