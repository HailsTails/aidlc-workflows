import { expect, mock, test } from "bun:test";
import { accepted, refused } from "../../../../kernel/result.ts";
import { host } from "../../../../kernel/fixtures/values.fixture.ts";
import { accept } from "../../../../kernel/fixtures/accept.ts";
import { createRecordingTerminal } from "../../../../kernel/fixtures/terminal.fake.ts";
import { pluginId } from "../../../../workflow-definition/domain/identities.ts";
import { NO_PLUGIN_TOKENS } from "../../../../workflow-definition/domain/plugin-tokens.ts";
import { createPluginBuilds } from "./plugin-builds.ts";

const plugin = { plugin: accept(pluginId("test-pro")), directory: "test-pro", tokens: NO_PLUGIN_TOKENS };
const first = host({ name: "first", directory: ".first" });
const second = host({ name: "second", directory: ".second" });
const request = { plugins: [plugin], hosts: [first, second], output: new URL("file:///dist/"),
  boundary: new URL("file:///boundary/"), channel: "copy" as const,
  modelCap: "templated" as const };

const fixture = () => {
  const emit = mock<Parameters<typeof createPluginBuilds>[0]["emit"]>(async ({ output }) => accepted(output));
  const catalogues = mock<Parameters<typeof createPluginBuilds>[0]["catalogues"]>(() => accepted([".first-plugin/marketplace.json"]));
  const terminal = createRecordingTerminal();
  return { emit, catalogues, terminal, build: createPluginBuilds({ emit, catalogues, terminal }) };
};

test("plugin builds visit each plugin-host pair and write catalogues once afterwards", async () => {
  const { emit, catalogues, terminal, build } = fixture();
  expect(await build(request)).toEqual({ ok: true, value: { emitted: [
    new URL("file:///dist/plugins/test-pro/first/"), new URL("file:///dist/plugins/test-pro/second/")],
    catalogues: [".first-plugin/marketplace.json"] } });
  expect(emit).toHaveBeenNthCalledWith(1, { plugin, host: first,
    output: new URL("file:///dist/plugins/test-pro/first/"), boundary: request.boundary, channel: "copy", modelCap: "templated" });
  expect(emit).toHaveBeenNthCalledWith(2, { plugin, host: second,
    output: new URL("file:///dist/plugins/test-pro/second/"), boundary: request.boundary, channel: "copy", modelCap: "templated" });
  expect(catalogues).toHaveBeenCalledTimes(1);
  expect(catalogues).toHaveBeenCalledWith({ output: new URL("file:///dist/plugins/"), hosts: [first, second] });
  expect(terminal.output()).toEqual([
    "[plugin:test-pro] emitted dist/plugins/test-pro/first/\n",
    "[plugin:test-pro] emitted dist/plugins/test-pro/second/\n",
    "[plugins] emitted dist/plugins/.first-plugin/marketplace.json\n",
  ]);
});

test("a typed kernel refusal stops later projections and all catalogue writes", async () => {
  const { emit, catalogues, terminal, build } = fixture();
  emit.mockResolvedValue(refused([{ kind: "invalid-path", base: "project", raw: "../outside" }]));
  expect(await build(request)).toEqual({ ok: false, refusal: [{ kind: "invalid-path", base: "project", raw: "../outside" }] });
  expect(emit).toHaveBeenCalledTimes(1);
  expect(catalogues).not.toHaveBeenCalled();
  expect(terminal.output()).toEqual([]);
});

test("a shared catalogue failure remains a host-data failure", async () => {
  const { catalogues, build } = fixture();
  catalogues.mockReturnValue(refused([{ kind: "render-failed", concept: "host-data", name: "plugin-catalogues", reason: "write failed" }]));
  expect(await build(request)).toEqual({ ok: false, refusal: [{ kind: "render-failed", concept: "host-data", name: "plugin-catalogues", reason: "write failed" }] });
});

test("an empty plugin set still refreshes the selected host catalogues", async () => {
  const { emit, catalogues, build } = fixture();
  expect(await build({ ...request, plugins: [] })).toEqual({ ok: true,
    value: { emitted: [], catalogues: [".first-plugin/marketplace.json"] } });
  expect(emit).not.toHaveBeenCalled();
  expect(catalogues).toHaveBeenCalledTimes(1);
});

test("a later emission refusal retains the earlier literal success line and stops before catalogues", async () => {
  const { emit, catalogues, terminal, build } = fixture();
  const failure = refused([{ kind: "render-failed" as const, concept: "host-data" as const,
    name: "second", reason: "later emission refused" }]);
  emit.mockResolvedValueOnce(accepted(new URL("file:///dist/plugins/test-pro/first/"))).mockResolvedValueOnce(failure);
  expect(await build(request)).toBe(failure);
  expect(emit).toHaveBeenCalledTimes(2);
  expect(catalogues).not.toHaveBeenCalled();
  expect(terminal.output()).toEqual(["[plugin:test-pro] emitted dist/plugins/test-pro/first/\n"]);
});

test("a native build reports its emissions under the release output", async () => {
  const { terminal, build } = fixture();

  await build({ ...request, hosts: [first], output: new URL("file:///dist-release/"), channel: "native" });

  expect(terminal.output()).toEqual([
    "[plugin:test-pro] emitted dist-release/plugins/test-pro/first/\n",
    "[plugins] emitted dist-release/plugins/.first-plugin/marketplace.json\n",
  ]);
});
