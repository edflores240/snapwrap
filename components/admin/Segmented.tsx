'use client';

import React from 'react';

interface Props<T extends string> {
    label: string;
    value: T;
    options: { value: T; label: string }[];
    onChange: (value: T) => void;
}

/** Small pill-style choice picker used in the admin settings panels. */
export default function Segmented<T extends string>({ label, value, options, onChange }: Props<T>) {
    return (
        <div className="space-y-2">
            <span className="block text-sm font-semibold text-neutral-600">{label}</span>
            <div className="flex flex-wrap gap-1 p-1 bg-[#FAF8F5] border border-[#ECE8DF] rounded-xl">
                {options.map(o => (
                    <button
                        key={o.value}
                        type="button"
                        onClick={() => onChange(o.value)}
                        className={`flex-1 min-h-10 px-3 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${
                            value === o.value ? 'bg-[#2A2724] text-white shadow-sm' : 'text-neutral-500 hover:text-[#2A2724]'
                        }`}
                    >
                        {o.label}
                    </button>
                ))}
            </div>
        </div>
    );
}
