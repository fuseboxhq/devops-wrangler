import { z } from "zod";
import { saveConfig, loadConfig, hasConfig, isEnvConfigured } from "../config/store.js";
import { AzureDevOpsClient } from "../api/client.js";
import type { Config } from "../types/index.js";

export const configureSchema = z.object({
  pat: z.string().min(1).describe("Azure DevOps Personal Access Token"),
  organization: z
    .string()
    .min(1)
    .describe("Azure DevOps organization URL (e.g., https://dev.azure.com/myorg)"),
  defaultProject: z
    .string()
    .optional()
    .describe("Default project name (optional)"),
});

export type ConfigureInput = z.infer<typeof configureSchema>;

export async function handleConfigure(input: ConfigureInput): Promise<string> {
  const normalizedOrg = input.organization.replace(/\/$/, "");

  const config: Config = {
    pat: input.pat,
    organization: normalizedOrg,
    defaultProject: input.defaultProject,
  };

  const client = new AzureDevOpsClient(config);
  const isValid = await client.validateConnection();

  if (!isValid) {
    return "Failed to connect to Azure DevOps. Please check your PAT and organization URL.";
  }

  saveConfig(config);

  let message = `Successfully configured Azure DevOps connection to ${normalizedOrg}`;
  if (input.defaultProject) {
    message += ` with default project: ${input.defaultProject}`;
  }

  return message;
}

export function getConfigStatus(): string {
  if (!hasConfig()) {
    return "Not configured. Set ADO_PAT and ADO_ORGANIZATION in your MCP config, or use ado_configure.";
  }

  const config = loadConfig()!;
  const maskedPat = config.pat.slice(0, 4) + "..." + config.pat.slice(-4);
  const source = isEnvConfigured() ? "environment variables" : "config file";

  return [
    "Azure DevOps Configuration:",
    `  Source: ${source}`,
    `  Organization: ${config.organization}`,
    `  PAT: ${maskedPat}`,
    `  Default Project: ${config.defaultProject || "(not set)"}`,
    `  Area Path (Board): ${config.defaultAreaPath || "(not set)"}`,
  ].join("\n");
}
