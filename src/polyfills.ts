// Must be the first import in main.tsx: Solana libraries (web3.js, Anchor,
// spl-token, the pump.fun SDK) use Node's Buffer/global/process while loading.
import { Buffer } from "buffer";

const g = globalThis as any;
g.Buffer ??= Buffer;
g.global ??= globalThis;
g.process ??= { env: {}, browser: true, version: "", versions: {} };
