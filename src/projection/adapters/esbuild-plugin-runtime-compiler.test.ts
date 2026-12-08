import { expect, test } from "bun:test";
import ts from "typescript";
import { emitEntryDeclaration } from "./esbuild-plugin-runtime-compiler.ts";

const createDeclarationProgram = (files: Readonly<Record<string, string>>, roots: readonly string[],
  currentDirectory: string) => {
  const options: ts.CompilerOptions = { noLib: true, declaration: true, emitDeclarationOnly: true };
  const host: ts.CompilerHost = {
    getSourceFile: (fileName, languageVersion) => {
      const text = files[fileName];
      return text === undefined ? undefined : ts.createSourceFile(fileName, text, languageVersion);
    },
    getDefaultLibFileName: () => "lib.d.ts",
    writeFile: () => {},
    getCurrentDirectory: () => currentDirectory,
    getDirectories: () => [],
    fileExists: (fileName) => files[fileName] !== undefined,
    readFile: (fileName) => files[fileName],
    getCanonicalFileName: (fileName) => fileName,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
  };
  return ts.createProgram(roots, options, host);
};

test("a Windows entry is matched although the compiler names it with forward slashes", () => {
  const path = "H:\\fixture\\entry.ts";
  const program = createDeclarationProgram({ "H:/fixture/entry.ts": "export const entry = 1;" }, [path], "H:/fixture");

  expect(emitEntryDeclaration(program, path).declaration).toContain("entry = 1");
});

test("a relative entry resolves through the compiler's current directory", () => {
  const program = createDeclarationProgram({ "entry.ts": "export const entry = 1;" }, ["entry.ts"], "/fixture");

  expect(emitEntryDeclaration(program, "entry.ts").declaration).toContain("entry = 1");
});

test("only the entry's own declaration is captured", () => {
  const files = { "/fixture/entry.ts": "export const entry = 1;", "/fixture/other.ts": "export const other = 2;" };
  const program = createDeclarationProgram(files, Object.keys(files), "/fixture");

  const declaration = emitEntryDeclaration(program, "/fixture/entry.ts").declaration;

  expect([declaration?.includes("entry = 1"), declaration?.includes("other")]).toEqual([true, false]);
});

test("entries that differ only by case stay distinct", () => {
  const files = { "/fixture/entry.ts": "export const lower = 1;", "/fixture/Entry.ts": "export const upper = 2;" };
  const program = createDeclarationProgram(files, Object.keys(files), "/fixture");

  expect([emitEntryDeclaration(program, "/fixture/entry.ts").declaration?.includes("lower = 1"),
    emitEntryDeclaration(program, "/fixture/Entry.ts").declaration?.includes("upper = 2")]).toEqual([true, true]);
});

test("a missing entry borrows no other file's declaration", () => {
  const program = createDeclarationProgram({ "/fixture/other.ts": "export const other = 2;" }, ["/fixture/other.ts"],
    "/fixture");

  expect(emitEntryDeclaration(program, "/fixture/missing.ts").declaration).toBeUndefined();
});
