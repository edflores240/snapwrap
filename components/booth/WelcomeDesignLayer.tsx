'use client';

import { useEffect, useRef, useState } from 'react';
import TemplatePreview from '@/components/templates/TemplatePreview';
import type { TemplateConfig } from '@/components/templates/TemplateDesigner';

/**
 * A host's welcome design drawn behind the booth's welcome screen. It is as wide as the screen and centred,
 * so a wide screen trims a little off the top and bottom, and a tall one (a phone) shows the whole design
 * with the design's own background colour around it. Nothing is cut off the sides.
 */
export default function WelcomeDesignLayer({ design }: { design: TemplateConfig }) {
    const box = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const fit = () => setWidth(el.clientWidth);
        fit();
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    return (
        <div ref={box} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: design.background }}>
            {width > 0 && (
                <div className="absolute left-1/2 top-1/2" style={{ transform: 'translate(-50%, -50%)' }}>
                    <TemplatePreview template={design} width={width} showLabels={false} />
                </div>
            )}
        </div>
    );
}
