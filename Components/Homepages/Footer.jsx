import React from 'react';
import Link from 'next/link';
import { socialLinks, SUPPORT_URL } from '@/data/site';

const Footer = () => (
    <footer className="footer">
        <div className="social-links">
            {socialLinks.map(({ name, href, Icon }) => (
                <div key={name} className="social-icon" title={name} data-magnetic="0.4">
                    <Link href={href} target="_blank" rel="noopener noreferrer" aria-label={name}>
                        <Icon />
                    </Link>
                </div>
            ))}
            <a className="chai-btn" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" data-magnetic="0.2">
                <span aria-hidden="true">☕</span> Buy me a chai
            </a>
        </div>
    </footer>
);

export default Footer;
