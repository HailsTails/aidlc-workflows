import { describe, expect, test } from "bun:test";
import { OverlayFileSchema, PluginManifestFileSchema, readPluginManifest } from "./plugin-files.ts";

const TEST_PRO_MANIFEST = `{
  "name": "test-pro", "version": "0.1.1",
  "description": "Full-featured testing plugin with comprehensive, traceable test coverage.",
  "author": { "name": "AWS AIDLC" }, "dependencies": ["core"],
  "aidlc": {
    "rulesLevel": "team",
    "contributes": {
      "stages": "stages/", "overlays": "contributions/", "agents": "agents/",
      "scopes": "scopes/", "knowledge": "knowledge/", "sensors": "sensors/",
      "tools": "tools/", "memory": "memory/"
    }
  }
}`;

const COMMAND_MANIFEST_FIELDS = `
  "name": "coverage-kit", "version": "1.0.0", "description": "Coverage helpers",
  "aidlc": {
    "marketplace": "acme-tools", "contributes": { "tools": "tools/" },
    "commands": {
      "coverage-report": {
        "script": "tools/coverage-report.ts", "description": "Print the coverage report"
      }
    }
  }`;

const COMMAND_MANIFEST = `{${COMMAND_MANIFEST_FIELDS} }`;

const COMMAND_MANIFEST_AS_READ = `{${COMMAND_MANIFEST_FIELDS}, "dependencies": ["core"] }`;

const TOKEN_MANIFEST = `{
  "name": "rin", "version": "1.0.0", "description": "Rin", "dependencies": ["core"],
  "aidlc": { "contributes": {}, "tokens": {
    "{{OPERATOR}}": "the operator", "{{WORKTREE_TOOL}}": "git worktree add",
    "harness": { "claude": { "{{WORKTREE_TOOL}}": "the EnterWorktree tool" } }
  } }
}`;

const READABLE_MANIFESTS = [
  {
    shape: "the test-pro manifest, keeping keys AI-DLC does not read",
    text: TEST_PRO_MANIFEST,
    read: TEST_PRO_MANIFEST,
  },
  {
    shape: "a manifest with commands, depending on core when it names no dependencies",
    text: COMMAND_MANIFEST,
    read: COMMAND_MANIFEST_AS_READ,
  },
];

const REFUSED_MANIFESTS = [
  {
    shape: "a shared token not written as {{NAME}}",
    text: `{
      "name": "rin", "version": "1.0.0", "description": "Rin",
      "aidlc": { "contributes": {}, "tokens": { "{{operator}}": "the operator" } }
    }`,
    issues: [{ code: "custom", path: ["aidlc", "tokens", "{{operator}}"] }],
  },
  {
    shape: "a host token not written as {{NAME}}",
    text: `{
      "name": "rin", "version": "1.0.0", "description": "Rin",
      "aidlc": { "contributes": {}, "tokens": { "harness": { "claude": { "WORKTREE_TOOL": "x" } } } }
    }`,
    issues: [{ code: "invalid_key", path: ["aidlc", "tokens", "harness", "claude", "WORKTREE_TOOL"] }],
  },
  {
    shape: "a token value that is not text",
    text: `{
      "name": "rin", "version": "1.0.0", "description": "Rin",
      "aidlc": { "contributes": {}, "tokens": { "{{OPERATOR}}": 1 } }
    }`,
    issues: [{ code: "invalid_type", path: ["aidlc", "tokens", "{{OPERATOR}}"] }],
  },
  {
    shape: "a misspelt key in the aidlc block",
    text: `{
      "name": "test-pro", "version": "0.1.1", "description": "Testing",
      "aidlc": { "rulesLevl": "team", "contributes": {} }
    }`,
    issues: [{ code: "unrecognized_keys", keys: ["rulesLevl"], path: ["aidlc"] }],
  },
  {
    shape: "a contribution folder other than its canonical one",
    text: `{
      "name": "test-pro", "version": "0.1.1", "description": "Testing",
      "aidlc": { "contributes": { "stages": "stage/" } }
    }`,
    issues: [{ code: "invalid_value", path: ["aidlc", "contributes", "stages"] }],
  },
  {
    shape: "a command script outside the tools folder",
    text: `{
      "name": "coverage-kit", "version": "1.0.0", "description": "Coverage helpers",
      "aidlc": {
        "contributes": { "tools": "tools/" },
        "commands": { "report": { "script": "scripts/report.ts", "description": "Report" } }
      }
    }`,
    issues: [{ code: "invalid_format", path: ["aidlc", "commands", "report", "script"] }],
  },
  {
    shape: "a rules level it does not know",
    text: `{
      "name": "test-pro", "version": "0.1.1", "description": "Testing",
      "aidlc": { "rulesLevel": "org-wide", "contributes": {} }
    }`,
    issues: [{ code: "invalid_value", path: ["aidlc", "rulesLevel"] }],
  },
];

const STAGE_OVERLAY = `{
  "target": "build-and-test", "plugin": "test-pro",
  "adds": {
    "produces": ["test-pro-regression-suite"], "required_sections": ["Branch Coverage", "Edges"],
    "consumes": [{ "artifact": "test-pro-testability-requirements", "required": false }],
    "sensors": ["coverage-threshold", "requirement-coverage"], "requires_stage": ["nfr-design"]
  },
  "fragments": [
    { "anchor": "after-step:8", "order": 100 },
    { "anchor": "after-step:9", "order": 130 },
    { "anchor": "in:Sensors", "order": 150 }
  ]
}`;

const AGENT_OVERLAY = `{
  "target": "aidlc-quality-agent", "plugin": "test-pro",
  "fragments": [
    { "anchor": "after-preflight", "order": 90 },
    { "anchor": "in:Collaboration", "order": 100 }
  ]
}`;

const READABLE_OVERLAYS = [
  { shape: "a stage overlay with additions and step fragments", text: STAGE_OVERLAY },
  { shape: "an agent overlay with persona fragments", text: AGENT_OVERLAY },
];

const REFUSED_OVERLAYS = [
  {
    shape: "a misspelt key among the additions",
    text: `{
      "target": "build-and-test", "plugin": "test-pro", "fragments": [],
      "adds": { "requires_stages": ["nfr-design"] }
    }`,
    issues: [{ code: "unrecognized_keys", keys: ["requires_stages"], path: ["adds"] }],
  },
  {
    shape: "an anchor it does not know",
    text: `{
      "target": "aidlc-quality-agent", "plugin": "test-pro",
      "fragments": [{ "anchor": "after:8", "order": 100 }]
    }`,
    issues: [{ code: "invalid_format", path: ["fragments", 0, "anchor"] }],
  },
  {
    shape: "a fragment with a fractional order",
    text: `{
      "target": "aidlc-quality-agent", "plugin": "test-pro",
      "fragments": [{ "anchor": "end-of-body", "order": 1.5 }]
    }`,
    issues: [{ code: "invalid_type", path: ["fragments", 0, "order"] }],
  },
];

describe("PluginManifestFileSchema", () => {
  test.each(READABLE_MANIFESTS)("reads $shape", ({ text, read }) => {
    expect(PluginManifestFileSchema.parse(JSON.parse(text))).toEqual(JSON.parse(read));
  });

  test.each(REFUSED_MANIFESTS)("refuses $shape", ({ text, issues }) => {
    expect(PluginManifestFileSchema.safeParse(JSON.parse(text))).toMatchObject({
      success: false,
      error: { issues },
    });
  });
});

test("reads a plugin's tokens as shared values and each host's own values", () => {
  expect(PluginManifestFileSchema.parse(JSON.parse(TOKEN_MANIFEST)).aidlc.tokens).toEqual({
    shared: { "{{OPERATOR}}": "the operator", "{{WORKTREE_TOOL}}": "git worktree add" },
    byHost: { claude: { "{{WORKTREE_TOOL}}": "the EnterWorktree tool" } },
  });
});

describe("OverlayFileSchema", () => {
  test.each(READABLE_OVERLAYS)("reads $shape", ({ text }) => {
    expect(OverlayFileSchema.parse(JSON.parse(text))).toEqual(JSON.parse(text));
  });

  test.each(REFUSED_OVERLAYS)("refuses $shape", ({ text, issues }) => {
    expect(OverlayFileSchema.safeParse(JSON.parse(text))).toMatchObject({
      success: false,
      error: { issues },
    });
  });
});

describe("readPluginManifest", () => {
  test("decodes the captured manifest through the published schema", () => {
    expect(readPluginManifest({ plugin: "test-pro", raw: TEST_PRO_MANIFEST }))
      .toEqual({ ok: true, value: JSON.parse(TEST_PRO_MANIFEST) });
  });

  test("invalid JSON is refusal data at the actual plugin", () => {
    expect(readPluginManifest({ plugin: "broken-plugin", raw: "{" })).toEqual({ ok: false,
      refusal: [{ kind: "invalid-file", location: {
        kind: "plugin-manifest", plugin: "broken-plugin" },
      issues: ["Plugin manifest must contain valid JSON."] }] });
  });
});
