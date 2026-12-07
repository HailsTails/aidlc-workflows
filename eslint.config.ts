import type { Linter } from "./lint/eslint-port.ts";
import disciplines from "./hone.eslint.mjs";
import { boundaryConfig } from "./lint/boundaries.ts";
import {
  cleanZoneCommentsConfig,
  cleanZoneConfig,
  INTERIM_READABILITY,
  interimReadabilityConfig,
} from "./lint/readability.ts";
import { standardsConfig } from "./lint/standards.ts";

const config: Linter.Config[] = [
  ...standardsConfig,
  ...interimReadabilityConfig(INTERIM_READABILITY),
  ...cleanZoneCommentsConfig(),
  ...boundaryConfig,
  ...cleanZoneConfig(disciplines),
  ...disciplines,
];

export default config;
