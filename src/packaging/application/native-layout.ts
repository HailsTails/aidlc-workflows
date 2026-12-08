import { payloadTreeOrder } from "../domain/payload-files.ts";
import type { HostIdentity } from "../../kernel/host.ts";
import { accepted, refused, type Result } from "../../kernel/result.ts";
import type { FileContent } from "../../kernel/file-content.ts";
import type { ProjectedFile } from "../../projection/domain/projected-file.ts";
import type { NativeCommandRoutes } from "../../projection/domain/native-command.ts";
import type { PackagingRefusal } from "../domain/artifact.ts";
import type { NativeRelease } from "../domain/payload.ts";
import { nativeInvocationLeftovers } from "../../projection/domain/native-leftovers.ts";
import { nativePolicyObligation } from "../../projection/domain/native-policy.ts";
import { compiledLegacyNativeFile, legacyNativeProgram, legacyNativeTextPath } from "../../projection/domain/legacy-native-source.ts";

type NativeLayoutRequest = {
  readonly files: readonly ProjectedFile[];
  readonly release: NativeRelease;
  readonly routes: NativeCommandRoutes;
  readonly host: HostIdentity;
};

const nativeFileTreatment = (file: ProjectedFile): "consume-source" | "preserve-content" =>
  legacyNativeTextPath(file.path) ? "consume-source" : "preserve-content";
const textOf = (content: FileContent): string => content.kind === "text" ? content.text
  : new TextDecoder("utf-8", { ignoreBOM: true }).decode(content.bytes);

const admitNativeBlock = (request: {
  readonly files: readonly ProjectedFile[]; readonly host: HostIdentity;
  readonly replacement: NativeRelease["replacements"][number];
  readonly completed: ReadonlySet<string>;
  readonly replacements: NativeRelease["replacements"];
  readonly stage: number;
}): Result<readonly ProjectedFile[], readonly PackagingRefusal[]> => {
  const found = request.files.some((file) => nativeFileTreatment(file) === "consume-source"
    && (legacyNativeProgram(file, request.replacements)?.replacements[request.stage]?.found ?? false));
  if (!found && !request.completed.has(request.replacement.from)) return refused([{ kind: "native-text-not-found", distribution: request.host.distribution,
    text: request.replacement.from }]);
  return accepted(request.files);
};

const admitNativeSources = (request: NativeLayoutRequest): Result<readonly ProjectedFile[], readonly PackagingRefusal[]> => {
  const files = request.files.filter((file) => !request.release.copyOnly.includes(file.path));
  const completed = new Set(files.flatMap((file) => {
    if (nativeFileTreatment(file) !== "consume-source") return [];
    const obligation = nativePolicyObligation(file);
    return obligation === undefined ? [] : [obligation];
  }));
  return request.release.replacements.reduce<Result<readonly ProjectedFile[], readonly PackagingRefusal[]>>(
    (reading, replacement, stage) => reading.ok ? admitNativeBlock({ files: reading.value, host: request.host,
      replacement, completed, replacements: request.release.replacements, stage }) : reading,
    accepted(files.map((file) => file.origin.kind === "native-policy" ? { ...file, origin: file.origin.source } : file)),
  );
};

const nativeFailures = (file: ProjectedFile, request: NativeLayoutRequest): readonly PackagingRefusal[] =>
  nativeFileTreatment(file) === "preserve-content" ? [] : nativeInvocationLeftovers({ path: file.path,
    text: textOf(file.content), directory: request.host.directory, routes: request.routes,
    generated: request.release.replacements.map((replacement) => replacement.to) })
    .map((reason) => ({ kind: "native-leftover", path: file.path, reason }));

export const nativeLayoutFiles = (request: NativeLayoutRequest)
: Result<readonly ProjectedFile[], readonly PackagingRefusal[]> => {
  const admitted = admitNativeSources(request);
  if (!admitted.ok) return admitted;
  const files = admitted.value.map((source): ProjectedFile => {
    const compiled = nativeFileTreatment(source) === "consume-source"
      ? compiledLegacyNativeFile(source, request.release.replacements) : undefined;
    if (compiled !== undefined) return compiled;
    const { nativeAuthoring: _program, ...file } = source;
    return nativeFileTreatment(file) === "consume-source" ? { ...file, content: { kind: "text",
    text: textOf(file.content),
  } } : file;
  });
  const failures = files.toSorted(payloadTreeOrder).flatMap((file) => nativeFailures(file, request));
  return failures.length > 0 ? refused(failures) : accepted(files);
};
