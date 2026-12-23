export interface BridgeCliOptions {
    allowOrigins: string[];
    port: number;
    agents?: string[];
    workspace?: string;
    allowMcpServers: boolean;
    pairingCode?: string;
}
export declare function parseBridgeCli(argv: string[]): BridgeCliOptions | 'help';
/**
 * `login <provider>` / `logout <provider>`: sign in or out of an account that runs on this computer
 * (ChatGPT), in the terminal. Web pages can also ask for the sign-in through the bridge.
 */
export declare function runAccountCommand(action: 'login' | 'logout', provider: string | undefined, run?: (command: string, args: string[]) => Promise<number>): Promise<number>;
/** Run a command with this terminal attached; resolves with its exit code. */
export declare function runInherited(command: string, args: string[]): Promise<number>;
export declare function runBridgeCli(argv?: string[], print?: (line: string) => void): Promise<() => Promise<void>>;
