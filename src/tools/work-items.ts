import { z } from "zod";
import { getConfig } from "../config/store.js";
import { AzureDevOpsClient } from "../api/client.js";
import type { WorkItemInput, CreatedWorkItem, LinkType } from "../types/index.js";

const workItemTypeSchema = z.enum(["Epic", "Feature", "User Story", "Task", "Bug"]);

const workItemInputSchema: z.ZodType<WorkItemInput> = z.object({
  type: workItemTypeSchema,
  title: z.string().min(1),
  description: z.string().optional(),
  children: z.lazy(() => z.array(workItemInputSchema)).optional(),
});

export const createItemsSchema = z.object({
  items: z.array(workItemInputSchema).min(1).describe("Work items to create with optional nested children"),
  addToCurrentSprint: z.boolean().optional().describe("Add items to the current sprint/iteration"),
});

export const queryItemsSchema = z.object({
  type: workItemTypeSchema.optional().describe("Filter by work item type"),
  state: z.string().optional().describe("Filter by state (e.g., 'Active', 'Closed')"),
  limit: z.number().min(1).max(200).default(50).describe("Maximum number of items to return"),
});

export type CreateItemsInput = z.infer<typeof createItemsSchema>;
export type QueryItemsInput = z.infer<typeof queryItemsSchema>;

function formatCreatedItems(items: CreatedWorkItem[], indent: number = 0): string[] {
  const lines: string[] = [];
  const prefix = "  ".repeat(indent);

  for (const item of items) {
    lines.push(`${prefix}• ${item.type} #${item.id}: ${item.title}`);
    lines.push(`${prefix}  URL: ${item.url}`);

    if (item.children && item.children.length > 0) {
      lines.push(...formatCreatedItems(item.children, indent + 1));
    }
  }

  return lines;
}

function countItems(items: CreatedWorkItem[]): number {
  let count = 0;
  for (const item of items) {
    count += 1;
    if (item.children) {
      count += countItems(item.children);
    }
  }
  return count;
}

export async function handleCreateItems(input: CreateItemsInput): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  // Get current sprint path if requested
  let iterationPath: string | undefined;
  if (input.addToCurrentSprint) {
    const currentSprint = await client.getCurrentSprintPath();
    if (currentSprint) {
      iterationPath = currentSprint;
    }
  }

  const created = await client.createWorkItemsWithHierarchy(
    input.items,
    undefined,
    undefined,
    iterationPath
  );

  const totalCount = countItems(created);
  const lines = [
    `Successfully created ${totalCount} work item(s):`,
    "",
    ...formatCreatedItems(created),
  ];

  if (iterationPath) {
    lines.push("");
    lines.push(`Added to sprint: ${iterationPath}`);
  }

  return lines.join("\n");
}

export async function handleQueryItems(input: QueryItemsInput): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const items = await client.queryWorkItems(
    config.defaultProject,
    input.type,
    input.state,
    input.limit
  );

  if (items.length === 0) {
    return "No work items found matching your criteria.";
  }

  const lines = [`Found ${items.length} work item(s):`, ""];

  for (const item of items) {
    const assignee = item.assignedTo ? ` (${item.assignedTo})` : "";
    lines.push(`• #${item.id} [${item.type}] ${item.title}`);
    lines.push(`  State: ${item.state}${assignee}`);
    lines.push(`  URL: ${item.url}`);
    lines.push("");
  }

  return lines.join("\n");
}

// Update work item schema and handler
export const updateItemSchema = z.object({
  id: z.number().describe("Work item ID"),
  title: z.string().optional().describe("New title"),
  state: z.string().optional().describe("New state (e.g., 'Active', 'Closed')"),
  assignedTo: z.string().optional().describe("Assign to email address"),
  description: z.string().optional().describe("New description"),
  areaPath: z.string().optional().describe("New area path"),
  iterationPath: z.string().optional().describe("Sprint/iteration path"),
  storyPoints: z.number().optional().describe("Story points (for User Story, Bug)"),
});

export type UpdateItemInput = z.infer<typeof updateItemSchema>;

export async function handleUpdateItem(input: UpdateItemInput): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const { id, ...updates } = input;

  // Check if any updates provided
  const hasUpdates = Object.values(updates).some(v => v !== undefined);
  if (!hasUpdates) {
    return "No updates provided. Specify at least one field to update.";
  }

  const updated = await client.updateWorkItem(id, updates);

  const lines = [
    `Successfully updated work item #${updated.id}:`,
    "",
    `• Type: ${updated.type}`,
    `• Title: ${updated.title}`,
    `• State: ${updated.state}`,
    updated.assignedTo ? `• Assigned To: ${updated.assignedTo}` : "",
    `• URL: ${updated.url}`,
  ].filter(Boolean);

  return lines.join("\n");
}

// Delete work item schema and handler
export const deleteItemSchema = z.object({
  id: z.number().describe("Work item ID to delete"),
  permanent: z.boolean().default(false).describe("Permanently delete (DANGER: cannot be undone)"),
});

export type DeleteItemInput = z.infer<typeof deleteItemSchema>;

export async function handleDeleteItem(input: DeleteItemInput): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const result = await client.deleteWorkItem(input.id, input.permanent);

  if (input.permanent) {
    return `⚠️ Work item #${result.id} has been PERMANENTLY deleted. This cannot be undone.`;
  }

  return `Work item #${result.id} has been moved to the recycle bin. It can be restored from Azure DevOps.`;
}

// Link work item schema and handler
const linkTypeSchema = z.enum(["parent", "child", "related", "pr", "commit", "branch"]);

export const linkItemSchema = z.object({
  id: z.number().describe("Work item ID"),
  linkType: linkTypeSchema.describe("Type of link to create"),
  target: z.string().describe("Target work item ID, PR number, commit SHA, or branch name"),
  comment: z.string().optional().describe("Link comment"),
});

export type LinkItemInput = z.infer<typeof linkItemSchema>;

export async function handleLinkItem(input: LinkItemInput): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const updated = await client.linkWorkItem(
    input.id,
    input.linkType as LinkType,
    input.target,
    input.comment
  );

  const linkTypeNames: Record<string, string> = {
    parent: "parent work item",
    child: "child work item",
    related: "related work item",
    pr: "pull request",
    commit: "commit",
    branch: "branch",
  };

  return `Successfully linked work item #${updated.id} to ${linkTypeNames[input.linkType]} "${input.target}".`;
}

// ==================== COMMENTS (Consolidated) ====================

// Action schemas for discriminated union
const addCommentAction = z.object({
  action: z.literal("add"),
  id: z.number().describe("Work item ID"),
  text: z.string().min(1).describe("Comment text"),
});

const listCommentsAction = z.object({
  action: z.literal("list"),
  id: z.number().describe("Work item ID"),
  limit: z.number().min(1).max(100).default(10).describe("Max comments to return"),
});

// Consolidated comments schema
export const commentsSchema = z.discriminatedUnion("action", [
  addCommentAction,
  listCommentsAction,
]);

export type CommentsInput = z.infer<typeof commentsSchema>;

// Individual handlers (internal)
async function handleAddComment(input: { id: number; text: string }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const comment = await client.addComment(input.id, input.text);

  return `Comment added to work item #${input.id}:\n\n"${comment.text}"\n\nPosted by ${comment.createdBy} on ${new Date(comment.createdDate).toLocaleDateString()}`;
}

async function handleListComments(input: { id: number; limit: number }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const comments = await client.listComments(input.id, input.limit);

  if (comments.length === 0) {
    return `No comments found on work item #${input.id}.`;
  }

  const lines = [`Comments on work item #${input.id}:`, ""];

  for (const comment of comments) {
    const date = new Date(comment.createdDate).toLocaleDateString();
    lines.push(`[${date}] ${comment.createdBy}:`);
    lines.push(`  ${comment.text}`);
    lines.push("");
  }

  return lines.join("\n");
}

// Dispatcher for consolidated comments tool
export async function handleComments(input: CommentsInput): Promise<string> {
  switch (input.action) {
    case "add":
      return handleAddComment(input);
    case "list":
      return handleListComments(input);
  }
}

// ==================== TAGS (Consolidated) ====================

// Action schemas for discriminated union
const listTagsAction = z.object({
  action: z.literal("list"),
});

const addTagsAction = z.object({
  action: z.literal("add"),
  id: z.number().describe("Work item ID"),
  tags: z.array(z.string()).min(1).describe("Tags to add"),
});

const removeTagsAction = z.object({
  action: z.literal("remove"),
  id: z.number().describe("Work item ID"),
  tags: z.array(z.string()).min(1).describe("Tags to remove"),
});

const queryTagsAction = z.object({
  action: z.literal("query"),
  tag: z.string().min(1).describe("Tag to search for"),
  limit: z.number().min(1).max(200).default(50).describe("Max results"),
});

// Consolidated tags schema
export const tagsSchema = z.discriminatedUnion("action", [
  listTagsAction,
  addTagsAction,
  removeTagsAction,
  queryTagsAction,
]);

export type TagsInput = z.infer<typeof tagsSchema>;

// Individual handlers (internal)
async function handleListTags(): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const tags = await client.listTags(config.defaultProject);

  if (tags.length === 0) {
    return `No tags found in ${config.defaultProject}.`;
  }

  const lines = [`Tags in ${config.defaultProject}:`, ""];

  for (const tag of tags) {
    const status = tag.active ? "" : " (inactive)";
    lines.push(`• ${tag.name}${status}`);
  }

  return lines.join("\n");
}

async function handleAddTags(input: { id: number; tags: string[] }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const updated = await client.addTags(input.id, input.tags);

  const tagList = updated.tags?.join(", ") || "(none)";
  return `Successfully added tags to work item #${updated.id}.\n\nCurrent tags: ${tagList}`;
}

async function handleRemoveTags(input: { id: number; tags: string[] }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const updated = await client.removeTags(input.id, input.tags);

  const tagList = updated.tags?.length ? updated.tags.join(", ") : "(none)";
  return `Successfully removed tags from work item #${updated.id}.\n\nRemaining tags: ${tagList}`;
}

async function handleQueryByTag(input: { tag: string; limit: number }): Promise<string> {
  const config = getConfig();
  const client = new AzureDevOpsClient(config);

  if (!config.defaultProject) {
    return "No project set. Use ado_set_project to select a project first.";
  }

  const items = await client.queryByTag(input.tag, input.limit);

  if (items.length === 0) {
    return `No work items found with tag "${input.tag}".`;
  }

  const lines = [`Work items with tag "${input.tag}" (${items.length}):`, ""];

  for (const item of items) {
    const tagList = item.tags?.join(", ") || "";
    lines.push(`• #${item.id} [${item.type}] ${item.title}`);
    lines.push(`  State: ${item.state}`);
    if (tagList) {
      lines.push(`  Tags: ${tagList}`);
    }
    lines.push(`  URL: ${item.url}`);
    lines.push("");
  }

  return lines.join("\n");
}

// Dispatcher for consolidated tags tool
export async function handleTags(input: TagsInput): Promise<string> {
  switch (input.action) {
    case "list":
      return handleListTags();
    case "add":
      return handleAddTags(input);
    case "remove":
      return handleRemoveTags(input);
    case "query":
      return handleQueryByTag(input);
  }
}
