export interface AgentConnectProps {
    className?: string;
    bridgeUrl?: string;
    /** The site the bridge must allow. Default: this page's origin. */
    origin?: string;
    /** The command shown to start the bridge. Default: `BRIDGE_COMMAND --allow-origin <origin>` (the latest bridge from GitHub). */
    command?: string;
    onConnected?: (agent: string) => void;
}
/**
 * Use the AI agent on the user's computer (OpenCode, Claude Code, Codex…): shows the command that
 * starts the bridge, takes the pairing code it prints, and lists the agents it offers.
 */
export declare function AgentConnect({ className, bridgeUrl, origin, command: customCommand, onConnected }: AgentConnectProps): import("react").JSX.Element;
