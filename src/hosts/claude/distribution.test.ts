import { expect, test } from "bun:test";
import { hash, path } from "../../kernel/fixtures/values.fixture.ts";
import { claudeDistribution } from "./distribution.ts";

test("Claude declares its exact layout, prior signatures and plugin/native release facts", () => {
  expect(claudeDistribution()).toEqual({ ok: true, value: {
    layout: {
      rootIntegrations: [
        { path: path(".gitignore"), policy: "managed-block", marker: "gitignore",
          sharing: "union", presence: "required" },
        { path: path(".mcp.json"), policy: "json-map", key: "mcpServers", presence: "optional" },
      ],
      managedDirectories: [
        { path: path(".claude"), ownership: "shipped-files-only" },
        { path: path("aidlc"), ownership: "shipped-files-only" },
      ],
    },
    priorIntegrations: [
      { integration: path(".gitignore"), wholeFileHashes: [
        hash("sha256:3da36b2d01551aeae2e366caa08be8cce0dbc9110e252445dcaa4e758e24a0b6"),
        hash("sha256:4f1cd2e930bd37d2f5d715a06ea3fa1e2d39479fc662f0f0562116376132114b"),
        hash("sha256:f2affb8b34499f057284852456cb8a24ae586b8e816595bf98346141f3516281"),
        hash("sha256:d397e69ac701a663158ccb43fda3f0a23c86365f29419a8c9a5e3287a490370d"),
        hash("sha256:87e4c1237816c477096f2291f1204885692bf39e487afb3d9f67cf7e9b2c84fb"),
        hash("sha256:1d51ae4ca4f74f842336dce75bc66bb4bbf55ce2de7c802ab059504cca99fd7b"),
        hash("sha256:631688bc85683ea22c9415cb345c69169cff4ac45ec006c258217cd261a7793f"),
        hash("sha256:051866aa49f8ed915ab5ae30707422068df814ca5be806a1fe28784c543a4aab"),
        hash("sha256:a618a3a615ef7159c7eed634a5a332bf9d017f8e28d6b0f0adad9db1d2d725e0"),
        hash("sha256:3cc1cbd212d2ca0dbf1e525eb9a40d4694a585eb7864d8b877f8fe8bd99122dc"),
        hash("sha256:839f98012dd457ed13dcf19547b992130a2c44ef7afa73fb3faf000137a087d7"),
      ], entryHashes: {} },
      { integration: path(".mcp.json"), wholeFileHashes: [], entryHashes: {
        context7: [hash("sha256:8a440d21705f35c8f5649f118d17f786e08d589fb2dd888f5de5aa503233afbf")],
        ["aws-mcp"]: [hash("sha256:d6ff496cb02a8b61d81f8534b179f60e42173ee8510eebe3428bf0bfe30ff0aa")],
        ["aws-pricing"]: [hash("sha256:43bc3467687da178f795ad41ad8767da8b255780f95b64d5c7464b2fbff9ef40")],
        ["aws-iac"]: [hash("sha256:9fea0efb8aea62ec3446cc8201bc74cae477c75d36659b47e93d53981cb94686")],
        ["aws-serverless"]: [hash("sha256:858610c8f5ccbbecc39595fdf866f68d0fb32d62750b3d50ee4bdef7ec1d104b")],
      } },
    ],
    listing: {},
    native: { replacements: [], copyOnly: [], permissions: { kind: "authored" } },
    plugin: { format: "store", manifestDir: ".claude-plugin", marketplaceDir: ".claude-plugin",
      catalogue: "written", installRoots: [".claude", ".gitignore", ".mcp.json", "aidlc"], rulesFolder: null, tierFlavor: "claude" },
  } });
});

test("Claude managed roots match the retained projection descriptor", () => {
  expect(claudeDistribution()).toMatchObject({ value: { layout: { managedDirectories: [
    { path: path(".claude"), ownership: "shipped-files-only" },
    { path: path("aidlc"), ownership: "shipped-files-only" },
  ] } } });
});
