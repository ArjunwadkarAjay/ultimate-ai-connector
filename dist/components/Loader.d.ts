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
export declare function Loader({ className, label, progress, size, block }: LoaderProps): import("react").JSX.Element;
