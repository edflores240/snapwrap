import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'ghost';
    size?: 'sm' | 'md' | 'lg';
    children: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
    variant = 'primary',
    size = 'md',
    className = '',
    children,
    disabled,
    ...props
}) => {
    const baseStyles = 'font-medium rounded-xl transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed';

    // Colors come from the admin theme tokens (light and dark); outside the admin they fall back to plain ink on white
    const variants = {
        primary: 'bg-[var(--sw-primary,#0B0B0C)] text-[var(--sw-primary-ink,#ffffff)] hover:opacity-90 shadow-sm focus:ring-[var(--sw-ink,#0B0B0C)]',
        secondary: 'bg-[var(--sw-surface,#ffffff)] border border-[var(--sw-line2,#cfcec5)] text-[var(--sw-ink,#0B0B0C)] hover:bg-[var(--sw-surface2,#eeeee8)] shadow-sm focus:ring-[var(--sw-ink,#0B0B0C)]',
        ghost: 'bg-transparent text-[var(--sw-ink,#0B0B0C)] hover:bg-[var(--sw-surface2,#eeeee8)] border border-transparent hover:border-[var(--sw-line,#e3e2db)] focus:ring-[var(--sw-ink,#0B0B0C)]'
    };

    const sizes = {
        sm: 'px-3 py-1.5 text-sm',
        md: 'px-4 py-2.5 text-base',
        lg: 'px-6 py-3 text-lg'
    };

    return (
        <button
            className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
            disabled={disabled}
            {...props}
        >
            {children}
        </button>
    );
};
