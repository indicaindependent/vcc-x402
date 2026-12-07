// handlers.ts - what a paid command actually does after settlement. Phase 1 = test commands only. (Apache-2.0)
export const PRICES: Record<string, string> = {
  tip: "$0.01",      // tips ship first (outside Discord's paid-capability parity rule)
  echo: "$0.001",    // test-only paid command for the stress matrix
};

export async function runHandler(command: string, args: Record<string, unknown>): Promise<string> {
  if (command === "tip") return "Thank you for the tip.";
  if (command === "echo") {
    const t = String(args.text ?? "").slice(0, 200);
    if (t === "__fail__") throw new Error("test handler failure");   // stress-matrix row: settled but handler throws
    return `echo: ${t}`;
  }
  throw new Error("unknown command " + command);
}
