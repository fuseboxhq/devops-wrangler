import { z } from "zod";
import { getConfig, updateProject, loadConfig } from "../config/store.js";
import { AzureDevOpsClient } from "../api/client.js";

// ==================== PROJECTS (Consolidated) ====================

// Action schemas for discriminated union
const listProjectsAction = z.object({
  action: z.literal("list"),
});

const setProjectAction = z.object({
  action: z.literal("set"),
  project: z.string().min(1).describe("Project name to set as active"),
});

const listAreasAction = z.object({
  action: z.literal("areas"),
});

// Consolidated projects schema
export const projectsSchema = z.discriminatedUnion("action", [
  listProjectsAction,
  setProjectAction,
  listAreasAction,
]);

export type ProjectsInput = z.infer<typeof projectsSchema>;

// Individual handlers (internal)
async function handleListProjects(): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  const projects = await client.listProjects();

  if (projects.length === 0) {
    return "No projects found in your organization.";
  }

  const currentProject = config.defaultProject;

  const lines = ["Available projects:", ""];
  for (const project of projects) {
    const marker = project.name === currentProject ? " (active)" : "";
    const desc = project.description ? ` - ${project.description}` : "";
    lines.push(`  • ${project.name}${marker}${desc}`);
  }

  return lines.join("\n");
}

async function handleSetProject(input: { project: string }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  const project = await client.getProject(input.project);

  if (!project) {
    return `Project "${input.project}" not found. Use action: "list" to see available projects.`;
  }

  updateProject(project.name);

  return `Active project set to: ${project.name}`;
}

async function handleListAreaPaths(): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use action: \"set\" to select a project first.";
  }

  const areaPaths = await client.listAreaPaths();

  if (areaPaths.length === 0) {
    return "No area paths found in this project.";
  }

  const currentAreaPath = config.defaultAreaPath;

  const lines = [`Area paths in ${config.defaultProject}:`, ""];
  for (const path of areaPaths) {
    const marker = path === currentAreaPath ? " (active)" : "";
    lines.push(`  • ${path}${marker}`);
  }

  lines.push("");
  lines.push("Set ADO_AREA_PATH env variable to assign work items to a specific board.");

  return lines.join("\n");
}

// Dispatcher for consolidated projects tool
export async function handleProjects(input: ProjectsInput): Promise<string> {
  switch (input.action) {
    case "list":
      return handleListProjects();
    case "set":
      return handleSetProject(input);
    case "areas":
      return handleListAreaPaths();
  }
}

// Utility function (may be used elsewhere)
export function getCurrentProject(): string | null {
  const config = loadConfig();
  return config?.defaultProject || null;
}
