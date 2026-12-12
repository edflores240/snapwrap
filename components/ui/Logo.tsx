interface LogoProps {
    /** Rendered size in px (the mark is a square) */
    size?: number;
    className?: string;
    /** Kept for existing callers; an inline SVG needs no preloading */
    priority?: boolean;
}

/** The SnapWrap mark: a photo strip, the last frame just snapped. */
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
            <rect x="20" y="8" width="24" height="48" rx="5" stroke="#F4F2EC" strokeWidth="2.5" />
            <rect x="25" y="13" width="14" height="9" rx="2" stroke="#F4F2EC" strokeWidth="2" />
            <rect x="25" y="25.5" width="14" height="9" rx="2" stroke="#F4F2EC" strokeWidth="2" />
            <rect x="25" y="38" width="14" height="9" rx="2" fill="#D4FF3A" />
        </svg>
    );
}
