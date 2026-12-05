import { expect, mock, test } from "bun:test";
import { accept } from "../../kernel/fixtures/accept.ts";
import { host } from "../../kernel/fixtures/values.fixture.ts";
import { accepted, refused } from "../../kernel/result.ts";
import { sourcePath } from "../../kernel/values.ts";
import { pluginId } from "../../workflow-definition/domain/identities.ts";
import type { PluginAgentModels } from "./ports/plugin-agents.ts";
import { projectPluginDocuments, type PluginDocumentFiles } from "./plugin-documents.ts";

const emitted = new URL("file:///output/");
const plugin = accept(pluginId("metrics"));
const first = host({ name: "first", directory: ".first" });
const documentHost = { directory: ".first", rulesFolder: null,
  commands: { ["INVOKE"]: "aidlc", ["TOOL_PREFIX"]: "aidlc-run ", ["TRUSTED_NAMESPACE"]: "aidlc" } };
const models = { flavor: "codex" as const, cap: null };

const unchangedAgents = (): PluginAgentModels => ({
  placeModel: ({ text }) => accepted({ text, tier: null }),
  writeNativeAgent: () => accepted(null),
});

const treeOf = (files: readonly { readonly within: string; readonly text: string }[]) =>
  mock<PluginDocumentFiles["readTree"]>().mockResolvedValue(accepted({ unreadable: [],
    files: files.map((file) => ({ path: accept(sourcePath(file.within)),
      content: { kind: "text" as const, text: file.text } })) }));

const writer = () => mock<PluginDocumentFiles["writeFile"]>().mockImplementation(async ({ file }) => accepted(file));

test("only markdown documents and the folders holding them are read", async () => {
  const readTree = treeOf([]);
  const writeFile = writer();

  await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first, documentHost,
    pluginTokens: {}, agents: unchangedAgents(), models });

  const select = readTree.mock.calls[0]?.[0].select;
  expect([select?.({ within: "agents", kind: "folder" }), select?.({ within: "agents/a.md", kind: "file" }),
    select?.({ within: "tools/a.ts", kind: "file" })]).toEqual(["read", "read", "skip"]);
});

test("a document that cannot be read refuses the emission for that plugin and host without writing", async () => {
  const readTree = mock<PluginDocumentFiles["readTree"]>().mockResolvedValue(accepted({ files: [],
    unreadable: [{ within: "agents/a.md", code: "failed" }] }));
  const writeFile = writer();

  const projected = await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first,
    documentHost, pluginTokens: {}, agents: unchangedAgents(), models });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "agents/a.md could not be read (failed)." }));
  expect(writeFile).not.toHaveBeenCalled();
});

test("a document that cannot be written refuses the emission for that plugin and host", async () => {
  const readTree = treeOf([{ within: "a.md", text: "x" }]);
  const writeFile = mock<PluginDocumentFiles["writeFile"]>()
    .mockResolvedValue(refused({ kind: "unwritable", code: "permission-denied" }));

  const projected = await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first,
    documentHost, pluginTokens: {}, agents: unchangedAgents(), models });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "A plugin document could not be written (permission-denied)." }));
});

test("a document stored as bytes is written back as bound text", async () => {
  const readTree = mock<PluginDocumentFiles["readTree"]>().mockResolvedValue(accepted({ unreadable: [],
    files: [{ path: accept(sourcePath("a.md")), content: { kind: "bytes", bytes: new TextEncoder().encode("{{INVOKE}}") } }] }));
  const writeFile = writer();

  expect(await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first, documentHost,
    pluginTokens: {}, agents: unchangedAgents(), models })).toEqual(accepted(emitted));

  expect(writeFile).toHaveBeenCalledWith({ file: new URL("file:///output/a.md"),
    content: { kind: "text", text: "aidlc" } });
});

test("an agent gets its model before its tokens are bound, and its native agent is written from the bound text",
  async () => {
    const readTree = treeOf([{ within: "agents/x-agent.md", text: "tier {{INVOKE}}" }]);
    const writeFile = writer();
    const writeNativeAgent = mock<PluginAgentModels["writeNativeAgent"]>()
      .mockImplementation(({ text }) => accepted({ within: "agents/x-agent.toml", text: `toml ${text}` }));
    const agents: PluginAgentModels = {
      placeModel: ({ text }) => accepted({ text: text.replace("tier", "model"), tier: "balanced" }), writeNativeAgent };

    await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first, documentHost,
      pluginTokens: {}, agents, models });

    expect(writeNativeAgent).toHaveBeenCalledWith({ ...models, within: "agents/x-agent.md", text: "model aidlc",
      tier: "balanced" });
    expect(writeFile.mock.calls.map(([request]) => request)).toEqual([
      { file: new URL("file:///output/agents/x-agent.md"), content: { kind: "text", text: "model aidlc" } },
      { file: new URL("file:///output/agents/x-agent.toml"), content: { kind: "text", text: "toml model aidlc" } },
    ]);
  });

test("stages and overlay fragments for agents are not given a model", async () => {
  const readTree = treeOf([{ within: "stages/a.md", text: "a" },
    { within: "contributions/agents/aidlc-quality-agent.md", text: "b" }]);
  const placeModel = mock<PluginAgentModels["placeModel"]>();

  await projectPluginDocuments({ files: { readTree, writeFile: writer() }, emitted, plugin, host: first,
    documentHost, pluginTokens: {}, agents: { ...unchangedAgents(), placeModel }, models });

  expect(placeModel).not.toHaveBeenCalled();
});

test("an agent whose model cannot be placed refuses the emission without writing", async () => {
  const readTree = treeOf([{ within: "agents/x-agent.md", text: "x" }]);
  const writeFile = writer();
  const agents: PluginAgentModels = { ...unchangedAgents(), placeModel: () => refused("agents/x-agent.md: bad tier") };

  const projected = await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first,
    documentHost, pluginTokens: {}, agents, models });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "agents/x-agent.md: bad tier" }));
  expect(writeFile).not.toHaveBeenCalled();
});
