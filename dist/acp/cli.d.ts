import { NodeEngine, NodeEngineOptions } from '../NodeEngine.js';
import { createConnectorAgent, type AgentAccount } from './ConnectorAcpAgent.js';
export interface CliOptions {
    engine: NodeEngineOptions;
    /** `--account <p> --login|--logout`: sign in or out in the terminal, then exit. */
    accountAction?: 'login' | 'logout';
    systemPrompt?: string;
    title: string;
    /** Cloud sources: the starting reasoning effort and speed (clients can change them per session). */
    effort?: string;
    speed?: string;
}
export declare function parseCli(argv: string[], env?: Record<string, string | undefined>): CliOptions;
type ConnectorAgent = Awaited<ReturnType<typeof createConnectorAgent>>;
/** What runAgentCli talks to; the defaults are the real process (tests pass their own). */
export interface CliRuntime {
    createEngine?: (options: NodeEngineOptions) => NodeEngine;
    /** Serve the agent until the client disconnects. Default: ACP over stdin/stdout. */
    serve?: (agent: ConnectorAgent) => Promise<void>;
    log?: (message: string) => void;
    env?: Record<string, string | undefined>;
    exit?: (code: number) => never;
}
/** Run `ultimate-ai-connector-acp`: parse flags, start the engine, serve ACP on stdio until the client disconnects. */
export declare function runAgentCli(argv?: string[], runtime?: CliRuntime): Promise<void>;
/** The engine calls `--account` mode needs (a NodeEngine). */
export type AccountCliEngine = Pick<NodeEngine, 'initialize' | 'isSignedIn' | 'getAccount' | 'signIn' | 'signOut' | 'dispose'>;
/** `--account` mode: restore a saved sign-in now, and sign in or out when the client asks. */
export declare function accountHooks(engine: AccountCliEngine, providerName: string, log: (message: string) => void): Promise<AgentAccount>;
/** Sign in or out in the terminal (`--login` / `--logout`). */
export declare function runAccountAction(engine: AccountCliEngine, action: 'login' | 'logout', providerName: string, say?: (message: string) => void): Promise<void>;
export {};
