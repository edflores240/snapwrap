'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Minus, Plus, Printer, X } from 'lucide-react';
import {
    DEFAULT_PRINT_SETUP, PAPER_LABELS, PAPER_SIZES, PER_SHEET_OPTIONS,
    cellImageCss, paginate, planSheet, printPages, readPrintSetup, type PrintSetup,
} from '@/lib/print-sheet';
import s from './print-studio.module.css';
import Select from '@/components/ui/Select';
import PrintIndicator from '@/components/booth/PrintIndicator';

interface Photo { id: string; url: string }

interface Props {
    /** Ticked when the studio opens */
    selectedPhotos: Photo[];
    /** Everything that can be ticked */
    allPhotos: Photo[];
    /** The design's own print settings, used as the starting point */
    setup?: PrintSetup;
    themeColor: string;
    onClose: () => void;
}

const MAIN_PAPERS = [{ name: '102mm x 152mm', label: '4×6' }, { name: '127mm x 178mm', label: '5×7' }, { name: 'A4', label: 'A4' }];
const BORDERS = [{ label: 'None', mm: 0 }, { label: 'Thin', mm: 4 }, { label: 'Wide', mm: 10 }];

/** The same CSS the printed page uses, as a React style object */
const toStyle = (css: string) => Object.fromEntries(css.split(';').map(rule => {
    const [key, value] = rule.split(':');
    return [key.replace(/-(\w)/g, (_, c) => c.toUpperCase()), value];
})) as React.CSSProperties;

/** Admin palettes can be near-black, which would vanish on this dark screen */
const readable = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return /^#[0-9a-f]{6}$/i.test(hex) && r * 0.299 + g * 0.587 + b * 0.114 > 70 && r * 0.299 + g * 0.587 + b * 0.114 < 200;
};

const paperLabel = (name: string) => name === 'Custom' ? 'Custom' : PAPER_LABELS[name]?.split(' (')[0].replace(' in', '') ?? name;

/** Choose photos, paper and how many per page; the pages arrange themselves */
export default function PrintStudio({ selectedPhotos, allPhotos, setup: designSetup = DEFAULT_PRINT_SETUP, themeColor, onClose }: Props) {
    const photos = useMemo(
        () => [...allPhotos, ...selectedPhotos.filter(p => !allPhotos.some(a => a.id === p.id))],
        [allPhotos, selectedPhotos],
    );
    const [printError, setPrintError] = useState<string | null>(null);
    // A desktop print takes seconds: no second job until this one is done
    const [printing, setPrinting] = useState(false);
    const [ticked, setTicked] = useState(() => new Set(selectedPhotos.map(p => p.id)));
    const [setup, setSetup] = useState(() => readPrintSetup(designSetup));
    const [custom, setCustom] = useState({ width: String(setup.paper.width), height: String(setup.paper.height) });
    const [copies, setCopies] = useState(1);
    const [page, setPage] = useState(0);
    const [more, setMore] = useState(false);
    /** Width / height of each photo, once known; 0 = it wouldn't load */
    const [aspects, setAspects] = useState<Record<string, number>>({});

    const chosen = useMemo(() => photos.filter(p => ticked.has(p.id)).map(p => p.url), [photos, ticked]);

    useEffect(() => {
        for (const url of chosen) {
            if (aspects[url] !== undefined) continue;
            const img = new Image();
            img.onload = () => setAspects(prev => ({ ...prev, [url]: img.naturalWidth / img.naturalHeight || 0 }));
            img.onerror = () => setAspects(prev => ({ ...prev, [url]: 0 }));
            img.src = url;
        }
    }, [chosen, aspects]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const loading = chosen.some(url => aspects[url] === undefined);
    const broken = chosen.filter(url => aspects[url] === 0).length;
    const printable = chosen.filter(url => aspects[url] > 0);
    const first = aspects[printable[0]] || 2 / 3;
    const plan = planSheet(first, 1, setup);
    const pages = paginate(printable, copies, plan.cells.length);
    const at = Math.min(page, Math.max(0, pages.length - 1));
    const paperName = setup.paper.name === 'Custom' ? `${setup.paper.width}×${setup.paper.height} mm` : paperLabel(setup.paper.name);
    const otherPaper = !MAIN_PAPERS.some(p => p.name === setup.paper.name);
    const single = photos.length <= 1;

    const choosePaper = (name: string) => {
        const paper = PAPER_SIZES.find(p => p.name === name);
        if (!paper) return;
        setSetup(prev => readPrintSetup({ ...prev, paper }));
        setCustom({ width: String(paper.width), height: String(paper.height) });
        setPage(0);
    };
    const setCustomSide = (side: 'width' | 'height', text: string) => {
        const next = { ...custom, [side]: text };
        setCustom(next);
        const width = Number(next.width), height = Number(next.height);
        // Wait for a whole, sensible number before redrawing the page
        if (width >= 30 && width <= 600 && height >= 30 && height <= 600) {
            setSetup(prev => ({ ...prev, paper: { name: 'Custom', width, height, landscape: width > height || undefined } }));
        }
    };
    const patch = (change: Partial<PrintSetup>) => { setSetup(prev => ({ ...prev, ...change })); setPage(0); };
    const toggle = (id: string) => setTicked(prev => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
    });

    return (
        <div role="dialog" aria-label="Print photos" className={s.studio} data-single={single || undefined} style={{ ['--accent' as string]: readable(themeColor) ? themeColor : '#6366f1' }}>
            <header className={s.bar}>
                <h2>{single ? 'Print' : 'Print photos'}</h2>
                <button type="button" className={s.close} onClick={onClose} aria-label="Close"><X size={20} /></button>
            </header>

            {!single && (
                <aside className={s.photos}>
                    <p className={s.label}>
                        Photos · {ticked.size} selected
                        <button type="button" onClick={() => setTicked(new Set(ticked.size === photos.length ? [] : photos.map(p => p.id)))}>
                            {ticked.size === photos.length ? 'Clear' : 'Select all'}
                        </button>
                    </p>
                    <div className={s.thumbs}>
                        {photos.map((p, i) => (
                            <button type="button" key={p.id} aria-pressed={ticked.has(p.id)} aria-label={`Photo ${i + 1}`} onClick={() => toggle(p.id)}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={p.url} alt="" loading="lazy" />
                            </button>
                        ))}
                    </div>
                </aside>
            )}

            <main className={s.stage}>
                <div className={s.fit}>
                    {pages.length > 0 ? (
                        <div className={s.page} data-testid="print-page" style={{ aspectRatio: `${plan.width} / ${plan.height}`, width: `min(100cqw, calc(100cqh * ${plan.width / plan.height}))` }}>
                            {pages[at].map((url, i) => {
                                const c = plan.cells[i];
                                return (
                                    <div key={i} className={plan.cells.length > 1 ? s.cut : undefined} style={{ position: 'absolute', overflow: 'hidden', left: `${c.x / plan.width * 100}%`, top: `${c.y / plan.height * 100}%`, width: `${c.w / plan.width * 100}%`, height: `${c.h / plan.height * 100}%` }}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={url} alt="" style={toStyle(cellImageCss(c, aspects[url], setup.fit))} />
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <p className={s.empty}>{loading ? 'Getting your photos ready…' : broken ? 'Those photos couldn’t be loaded.' : 'Tap a photo to add it.'}</p>
                    )}
                </div>
                {pages.length > 1 && (
                    <div className={s.pager}>
                        <button type="button" onClick={() => setPage(at - 1)} disabled={at === 0} aria-label="Previous page"><ChevronLeft size={18} /></button>
                        <span>Page {at + 1} of {pages.length}</span>
                        <button type="button" onClick={() => setPage(at + 1)} disabled={at === pages.length - 1} aria-label="Next page"><ChevronRight size={18} /></button>
                    </div>
                )}
            </main>

            <section className={s.panel}>
                <div className={s.options}>
                    <div>
                        <p className={s.label}>Paper {designSetup.paper.name === setup.paper.name && <span>From your design</span>}</p>
                        <div className={s.seg}>
                            {MAIN_PAPERS.map(p => <button type="button" key={p.name} aria-pressed={setup.paper.name === p.name} onClick={() => choosePaper(p.name)}>{p.label}</button>)}
                            <Select aria-label="More paper sizes" data-on={otherPaper || undefined} value={otherPaper ? setup.paper.name : ''} onChange={e => choosePaper(e.target.value)}>
                                <option value="" disabled>More sizes</option>
                                {PAPER_SIZES.filter(p => !MAIN_PAPERS.some(m => m.name === p.name)).map(p => <option key={p.name} value={p.name}>{paperLabel(p.name)}</option>)}
                            </Select>
                        </div>
                        {setup.paper.name === 'Custom' && (
                            <div className={s.custom}>
                                <label>Width <input type="number" inputMode="numeric" min={30} max={600} value={custom.width} onChange={e => setCustomSide('width', e.target.value)} /> mm</label>
                                <label>Height <input type="number" inputMode="numeric" min={30} max={600} value={custom.height} onChange={e => setCustomSide('height', e.target.value)} /> mm</label>
                            </div>
                        )}
                    </div>
                    <div>
                        <p className={s.label}>Photos per page</p>
                        <div className={s.seg}>
                            {PER_SHEET_OPTIONS.map(n => <button type="button" key={n} aria-pressed={setup.perSheet === n} onClick={() => patch({ perSheet: n })}>{n}</button>)}
                        </div>
                    </div>
                    <div className={s.extra} data-open={more || undefined}>
                        <div>
                            <p className={s.label}>How each photo sits</p>
                            <div className={s.seg}>
                                <button type="button" aria-pressed={setup.fit === 'fit'} onClick={() => patch({ fit: 'fit' })}>Whole photo</button>
                                <button type="button" aria-pressed={setup.fit === 'fill'} onClick={() => patch({ fit: 'fill' })}>Fill the space</button>
                            </div>
                        </div>
                        <div>
                            <p className={s.label}>White border</p>
                            <div className={s.seg}>
                                {BORDERS.map(b => <button type="button" key={b.label} aria-pressed={(setup.margin === 0 ? 0 : setup.margin <= 6 ? 4 : 10) === b.mm} onClick={() => patch({ margin: b.mm })}>{b.label}</button>)}
                            </div>
                        </div>
                        <div>
                            <p className={s.label}>{printable.length > 1 ? 'Copies of each photo' : 'Copies'}</p>
                            <div className={s.stepper}>
                                <button type="button" onClick={() => setCopies(c => Math.max(1, c - 1))} aria-label="Fewer copies"><Minus size={16} /></button>
                                <output>{copies}</output>
                                <button type="button" onClick={() => setCopies(c => Math.min(20, c + 1))} aria-label="More copies"><Plus size={16} /></button>
                            </div>
                        </div>
                    </div>
                </div>

                <div className={s.foot}>
                    <p>
                        {pages.length > 0 && `${pages.length} page${pages.length === 1 ? '' : 's'} of ${paperName} paper`}
                        {broken > 0 && ` · ${broken} photo${broken === 1 ? '' : 's'} couldn’t be loaded`}
                    </p>
                    <button type="button" className={s.print} disabled={loading || pages.length === 0 || printing} onClick={() => { setPrintError(null); setPrinting(true); void printPages(pages, plan, setup.fit, aspects).then(r => { setPrinting(false); if (!r.ok) setPrintError(r.message); }); }}>
                        {printing ? <Loader2 size={18} className="animate-spin" /> : <Printer size={18} />} {printing ? 'Sending…' : pages.length > 1 ? `Print ${pages.length} pages` : 'Print'}
                    </button>
                    {printError && <p role="alert" style={{ color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>{printError}</p>}
                    <button type="button" className={s.more} onClick={() => setMore(m => !m)} aria-expanded={more}>
                        {more ? 'Fewer options' : 'More options: fit, border, copies'}
                    </button>
                </div>
            </section>
            <PrintIndicator />
        </div>
    );
}
