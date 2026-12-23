export interface ModelStatusProps {
    className?: string;
    /** Show the model, tier and backend once loaded (default true). */
    details?: boolean;
}
/** One line: the source, its status (with a progress bar while loading) and, once ready, the model. */
export declare function ModelStatus({ className, details }: ModelStatusProps): import("react").JSX.Element;
