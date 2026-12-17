const TABS = [['accounts', 'Accounts'], ['promos', 'Promo codes'], ['referrals', 'Referrals'], ['activity', 'Activity']] as const;
export type Tab = typeof TABS[number][0];

export default function Tabs({ value, onChange }: { value: Tab; onChange: (v: Tab) => void }) {
    return (
        <div role="tablist" className="flex max-w-full gap-1 self-start overflow-x-auto whitespace-nowrap rounded-full border border-[var(--sw-line)] bg-[var(--sw-surface)] p-1">
            {TABS.map(([key, label]) => (
                <button key={key} role="tab" aria-selected={value === key} onClick={() => onChange(key)}
                    className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${value === key ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]' : 'text-[var(--sw-muted)]'}`}>
                    {label}
                </button>
            ))}
        </div>
    );
}
