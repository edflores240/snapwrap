'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

/**
 * A drop-in replacement for the browser's <select>: same <option> children and the same
 * `onChange={e => e.target.value}` shape, but a styled list that looks the same on every device.
 * On a phone the list opens as a sheet from the bottom, with big tap targets; elsewhere it drops under the field.
 */

type ChangeLike = { target: { value: string } };

export interface SelectProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'value' | 'children'> {
    value: string | number;
    onChange: (e: ChangeLike) => void;
    children: React.ReactNode;
    /** Shown when no option matches the value */
    placeholder?: string;
}

interface Opt { value: string; label: React.ReactNode; text: string; disabled: boolean }

function readOptions(children: React.ReactNode): Opt[] {
    const out: Opt[] = [];
    const walk = (nodes: React.ReactNode) => {
        React.Children.forEach(nodes, (child) => {
            if (!React.isValidElement(child)) return;
            const el = child as React.ReactElement<{ value?: string | number; disabled?: boolean; children?: React.ReactNode }>;
            if (el.type === React.Fragment) { walk(el.props.children); return; }
            if (el.type !== 'option') return;
            const label = el.props.children;
            const text = React.Children.toArray(label).join('');
            out.push({ value: String(el.props.value ?? text), label, text, disabled: !!el.props.disabled });
        });
    };
    walk(children);
    return out;
}

const SHEET_QUERY = '(max-width: 639px)';

export default function Select({ value, onChange, children, placeholder, className = '', disabled, onKeyDown, ...rest }: SelectProps) {
    const options = useMemo(() => readOptions(children), [children]);
    const current = options.findIndex(o => o.value === String(value));
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const [sheet, setSheet] = useState(false);
    const [box, setBox] = useState<{ left: number; top?: number; bottom?: number; width: number; maxH: number } | null>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const list = useRef<HTMLUListElement>(null);
    const typed = useRef({ text: '', at: 0 });
    const listId = useId();

    const place = useCallback(() => {
        const el = trigger.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const below = window.innerHeight - r.bottom - 12;
        const above = r.top - 12;
        const flip = below < 200 && above > below;
        const maxH = Math.max(140, Math.min(320, flip ? above : below));
        const width = Math.max(r.width, 180);
        const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
        setBox(flip ? { left, bottom: window.innerHeight - r.top + 6, width, maxH } : { left, top: r.bottom + 6, width, maxH });
    }, []);

    const openList = () => {
        if (disabled) return;
        setSheet(window.matchMedia(SHEET_QUERY).matches);
        setActive(current >= 0 ? current : options.findIndex(o => !o.disabled));
        place();
        setOpen(true);
    };

    const close = useCallback((refocus = true) => {
        setOpen(false);
        if (refocus) trigger.current?.focus();
    }, []);

    const choose = (i: number) => {
        const o = options[i];
        if (!o || o.disabled) return;
        if (i !== current) onChange({ target: { value: o.value } });
        close();
    };

    // Close the list when something else is clicked or the page moves
    useEffect(() => {
        if (!open) return;
        const down = (e: PointerEvent) => {
            const t = e.target as Node;
            if (trigger.current?.contains(t) || list.current?.closest('[data-select-layer]')?.contains(t)) return;
            close(false);
        };
        const move = (e: Event) => { if (!sheet && !(e.target instanceof Node && list.current?.contains(e.target))) close(false); };
        document.addEventListener('pointerdown', down, true);
        window.addEventListener('resize', move);
        window.addEventListener('scroll', move, true);
        return () => {
            document.removeEventListener('pointerdown', down, true);
            window.removeEventListener('resize', move);
            window.removeEventListener('scroll', move, true);
        };
    }, [open, sheet, close]);

    // A sheet covers the page, so the page behind it must not scroll
    useEffect(() => {
        if (!open || !sheet) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, [open, sheet]);

    useEffect(() => {
        if (open && active >= 0) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [open, active]);

    const step = (from: number, dir: 1 | -1) => {
        for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i].disabled) return i;
        return from;
    };

    const handleKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || disabled) return;
        if (!open) {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(); }
            return;
        }
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        else if (e.key === 'Tab') close(false);
        else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => step(a, 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => step(a, -1)); }
        else if (e.key === 'Home') { e.preventDefault(); setActive(step(-1, 1)); }
        else if (e.key === 'End') { e.preventDefault(); setActive(step(options.length, -1)); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
        else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
            // Typing a few letters jumps to the matching option
            const now = Date.now();
            typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
            const hit = options.findIndex(o => !o.disabled && o.text.toLowerCase().startsWith(typed.current.text));
            if (hit >= 0) setActive(hit);
        }
    };

    const shown = current >= 0 ? options[current] : null;
    const panel = (
        <ul
            ref={list}
            id={listId}
            role="listbox"
            aria-label={rest['aria-label']}
            className={sheet ? 'max-h-[60vh] overflow-y-auto overscroll-contain px-2 pb-3' : 'overflow-y-auto overscroll-contain p-1'}
            style={sheet ? undefined : { maxHeight: box?.maxH }}
        >
            {options.map((o, i) => {
                const selected = i === current;
                return (
                    <li
                        key={`${o.value}-${i}`}
                        id={`${listId}-${i}`}
                        data-i={i}
                        role="option"
                        aria-selected={selected}
                        aria-disabled={o.disabled || undefined}
                        onPointerEnter={() => !o.disabled && setActive(i)}
                        onClick={() => choose(i)}
                        className={`flex items-center justify-between gap-3 rounded-lg px-3 text-left text-[#2A2724] ${sheet ? 'min-h-12 text-base' : 'min-h-9 py-1.5 text-sm'} ${
                            o.disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'
                        } ${i === active && !o.disabled ? 'bg-[#F3EFE7]' : ''} ${selected ? 'font-semibold' : 'font-medium'}`}
                    >
                        <span className="min-w-0 flex-1">{o.label}</span>
                        {selected && <Check size={16} aria-hidden className="shrink-0" />}
                    </li>
                );
            })}
        </ul>
    );

    return (
        <>
            <button
                {...rest}
                ref={trigger}
                type="button"
                role="combobox"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
                disabled={disabled}
                onClick={() => (open ? close() : openList())}
                onKeyDown={handleKey}
                className={`inline-flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
            >
                <span className={`min-w-0 flex-1 truncate ${shown ? '' : 'opacity-60'}`}>{shown ? shown.label : placeholder ?? ''}</span>
                <ChevronDown size={14} aria-hidden className={`shrink-0 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && typeof document !== 'undefined' && createPortal(
                <div data-select-layer>
                    {sheet ? (
                        <div className="fixed inset-0 z-[1000] flex items-end bg-black/40" onClick={() => close()}>
                            <div className="w-full rounded-t-2xl bg-white pt-2 shadow-2xl" onClick={e => e.stopPropagation()}>
                                <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-neutral-300" aria-hidden />
                                {rest['aria-label'] && <div className="px-5 pb-2 text-xs font-semibold text-neutral-500">{rest['aria-label']}</div>}
                                {panel}
                            </div>
                        </div>
                    ) : box && (
                        <div
                            className="fixed z-[1000] overflow-hidden rounded-xl border border-[#ECE8DF] bg-white shadow-[0_12px_32px_rgba(42,39,36,0.18)]"
                            style={{ left: box.left, top: box.top, bottom: box.bottom, width: box.width }}
                        >
                            {panel}
                        </div>
                    )}
                </div>,
                document.body,
            )}
        </>
    );
}
