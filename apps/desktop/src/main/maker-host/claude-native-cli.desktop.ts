/** Desktop adapters for the shared official CLI lifecycle. */
import { getReadyBinaryPath } from '../agent-binaries/index.js';
import { resolveDesktopOutboundProxy } from './outbound-proxy-resolver.js';
import { readClaudeCliStatusInWorker } from './claudeCliStatusWorkerClient.js';
import { parseClaudeCliLoginStatus } from '@cindy/maker-core';
// 本地定制:在桌面装配注入 CC Care 启动程序。
import { getClaudeSubscriptionLauncherFor } from './claude-subscription-launcher.js';
import { createClaudeNativeCli } from './claude-native-cli.js';
import { defaultPtySpawn } from '../terminal/ptyFactory.js';
export { parseClaudeCliLoginStatus };
export { onClaudeCliLoginStatusChange, peekClaudeCliLoginStatus, type ClaudeCliLoginStatus } from './claude-native-cli-status.js';
export type { ClaudeCliPlanUsage, ClaudeCliLoginResult, ClaudeCliLongLivedTokenResult } from './claude-native-cli.js';
export const { claudeCliNetworkEnv, refreshClaudeCliLoginStatus, readClaudeCliLoginStatus, readClaudeCliPlanUsage, parseClaudeCliPlanUsageLine, beginClaudeCliLogin, cancelClaudeCliLogin, runClaudeCliLogin, runClaudeCliLongLivedToken, removeClaudeCliLongLivedToken, resetClaudeNativeCliForTest } = createClaudeNativeCli({
  subscriptionLauncher: getClaudeSubscriptionLauncherFor,
  binaryPath: () => getReadyBinaryPath('claude-code') ?? null,
  resolveOutboundProxy: resolveDesktopOutboundProxy,
  readStatus: readClaudeCliStatusInWorker,
  // node-pty loads on first use only (see ptyFactory).
  spawnTerminal: (binary, args, options) => defaultPtySpawn(binary, args, options),
});
