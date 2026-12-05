import { expect, mock, test } from "bun:test";
import { accept } from "../../kernel/fixtures/accept.ts";
import { host } from "../../kernel/fixtures/values.fixture.ts";
import { accepted, refused } from "../../kernel/result.ts";
import { sourcePath } from "../../kernel/values.ts";
import { pluginId } from "../../workflow-definition/domain/identities.ts";
import { projectPluginDocuments, type PluginDocumentFiles } from "./plugin-documents.ts";

const emitted = new URL("file:///output/");
const plugin = accept(pluginId("metrics"));
const first = host({ name: "first", directory: ".first" });
const documentHost = { directory: ".first", rulesFolder: null,
  commands: { ["INVOKE"]: "aidlc", ["TOOL_PREFIX"]: "aidlc-run ", ["TRUSTED_NAMESPACE"]: "aidlc" } };

test("only markdown documents and the folders holding them are read", async () => {
  const readTree = mock<PluginDocumentFiles["readTree"]>().mockResolvedValue(accepted({ files: [], unreadable: [] }));
  const writeFile = mock<PluginDocumentFiles["writeFile"]>();

  await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first, documentHost,
    pluginTokens: {} });

  const select = readTree.mock.calls[0]?.[0].select;
  expect([select?.({ within: "agents", kind: "folder" }), select?.({ within: "agents/a.md", kind: "file" }),
    select?.({ within: "tools/a.ts", kind: "file" })]).toEqual(["read", "read", "skip"]);
});

test("a document that cannot be read refuses the emission for that plugin and host without writing", async () => {
  const readTree = mock<PluginDocumentFiles["readTree"]>().mockResolvedValue(accepted({ files: [],
    unreadable: [{ within: "agents/a.md", code: "failed" }] }));
  const writeFile = mock<PluginDocumentFiles["writeFile"]>();

  const projected = await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first,
    documentHost, pluginTokens: {} });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "agents/a.md could not be read (failed)." }));
  expect(writeFile).not.toHaveBeenCalled();
});

test("a document that cannot be written refuses the emission for that plugin and host", async () => {
  const readTree = mock<PluginDocumentFiles["readTree"]>().mockResolvedValue(accepted({ unreadable: [],
    files: [{ path: accept(sourcePath("a.md")), content: { kind: "text", text: "x" } }] }));
  const writeFile = mock<PluginDocumentFiles["writeFile"]>()
    .mockResolvedValue(refused({ kind: "unwritable", code: "permission-denied" }));

  const projected = await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first,
    documentHost, pluginTokens: {} });

  expect(projected).toEqual(refused({ kind: "plugin-emit-failed", plugin, host: first.distribution,
    reason: "A plugin document could not be written (permission-denied)." }));
});

test("a document stored as bytes is written back as bound text", async () => {
  const readTree = mock<PluginDocumentFiles["readTree"]>().mockResolvedValue(accepted({ unreadable: [],
    files: [{ path: accept(sourcePath("a.md")), content: { kind: "bytes", bytes: new TextEncoder().encode("{{INVOKE}}") } }] }));
  const writeFile = mock<PluginDocumentFiles["writeFile"]>().mockImplementation(async ({ file }) => accepted(file));

  expect(await projectPluginDocuments({ files: { readTree, writeFile }, emitted, plugin, host: first, documentHost,
    pluginTokens: {} })).toEqual(accepted(emitted));

  expect(writeFile).toHaveBeenCalledWith({ file: new URL("file:///output/a.md"),
    content: { kind: "text", text: "aidlc" } });
});
