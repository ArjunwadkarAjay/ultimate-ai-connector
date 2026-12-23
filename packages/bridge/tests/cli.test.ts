import { describe, expect, it } from 'vitest';
import { newPairingCode, samePairingCode, FailureLimiter, hostAllowed, normaliseOrigin } from '../src/security.js';
import { parseBridgeCli, runAccountCommand, runBridgeCli, runInherited } from '../src/cli.js';

describe('bridge command line', () => {
    it('needs an allowed site and validates options', () => {
        expect(parseBridgeCli(['--allow-origin', 'https://App.example.com/', '--allow-origin', 'http://localhost:5173', '--port', '0', '--agents', 'opencode, claude', '--workspace', '/w', '--allow-mcp-servers', '--pairing-code', 'X'])).toEqual({
            allowOrigins: ['https://app.example.com', 'http://localhost:5173'], port: 0, agents: ['opencode', 'claude'], workspace: '/w', allowMcpServers: true, pairingCode: 'X',
        });
        expect(parseBridgeCli(['--help'])).toBe('help');
        expect(() => parseBridgeCli([])).toThrow('Pass --allow-origin');
        expect(() => parseBridgeCli(['--allow-origin'])).toThrow('--allow-origin needs a value');
        expect(() => parseBridgeCli(['--allow-origin', 'ftp://x'])).toThrow('is not a web origin');
        expect(() => parseBridgeCli(['--allow-origin', 'https://a.b', '--port', '99999'])).toThrow('--port must be 0-65535');
        expect(() => parseBridgeCli(['--allow-origin', 'https://a.b', '--verbose'])).toThrow('Unknown option --verbose');
    });

    it('prints how to connect, then stops cleanly', async () => {
        const lines: string[] = [];
        const stop = await runBridgeCli(['--allow-origin', 'https://app.example.com', '--port', '0', '--agents', 'nothing-installed', '--pairing-code', 'ABCD-EFGH'], line => lines.push(line));
        expect(lines[0]).toMatch(/No ACP agents found/);
        expect(lines).toContain('Pairing code: ABCD-EFGH');
        expect(lines).toContain('Or open: https://app.example.com/#ultimate-ai-connector-pair=ABCD-EFGH');
        expect(lines.find(l => l.startsWith('ultimate-ai-connector bridge on ws://127.0.0.1:'))).toBeTruthy();
        await stop();
        const help: string[] = [];
        await (await runBridgeCli(['--help'], line => help.push(line)))();
        expect(help[0]).toMatch(/^Usage: npx github:ArjunwadkarAjay\/ultimate-ai-connector#pkg\/bridge /);
    });
});

describe('bridge login / logout', () => {
    it('runs a command in this terminal and reports its exit code', async () => {
        expect(await runInherited(process.execPath, ['-e', 'process.exit(3)'])).toBe(3);
        await expect(runInherited('/nonexistent/command-uac', [])).rejects.toThrow();
    });

    it('`login` without a provider explains the usage', async () => {
        await expect(runBridgeCli(['logout'])).rejects.toThrow(/Usage: .* logout chatgpt/);
    });

    it('runs the account agent with --login or --logout', async () => {
        const runs: Array<{ command: string; args: string[] }> = [];
        const run = async (command: string, args: string[]) => {
            runs.push({ command, args });
            return 0;
        };
        expect(await runAccountCommand('login', 'chatgpt', run)).toBe(0);
        expect(await runAccountCommand('logout', 'chatgpt', run)).toBe(0);
        expect(runs.map(r => r.args.slice(-3))).toEqual([['--account', 'chatgpt', '--login'], ['--account', 'chatgpt', '--logout']]);
        expect(runs[0].command).toBe(process.execPath);
        await expect(runAccountCommand('login', undefined, run)).rejects.toThrow(/Usage: .* login chatgpt/);
        await expect(runAccountCommand('login', 'openrouter', run)).rejects.toThrow(/not an account that signs in on this computer/);
    });
});

describe('security helpers', () => {
    it('makes readable pairing codes and compares them safely', () => {
        const code = newPairingCode();
        expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
        expect(newPairingCode()).not.toBe(code);
        expect(samePairingCode(code.toLowerCase(), code)).toBe(true);
        expect(samePairingCode(' ' + code + ' ', code)).toBe(true);
        expect(samePairingCode('nope', code)).toBe(false);
        expect(samePairingCode(undefined, code)).toBe(false);
    });

    it('checks hosts and origins exactly', () => {
        expect(hostAllowed('127.0.0.1:7457', 7457)).toBe(true);
        expect(hostAllowed('LOCALHOST:7457', 7457)).toBe(true);
        expect(hostAllowed('evil.example:7457', 7457)).toBe(false);
        expect(hostAllowed('127.0.0.1:1', 7457)).toBe(false);
        expect(hostAllowed(undefined, 7457)).toBe(false);
        expect(normaliseOrigin('HTTPS://App.Example.com:443')).toBe('https://app.example.com');
    });

    it('locks for a while after repeated failures', () => {
        let now = 0;
        const limiter = new FailureLimiter(3, 1000, () => now);
        limiter.fail(); limiter.fail();
        expect(limiter.locked()).toBe(false);
        limiter.fail();
        expect(limiter.locked()).toBe(true);
        now = 1001;
        expect(limiter.locked()).toBe(false);
        limiter.fail(); limiter.succeed(); limiter.fail(); limiter.fail();
        expect(limiter.locked()).toBe(false);
    });
});
