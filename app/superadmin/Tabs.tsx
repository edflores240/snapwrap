const TABS = [['accounts', 'Accounts'], ['activity', 'Activity']] as const;

export default function Tabs({ value, onChange }: { value: 'accounts' | 'activity'; onChange: (v: 'accounts' | 'activity') => void }) {
    return (
        <div role="tablist" className="flex gap-1 self-start rounded-full border border-[var(--sw-line)] bg-[var(--sw-surface)] p-1">
            {TABS.map(([key, label]) => (
                <button key={key} role="tab" aria-selected={value === key} onClick={() => onChange(key)}
                    className={`h-10 rounded-full px-5 text-sm font-semibold ${value === key ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)]' : 'text-[var(--sw-muted)]'}`}>
                    {label}
                </button>
            ))}
        </div>
    );
}
