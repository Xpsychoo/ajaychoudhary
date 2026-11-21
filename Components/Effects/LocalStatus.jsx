import React, { useEffect, useState } from 'react';

const TIME_ZONE = 'Asia/Kolkata';

// [from hour (inclusive), what I'm probably doing]
const ACTIVITIES = [
    [0, 'probably asleep 🌙'],
    [7, 'having chai ☕'],
    [9, 'probably coding 💻'],
    [13, 'lunch break 🍛'],
    [14, 'shipping features 🚀'],
    [19, 'probably gaming 🎮'],
    [22, 'late-night debugging 🐛'],
];

const read = () => {
    const now = new Date();
    const time = now.toLocaleTimeString('en-US', { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' });
    const hour = Number(now.toLocaleString('en-US', { timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23' }));
    const activity = ACTIVITIES.filter(([from]) => hour >= from).pop()[1];
    return { time, activity, asleep: hour < 7 };
};

/** "Noida · 3:42 PM — probably coding 💻", in India time, refreshed every 30s. */
const LocalStatus = () => {
    // rendered only after mount: the server's clock and time zone would not match the visitor's render
    const [status, setStatus] = useState(null);

    useEffect(() => {
        setStatus(read());
        const timer = setInterval(() => setStatus(read()), 30000);
        return () => clearInterval(timer);
    }, []);

    return (
        <div className={`localStatus ${status ? 'ready' : ''} ${status?.asleep ? 'asleep' : ''}`}>
            <span className="pulse" aria-hidden="true" />
            {status ? (
                <span>
                    Noida · <b>{status.time}</b> <span className="sep">—</span> {status.activity}
                </span>
            ) : (
                <span>Noida, India</span>
            )}
        </div>
    );
};

export default LocalStatus;
