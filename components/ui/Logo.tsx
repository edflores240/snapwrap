interface LogoProps {
    /** Rendered size in px (the mark is a square) */
    size?: number;
    className?: string;
    /** Kept for existing callers; an inline SVG needs no preloading */
    priority?: boolean;
}

/** The SnapWrap mark: an S whose dot is a freshly printed photo. */
export default function Logo({ size = 32, className = '' }: LogoProps) {
    return (
        <svg
            role="img"
            aria-label="SnapWrap"
            viewBox="0 0 64 64"
            width={size}
            height={size}
            fill="none"
            className={`shrink-0 ${className}`}
        >
            <rect width="64" height="64" rx="15" fill="#0B0B0C" />
            <path d="M45 19.5C43 15.5 38.5 13 32.5 13C25 13 19.5 17 19.5 22.5C19.5 34 44.5 29.5 44.5 41.5C44.5 47 39 51 31.5 51C25.5 51 21 48.5 19 44.5" stroke="#F4F2EC" strokeWidth="8" strokeLinecap="round" />
            {/* The dot is a tiny print dropping out of the booth */}
            <g transform="rotate(14 48.5 49)">
                <rect x="43" y="43" width="11" height="13" rx="1.8" fill="#D4FF3A" stroke="#0B0B0C" strokeWidth="3.5" paintOrder="stroke" />
                <rect x="45" y="45" width="7" height="6.5" rx="0.6" fill="#0B0B0C" />
            </g>
        </svg>
    );
}
