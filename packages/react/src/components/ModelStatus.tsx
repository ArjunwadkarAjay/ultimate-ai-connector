import { describeSource } from '@ultimate-ai-connector/core';
import { useLabels } from '../context.js';
import { useAIState } from '../hooks.js';

export interface ModelStatusProps {
    className?: string;
    /** Show the model, tier and backend once loaded (default true). */
    details?: boolean;
}

/** One line: the source, its status (with a progress bar while loading) and, once ready, the model. */
export function ModelStatus({ className, details = true }: ModelStatusProps) {
    const labels = useLabels();
    const state = useAIState();
    const percent = state.progress ? Math.round(state.progress.progress * 100) : undefined;
    const config = state.config;
    const who = state.account?.email ?? state.account?.name;
    return (
        <div className={`uac-status uac-status--${state.status} ${className ?? ''}`.trim()} role="status" aria-live="polite">
            <span className="uac-status__dot" aria-hidden="true" />
            <span className="uac-status__source">{describeSource(state.source)}{who ? ` · ${who}` : ''}</span>
            <span className="uac-status__text">{labels[state.status]}</span>
            {state.status === 'loading' && percent !== undefined ? (
                <span className="uac-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} title={state.progress?.text}>
                    <span className="uac-progress__bar" style={{ width: `${percent}%` }} />
                </span>
            ) : null}
            {details && state.status === 'ready' && config ? (
                <span className="uac-muted">{config.model.name}{config.model.size !== 'remote' ? ` · ${config.tierName} · ${config.engine}` : ''}</span>
            ) : null}
            {state.error && state.status !== 'ready' ? <span className="uac-error">{state.error.message}</span> : null}
        </div>
    );
}
