import type { NativeCommandRoutes } from "./native-command.ts";

export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const nativeBareToolPattern = (routes: NativeCommandRoutes): RegExp => new RegExp(
  String.raw`\bbun\s+aidlc-(${routes.delegates.map(escapeRegExp).join("|")})\.ts`, "gi",
);

export const nativeInvocationLeftovers = (request: {
  readonly path: string;
  readonly text: string;
  readonly directory: string;
  readonly routes: NativeCommandRoutes;
  readonly generated: readonly string[];
}): readonly string[] => {
  const unexpanded = ["{{INVOKE}}", "{{TOOL_PREFIX}}", "{{OPTION_LETTERS}}"]
    .filter((token) => request.text.includes(token)).map((token) => `unexpanded ${token}`);
  const checks: readonly (readonly [boolean, string])[] = [
    [new RegExp(String.raw`\bbun\s+[^\n]*${escapeRegExp(request.directory)}/(?:tools|hooks)/aidlc`).test(request.text),
      "bun invocation survived native projection"],
    [new RegExp(nativeBareToolPattern(request.routes).source, "i").test(request.text),
      "bare bun invocation survived native projection"],
    [/\baidlc\s+engine\s+(?:utility|runner-gen)\b/.test(request.text),
      "retired engine alias survived native projection"],
  ];
  const routed = request.generated.reduce((text, generated) =>
    text.replaceAll(generated, generated.replace(/[^\n]/g, "")), request.text);
  const allowlist = request.path.includes("/agents/")
    && /"allowedCommands"\s*:\s*\[[\s\S]*?"bun [^"]*tools\//.test(request.text);
  return [...unexpanded, ...checks.filter(([found]) => found).map(([, reason]) => reason),
    ...request.routes.unresolvable({ file: request.path, text: routed }),
    ...(allowlist ? ["bun allowlist survived native projection"] : [])];
};
