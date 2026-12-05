import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, posix, relative, sep } from "node:path";
import { build, type Plugin } from "esbuild";
import ts from "typescript";
import { z } from "zod";
import { accepted, refused, type Result } from "../../kernel/result.ts";
import type { PluginDeclarationBundle, PluginModuleScan, PluginRuntimeCompiler, PluginRuntimeFile }
  from "../application/ports/plugin-runtimes.ts";

const PackageManifestSchema = z.object({
  name: z.string().regex(/^(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9._-]+$/),
  version: z.string().regex(/^[a-zA-Z0-9._+-]+$/),
});

const describeFailure = (error: unknown): string => error instanceof Error ? error.message : String(error);

const folderPath = (folder: URL): string => Bun.fileURLToPath(folder).replace(/[\\/]+$/, "");

const printFile = (file: ts.SourceFile): string => ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(file);

const listDeclarationModules = (text: string): readonly string[] => {
  const syntax = ts.createSourceFile("module.d.ts", text, ts.ScriptTarget.Latest, true);
  if (syntax.referencedFiles.length > 0 || syntax.typeReferenceDirectives.length > 0 ||
    syntax.libReferenceDirectives.length > 0 || syntax.hasNoDefaultLib) {
    throw new Error("plugin declaration retains unsupported reference directives");
  }
  const modules: string[] = [];
  const collect = (node: ts.Node): void => {
    if (ts.isModuleDeclaration(node) && (ts.isStringLiteral(node.name) ||
      (node.flags & ts.NodeFlags.GlobalAugmentation) !== 0)) {
      throw new Error("plugin declaration retains unsupported ambient module declarations");
    }
    const module = ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
      ? node.moduleSpecifier
      : ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)
        ? node.moduleReference.expression
        : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)
          ? node.argument.literal : undefined;
    if (module !== undefined && ts.isStringLiteral(module)) modules.push(module.text);
    ts.forEachChild(node, collect);
  };
  collect(syntax);
  return modules;
};

const bundleOwnedDeclaration = (request: {
  readonly text: string;
  readonly sourceFile: string;
  readonly pluginRoot: string;
  readonly within: string;
  readonly options: ts.CompilerOptions;
  readonly runtimeModules: readonly string[];
}): PluginDeclarationBundle => {
  const companions = new Map<string, PluginRuntimeFile>();
  const copied = new Set<string>();
  const copyDeclaration = (sourceFile: string): string => {
    const marker = "/node_modules/";
    const at = sourceFile.lastIndexOf(marker);
    if (at < 0 || !/\.d\.[cm]?ts$/.test(sourceFile)) {
      throw new Error(`plugin declaration dependency is not a packaged declaration: ${sourceFile}`);
    }
    const parts = sourceFile.slice(at + marker.length).split("/");
    const packageName = parts.slice(0, parts[0]?.startsWith("@") ? 2 : 1).join("/");
    const packageRoot = sourceFile.slice(0, at + marker.length) + packageName;
    const manifestFile = join(packageRoot, "package.json");
    const manifest = PackageManifestSchema.parse(JSON.parse(readFileSync(manifestFile, "utf-8")));
    const destinationRoot = posix.join("tools", `${basename(request.pluginRoot)}-runtime-types`,
      "node_modules", manifest.name);
    const destination = posix.join(destinationRoot, relative(packageRoot, sourceFile).split(sep).join("/"));
    if (copied.has(sourceFile)) return destination;
    copied.add(sourceFile);
    const text = readFileSync(sourceFile, "utf-8");
    companions.set(destination, { within: destination, text });
    companions.set(posix.join(destinationRoot, "package.json"), {
      within: posix.join(destinationRoot, "package.json"), text: readFileSync(manifestFile, "utf-8") });
    const license = ["LICENSE", "LICENSE.md", "LICENSE.txt"].find((file) => existsSync(join(packageRoot, file)));
    if (license === undefined) throw new Error(`plugin declaration package has no license: ${manifest.name}`);
    companions.set(posix.join(destinationRoot, license), {
      within: posix.join(destinationRoot, license), text: readFileSync(join(packageRoot, license), "utf-8") });
    for (const module of listDeclarationModules(text)) {
      if (module.startsWith("node:") || module === "bun") continue;
      if (!module.startsWith(".")) {
        throw new Error(`plugin vendored declaration retains external package dependency "${module}": ${destination}`);
      }
      const resolved = ts.resolveModuleName(module, sourceFile, request.options, ts.sys).resolvedModule;
      if (resolved === undefined) throw new Error(`plugin declaration dependency is unresolved: ${destination}: ${module}`);
      const dependency = copyDeclaration(resolved.resolvedFileName);
      const expected = posix.normalize(posix.join(posix.dirname(destination),
        module.replace(/\.([cm]?)js$/, ".d.$1ts")));
      if (expected !== dependency) {
        throw new Error(`plugin declaration dependency escapes its preserved package layout: ${destination}: ${module}`);
      }
    }
    return destination;
  };
  const replacements = new Map<string, string>();
  for (const module of new Set([...listDeclarationModules(request.text), ...request.runtimeModules])) {
    if (module.startsWith(".") || module.startsWith("node:") || module === "bun") continue;
    const resolved = ts.resolveModuleName(module, request.sourceFile, request.options, ts.sys).resolvedModule;
    if (resolved === undefined) throw new Error(`plugin declaration package is unresolved: ${request.within}: ${module}`);
    const destination = copyDeclaration(resolved.resolvedFileName);
    const path = posix.relative(posix.dirname(request.within), destination).replace(/\.d\.([cm]?)ts$/, ".$1js");
    replacements.set(module, path.startsWith(".") ? path : `./${path}`);
  }
  const syntax = ts.createSourceFile("runtime.d.ts", request.text, ts.ScriptTarget.Latest, true);
  const rewritten = ts.transform(syntax, [(context) => (source) => {
    const visit = (node: ts.Node): ts.Node => {
      if (ts.isStringLiteral(node)) {
        const parent = node.parent;
        const moduleSpecifier = (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) &&
          parent.moduleSpecifier === node;
        const importType = ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent);
        const importEquals = ts.isExternalModuleReference(parent) && parent.expression === node;
        const replacement = replacements.get(node.text);
        if ((moduleSpecifier || importType || importEquals) && replacement !== undefined) {
          return ts.factory.createStringLiteral(replacement);
        }
      }
      return ts.visitEachChild(node, visit, context);
    };
    return ts.visitEachChild(source, visit, context);
  }]);
  const result = rewritten.transformed[0];
  if (result === undefined) throw new Error(`plugin declaration transformation failed: ${request.within}`);
  const text = printFile(result);
  rewritten.dispose();
  return { text, companions: [...companions.values()].sort((left, right) => left.within.localeCompare(right.within)) };
};

const relocateEntryMetadata = (request: { readonly text: string; readonly within: string }): string => {
  const syntax = ts.createSourceFile(request.within, request.text, ts.ScriptTarget.Latest, true);
  const authoredUrl = ts.factory.createPropertyAccessExpression(
    ts.factory.createNewExpression(ts.factory.createIdentifier("URL"), undefined, [
      ts.factory.createStringLiteral(`./${encodeURIComponent(basename(request.within))}`),
      ts.factory.createPropertyAccessExpression(
        ts.factory.createMetaProperty(ts.SyntaxKind.ImportKeyword, ts.factory.createIdentifier("meta")), "url"),
    ]), "href");
  const rewritten = ts.transform(syntax, [(context) => (source) => {
    const visit = (node: ts.Node): ts.Node => {
      if (ts.isPropertyAccessExpression(node) && ts.isMetaProperty(node.expression) &&
        node.expression.keywordToken === ts.SyntaxKind.ImportKeyword) {
        if (node.name.text === "url") return authoredUrl;
        if (node.name.text === "main") {
          return ts.factory.createBinaryExpression(
            ts.factory.createCallExpression(
              ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier("Bun"), "fileURLToPath"),
              undefined, [authoredUrl]),
            ts.SyntaxKind.EqualsEqualsEqualsToken,
            ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier("Bun"), "main"));
        }
      }
      return ts.visitEachChild(node, visit, context);
    };
    return ts.visitEachChild(source, visit, context);
  }]);
  const result = rewritten.transformed[0];
  if (result === undefined) throw new Error(`plugin entry metadata transformation failed: ${request.within}`);
  const text = printFile(result);
  rewritten.dispose();
  return text;
};

export const emitEntryDeclaration = (program: Pick<ts.Program, "emit" | "getSourceFile">, sourceFile: string) => {
  const entry = program.getSourceFile(sourceFile);
  let declaration: string | undefined;
  const emitted = program.emit(undefined, (_path, content, _bom, _error, sources) => {
    if (entry !== undefined && sources?.some((source) => ts.getOriginalNode(source) === entry)) declaration = content;
  });
  return { emitted, declaration };
};

const isNamedCapture = (name: string): boolean => name === "URL" || name === "Bun";

const hasCapturedBinding = (name: ts.BindingName): boolean => ts.isIdentifier(name)
  ? isNamedCapture(name.text)
  : name.elements.some((element) => ts.isBindingElement(element) && hasCapturedBinding(element.name));

const hasMetadataBinding = (node: ts.Node): boolean => {
  if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) &&
    hasCapturedBinding(node.name)) return true;
  if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
    ts.isClassDeclaration(node) || ts.isClassExpression(node) || ts.isImportClause(node) ||
    ts.isImportSpecifier(node) || ts.isNamespaceImport(node) || ts.isEnumDeclaration(node) ||
    ts.isModuleDeclaration(node) || ts.isImportEqualsDeclaration(node)) &&
    node.name !== undefined && isNamedCapture(node.name.text)) return true;
  return ts.forEachChild(node, hasMetadataBinding) === true;
};

const isMetadataWrite = (node: ts.Node): boolean => {
  const parent = node.parent;
  if (parent === undefined) return false;
  if (ts.isBinaryExpression(parent) && parent.left === node &&
    parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) return true;
  if ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
    (parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken)) {
    return true;
  }
  if (ts.isDeleteExpression(parent)) return true;
  if ((ts.isForInStatement(parent) || ts.isForOfStatement(parent)) && parent.initializer === node) return true;
  return isMetadataWrite(parent);
};

const hasImportMeta = (node: ts.Node): boolean =>
  (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) ||
  ts.forEachChild(node, hasImportMeta) === true;

const hasUnsupportedImportMeta = (node: ts.Node): boolean => {
  if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) {
    const parent = node.parent;
    return !ts.isPropertyAccessExpression(parent) || parent.expression !== node ||
      (parent.name.text !== "url" && parent.name.text !== "main") || isMetadataWrite(parent);
  }
  return ts.forEachChild(node, hasUnsupportedImportMeta) === true;
};

const readCompilerOptions = (projectRoot: string): ts.CompilerOptions => {
  const configFile = ts.readConfigFile(join(projectRoot, "tsconfig.json"), ts.sys.readFile);
  if (configFile.error !== undefined) throw new Error(ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n"));
  const config = ts.parseJsonConfigFileContent(configFile.config, ts.sys, projectRoot);
  if (config.errors.length > 0) {
    throw new Error(config.errors.map((entry) => ts.flattenDiagnosticMessageText(entry.messageText, "\n")).join("\n"));
  }
  return config.options;
};

const rememberByKey = <Input, Output>(key: (input: Input) => string, compute: (input: Input) => Output) => {
  const computed = new Map<string, Output>();
  return (input: Input): Output => {
    const name = key(input);
    const cached = computed.get(name);
    if (cached !== undefined) return cached;
    const output = compute(input);
    computed.set(name, output);
    return output;
  };
};

export const createEsbuildPluginRuntimeCompiler = (request: { readonly projectRoot: URL }): PluginRuntimeCompiler => {
  const projectRoot = folderPath(request.projectRoot);
  const transpiler = new Bun.Transpiler({ loader: "ts" });
  let compilerOptions: ts.CompilerOptions | null = null;
  const readOptions = (): ts.CompilerOptions => {
    compilerOptions ??= readCompilerOptions(projectRoot);
    return compilerOptions;
  };
  const scan = (text: string): PluginModuleScan => {
    const scanned = transpiler.scan(text);
    const syntax = ts.createSourceFile("runtime.ts", text, ts.ScriptTarget.Latest, true);
    return {
      imports: scanned.imports.map(({ path }) => path),
      exports: scanned.exports,
      hasUnsupportedImportMeta: hasUnsupportedImportMeta(syntax) || (hasImportMeta(syntax) && hasMetadataBinding(syntax)),
      hasPackageImports: scanned.imports.some(({ path }) =>
        !path.startsWith(".") && !path.startsWith("node:") && path !== "bun" && !isAbsolute(path)),
    };
  };
  const declare = (module: { readonly pluginRoot: string; readonly within: string }): PluginDeclarationBundle => {
    const sourceFile = join(module.pluginRoot, module.within);
    const { outDir: _outDir, ...configured } = readOptions();
    const options: ts.CompilerOptions = { ...configured, noEmit: false, declaration: true,
      emitDeclarationOnly: true, declarationMap: false, sourceMap: false };
    const program = ts.createProgram([sourceFile], options);
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length > 0) {
      throw new Error(`plugin runtime declaration build failed: ${module.within}: ${diagnostics.map((entry) =>
        ts.flattenDiagnosticMessageText(entry.messageText, "\n")).join("\n")}`);
    }
    const { emitted, declaration } = emitEntryDeclaration(program, sourceFile);
    if (emitted.emitSkipped || declaration === undefined) {
      throw new Error(`plugin runtime declaration build produced no entry declaration: ${module.within}`);
    }
    return bundleOwnedDeclaration({ text: declaration, sourceFile, pluginRoot: module.pluginRoot,
      within: module.within, options,
      runtimeModules: transpiler.scan(readFileSync(sourceFile, "utf-8")).imports.map(({ path }) => path) });
  };
  const bundle = async (module: {
    readonly pluginRoot: string; readonly within: string; readonly relativeImports: readonly string[];
  }): Promise<string> => {
    const sourceFile = join(module.pluginRoot, module.within);
    const escaped = module.relativeImports.map((path) => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const preserveAuthoredImports: Plugin = {
      name: "preserve-authored-plugin-imports",
      setup(builder) {
        builder.onResolve({ filter: /^aidlc:runtime-location$/ }, () => ({
          path: "runtime-location", namespace: "aidlc-runtime-location" }));
        builder.onLoad({ filter: /.*/, namespace: "aidlc-runtime-location" }, () => ({
          contents: "export const __dirname = import.meta.dirname; export const __filename = import.meta.filename;",
          loader: "js" }));
        builder.onLoad({ filter: /\.[cm]?[jt]s$/ }, ({ path }) => path !== sourceFile ? undefined : {
          resolveDir: dirname(sourceFile), loader: "ts",
          contents: relocateEntryMetadata({ text: readFileSync(sourceFile, "utf-8"), within: module.within }) });
        builder.onResolve({ filter: new RegExp(`^(?:${escaped.join("|")})$`) },
          ({ path, importer }) => importer === sourceFile ? { path, external: true } : undefined);
      },
    };
    const result = await build({
      absWorkingDir: projectRoot, entryPoints: [sourceFile], bundle: true, platform: "node", format: "esm",
      target: "esnext", write: false, external: ["bun"], conditions: ["bun"],
      minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: false,
      inject: ["aidlc:runtime-location"], mainFields: ["module", "main"],
      plugins: [preserveAuthoredImports],
    });
    const [output] = result.outputFiles;
    if (result.outputFiles.length !== 1 || output === undefined) {
      throw new Error(`plugin runtime dependency build produced no single companion: ${module.within}`);
    }
    return output.text;
  };
  const moduleKey = (module: { readonly pluginRoot: string; readonly within: string }) =>
    JSON.stringify([module.pluginRoot, module.within]);
  const rememberedScan = rememberByKey((text: string) => text, scan);
  const rememberedDeclare = rememberByKey(moduleKey, (module: { readonly pluginRoot: string; readonly within: string }):
    Result<PluginDeclarationBundle, string> => {
    try {
      return accepted(declare(module));
    } catch (error) {
      return refused(describeFailure(error));
    }
  });
  const rememberedBundle = rememberByKey(
    (module: { readonly pluginRoot: string; readonly within: string; readonly relativeImports: readonly string[] }) =>
      JSON.stringify([moduleKey(module), module.relativeImports]),
    async (module): Promise<Result<string, string>> => {
      try {
        return accepted(await bundle(module));
      } catch (error) {
        return refused(describeFailure(error));
      }
    });
  return {
    scan: ({ text }) => rememberedScan(text),
    declare: ({ pluginFolder, within }) => rememberedDeclare({ pluginRoot: folderPath(pluginFolder), within }),
    bundle: ({ pluginFolder, within, relativeImports }) =>
      rememberedBundle({ pluginRoot: folderPath(pluginFolder), within, relativeImports }),
  };
};
