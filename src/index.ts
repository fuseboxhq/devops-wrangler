#!/usr/bin/env node

import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { configureSchema, handleConfigure, getConfigStatus } from "./tools/configure.js";
import { projectsSchema, handleProjects, type ProjectsInput } from "./tools/projects.js";
import {
  createItemsSchema,
  queryItemsSchema,
  updateItemSchema,
  deleteItemSchema,
  linkItemSchema,
  commentsSchema,
  tagsSchema,
  handleCreateItems,
  handleQueryItems,
  handleUpdateItem,
  handleDeleteItem,
  handleLinkItem,
  handleComments,
  handleTags,
  type CommentsInput,
  type TagsInput,
} from "./tools/work-items.js";
import { sprintsSchema, handleSprints, type SprintsInput } from "./tools/sprints.js";
import { plansSchema, handlePlans, type PlansInput } from "./tools/plans.js";

const server = new McpServer({
  name: "devops-wrangler",
  version: "1.0.0",
});

// Tool: ado_configure
server.tool(
  "ado_configure",
  "Configure Azure DevOps connection with your PAT and organization URL",
  configureSchema.shape,
  async (args) => {
    try {
      const result = await handleConfigure(args);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_status
server.tool(
  "ado_status",
  "Check current Azure DevOps configuration status",
  {},
  async () => {
    try {
      const result = getConfigStatus();
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_projects (consolidated)
server.tool(
  "ado_projects",
  `Manage Azure DevOps projects.

Actions:
- list: List all projects in organization
- set: Set active project (requires: project)
- areas: List area paths in active project`,
  {
    action: z.enum(["list", "set", "areas"]).describe("Action to perform"),
    project: z.string().optional().describe("Project name to set as active (for set)"),
  },
  async (args) => {
    try {
      const result = await handleProjects(args as ProjectsInput);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_create_items
server.tool(
  "ado_create_items",
  "Create work items in Azure DevOps with optional hierarchy (Epic > Feature > User Story > Task). Items are assigned to the configured Area Path (board). Use addToCurrentSprint=true to add items to the active sprint.",
  createItemsSchema.shape,
  async (args) => {
    try {
      const result = await handleCreateItems(args);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_query_items
server.tool(
  "ado_query_items",
  "Query existing work items in the active Azure DevOps project",
  queryItemsSchema.shape,
  async (args) => {
    try {
      const result = await handleQueryItems(args);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_update_item
server.tool(
  "ado_update_item",
  "Update a work item's fields (title, state, assignee, description, area path, sprint, story points)",
  updateItemSchema.shape,
  async (args) => {
    try {
      const result = await handleUpdateItem(args);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_delete_item
server.tool(
  "ado_delete_item",
  "Delete a work item (moves to recycle bin by default, use permanent=true for hard delete)",
  deleteItemSchema.shape,
  async (args) => {
    try {
      const result = await handleDeleteItem(args);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_link_item
server.tool(
  "ado_link_item",
  "Link a work item to another work item, pull request, commit, or branch",
  linkItemSchema.shape,
  async (args) => {
    try {
      const result = await handleLinkItem(args);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_comments (consolidated)
server.tool(
  "ado_comments",
  `Manage work item comments.

Actions:
- add: Add comment to work item (requires: id, text)
- list: List comments on work item (requires: id, optional: limit)

Markdown Support: Azure DevOps comments support full markdown formatting including **bold**, *italic*, \`code\`, lists, headers, links, and code blocks.`,
  {
    action: z.enum(["add", "list"]).describe("Action to perform"),
    id: z.number().describe("Work item ID"),
    text: z.string().optional().describe("Comment text with markdown support (for add)"),
    limit: z.number().optional().default(10).describe("Max comments to return (for list)"),
  },
  async (args) => {
    try {
      const result = await handleComments(args as CommentsInput);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_sprints (consolidated)
server.tool(
  "ado_sprints",
  `Manage sprints/iterations.

Actions:
- list: List sprints for configured team (optional: timeframe)
- set: Assign work item to sprint (requires: id, sprint)
- create: Create a new sprint (requires: name, optional: startDate, finishDate, parent)
- delete: Delete a sprint (requires: path, optional: reclassifyId)`,
  {
    action: z.enum(["list", "set", "create", "delete"]).describe("Action to perform"),
    timeframe: z.enum(["current", "past", "future", "all"]).optional().default("all").describe("Filter by sprint timeframe (for list)"),
    id: z.number().optional().describe("Work item ID (for set)"),
    sprint: z.string().optional().describe("Sprint/iteration path or name (for set)"),
    name: z.string().optional().describe("Name of sprint to create (for create)"),
    startDate: z.string().optional().describe("Start date YYYY-MM-DD (for create)"),
    finishDate: z.string().optional().describe("End date YYYY-MM-DD (for create)"),
    parent: z.string().optional().describe("Parent iteration for nested sprints (for create)"),
    path: z.string().optional().describe("Sprint path to delete (for delete)"),
    reclassifyId: z.string().optional().describe("ID of iteration to move work items to (for delete)"),
  },
  async (args) => {
    try {
      const result = await handleSprints(args as SprintsInput);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_plans (consolidated)
server.tool(
  "ado_plans",
  `Manage delivery plans (roadmaps).

Actions:
- list: List delivery plans in project
- get: Get plan timeline details (requires: planId, optional: startDate, endDate)`,
  {
    action: z.enum(["list", "get"]).describe("Action to perform"),
    planId: z.string().optional().describe("Delivery plan ID (for get)"),
    startDate: z.string().optional().describe("Timeline start date (YYYY-MM-DD) (for get)"),
    endDate: z.string().optional().describe("Timeline end date (YYYY-MM-DD) (for get)"),
  },
  async (args) => {
    try {
      const result = await handlePlans(args as PlansInput);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

// Tool: ado_tags (consolidated)
server.tool(
  "ado_tags",
  `Manage work item tags in Azure DevOps.

Actions:
- list: List all tags in the project (no additional params)
- add: Add tags to a work item (requires: id, tags)
- remove: Remove tags from a work item (requires: id, tags)
- query: Find work items by tag (requires: tag, optional: limit)`,
  {
    action: z.enum(["list", "add", "remove", "query"]).describe("Action to perform"),
    id: z.number().optional().describe("Work item ID (for add, remove)"),
    tags: z.array(z.string()).optional().describe("Tags to add/remove (for add, remove)"),
    tag: z.string().optional().describe("Tag to search for (for query)"),
    limit: z.number().optional().default(50).describe("Max results (for query)"),
  },
  async (args) => {
    try {
      const result = await handleTags(args as TagsInput);
      return { content: [{ type: "text", text: result }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
