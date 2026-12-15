export interface LoaderProps {
    className?: string;
    /** What is happening, shown next to the spinner and read by screen readers. */
    label?: string;
    /** 0–1 to show a progress bar under the label; leave out for an open-ended wait. */
    progress?: number;
    size?: 'sm' | 'md' | 'lg';
    /** Centre it in a block of its own (for a page or panel that is loading). */
    block?: boolean;
}

/** A spinner, with an optional label and progress bar. Respects reduced motion. */
export function Loader({ className, label, progress, size = 'md', block = false }: LoaderProps) {
    const pct = progress === undefined ? undefined : Math.round(Math.min(1, Math.max(0, progress)) * 100);
    return (
        <div className={`uac-loader uac-loader--${size}${block ? ' uac-loader--block' : ''} ${className ?? ''}`.trim()} role="status" aria-live="polite">
            <span className="uac-loader__row">
                <span className="uac-loader__spinner" aria-hidden="true" />
                {label ? <span className="uac-loader__label">{label}</span> : <span className="uac-sr">Loading</span>}
                {pct !== undefined ? <span className="uac-loader__pct">{pct}%</span> : null}
            </span>
            {pct !== undefined ? (
                <span className="uac-progress uac-loader__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                    <span className="uac-progress__bar" style={{ width: `${Math.max(3, pct)}%` }} />
                </span>
            ) : null}
        </div>
    );
}
