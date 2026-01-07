import { z } from "zod";
import { getConfig } from "../config/store.js";
import { AzureDevOpsClient } from "../api/client.js";

// ==================== SPRINTS (Consolidated) ====================

// Action schemas for discriminated union
const listSprintsAction = z.object({
  action: z.literal("list"),
  timeframe: z.enum(["current", "past", "future", "all"]).default("all").describe("Filter by sprint timeframe"),
});

const setSprintAction = z.object({
  action: z.literal("set"),
  id: z.number().describe("Work item ID"),
  sprint: z.string().describe("Sprint/iteration path or name"),
});

const createSprintAction = z.object({
  action: z.literal("create"),
  name: z.string().describe("Name of the sprint/iteration to create"),
  startDate: z.string().optional().describe("Start date (YYYY-MM-DD)"),
  finishDate: z.string().optional().describe("End date (YYYY-MM-DD)"),
  parent: z.string().optional().describe("Parent iteration path for nested sprints (e.g., 'Main Sprint')"),
});

const deleteSprintAction = z.object({
  action: z.literal("delete"),
  path: z.string().describe("Sprint path to delete (e.g., 'Sprint 1' or just the name)"),
  reclassifyId: z.string().optional().describe("ID of iteration to move work items to (optional)"),
});

// Consolidated sprints schema
export const sprintsSchema = z.discriminatedUnion("action", [
  listSprintsAction,
  setSprintAction,
  createSprintAction,
  deleteSprintAction,
]);

export type SprintsInput = z.infer<typeof sprintsSchema>;

// Individual handlers (internal)
async function handleListSprints(input: { timeframe: "current" | "past" | "future" | "all" }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  if (!config.defaultTeam) {
    return "No team configured. Set ADO_TEAM environment variable in your MCP config.";
  }

  const timeframe = input.timeframe === "all" ? undefined : input.timeframe;
  const sprints = await client.listSprints(timeframe, config.defaultProject, config.defaultTeam);

  if (sprints.length === 0) {
    return "No sprints found.";
  }

  const lines = [`Sprints in ${config.defaultProject}/${config.defaultTeam}:`, ""];

  for (const sprint of sprints) {
    const dateRange = sprint.startDate && sprint.finishDate
      ? ` (${new Date(sprint.startDate).toLocaleDateString()} - ${new Date(sprint.finishDate).toLocaleDateString()})`
      : "";
    const marker = sprint.timeframe === "current" ? " ← Active" : "";
    lines.push(`• ${sprint.name} [${sprint.timeframe}]${dateRange}${marker}`);
    lines.push(`  Path: ${sprint.path}`);
  }

  return lines.join("\n");
}

async function handleSetSprint(input: { id: number; sprint: string }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  // Update work item with iteration path
  const updated = await client.updateWorkItem(input.id, {
    iterationPath: input.sprint,
  });

  return `Successfully assigned work item #${updated.id} to sprint "${input.sprint}".`;
}

async function handleCreateSprint(input: { name: string; startDate?: string; finishDate?: string; parent?: string }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const result = await client.createIteration(
    input.name,
    input.startDate,
    input.finishDate,
    config.defaultProject,
    input.parent
  );

  const dateInfo = input.startDate && input.finishDate
    ? ` (${input.startDate} to ${input.finishDate})`
    : "";

  const parentInfo = input.parent ? ` under "${input.parent}"` : "";

  return `Successfully created sprint "${result.name}"${parentInfo}${dateInfo}\nPath: ${result.path}`;
}

async function handleDeleteSprint(input: { path: string; reclassifyId?: string }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  await client.deleteIteration(
    input.path,
    input.reclassifyId,
    config.defaultProject
  );

  return `Successfully deleted sprint "${input.path}".`;
}

// Dispatcher for consolidated sprints tool
export async function handleSprints(input: SprintsInput): Promise<string> {
  switch (input.action) {
    case "list":
      return handleListSprints(input);
    case "set":
      return handleSetSprint(input);
    case "create":
      return handleCreateSprint(input);
    case "delete":
      return handleDeleteSprint(input);
  }
}
