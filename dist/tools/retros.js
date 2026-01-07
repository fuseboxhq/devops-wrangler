import { z } from "zod";
import { getConfig } from "../config/store.js";
import { AzureDevOpsClient } from "../api/client.js";
// ==================== RETROS (Consolidated) ====================
// Action schemas for discriminated union
const discoverRetrosAction = z.object({
    action: z.literal("discover"),
    team: z.string().optional().describe("Team ID to search with team scope"),
});
const listRetrosAction = z.object({
    action: z.literal("list"),
    team: z.string().optional().describe("Team ID to filter by"),
});
const getRetroAction = z.object({
    action: z.literal("get"),
    boardId: z.string().describe("Retrospective board ID"),
    team: z.string().optional().describe("Team ID (helps find team-scoped boards)"),
});
const addFeedbackAction = z.object({
    action: z.literal("add_feedback"),
    boardId: z.string().describe("Retrospective board ID"),
    columnId: z.string().describe("Column ID to add feedback to"),
    text: z.string().min(1).describe("Feedback text"),
    isAnonymous: z.boolean().default(true).describe("Post anonymously"),
});
const voteFeedbackAction = z.object({
    action: z.literal("vote"),
    itemId: z.string().describe("Feedback item ID"),
    voteAction: z.enum(["upvote", "remove"]).describe("Vote action"),
});
// Consolidated retros schema
export const retrosSchema = z.discriminatedUnion("action", [
    discoverRetrosAction,
    listRetrosAction,
    getRetroAction,
    addFeedbackAction,
    voteFeedbackAction,
]);
// Individual handlers (internal)
async function handleDiscoverRetros(input) {
    const config = getConfig();
    const client = new AzureDevOpsClient(config);
    if (!config.defaultProject) {
        return "No project set. Use ado_set_project to select a project first.";
    }
    const collections = await client.discoverRetroCollections(config.defaultProject, input.team);
    if (collections.length === 0) {
        let msg = `No retrospective data collections found in ${config.defaultProject}.`;
        if (!input.team) {
            msg += `\n\nTip: Try providing a team ID to search team-scoped data.\nUse: action: "discover", team: "<team-id>"`;
        }
        msg += `\n\nThis could mean:\n- The retrospectives extension is not installed\n- No retrospectives have been created yet\n- The collection names are different than expected`;
        return msg;
    }
    const lines = [`Found retrospective collections in ${config.defaultProject}:`, ""];
    for (const col of collections) {
        lines.push(`• ${col}`);
    }
    return lines.join("\n");
}
async function handleListRetros(input) {
    const config = getConfig();
    const client = new AzureDevOpsClient(config);
    if (!config.defaultProject) {
        return "No project set. Use ado_set_project to select a project first.";
    }
    const boards = await client.listRetrospectives(input.team, config.defaultProject);
    if (boards.length === 0) {
        return `No retrospective boards found.\n\nNote: This uses the ms-devlabs.team-retrospectives extension.\nIf you have retrospectives, try using action: "discover" to debug.`;
    }
    const lines = [`Retrospective Boards:`, ""];
    for (const board of boards) {
        const date = new Date(board.createdDate).toLocaleDateString();
        const archived = board.isArchived ? " [ARCHIVED]" : "";
        lines.push(`• ${board.title} (id: ${board.id})${archived}`);
        lines.push(`  Created: ${date}`);
        if (board.columns.length > 0) {
            const columnNames = board.columns.map((c) => c.title).join(", ");
            lines.push(`  Columns: ${columnNames}`);
        }
        lines.push("");
    }
    return lines.join("\n");
}
async function handleGetRetro(input) {
    const config = getConfig();
    const client = new AzureDevOpsClient(config);
    if (!config.defaultProject) {
        return "No project set. Use ado_set_project to select a project first.";
    }
    const board = await client.getRetrospective(input.boardId, config.defaultProject, input.team);
    if (!board) {
        return `Retrospective board "${input.boardId}" not found.`;
    }
    const feedbackItems = await client.getFeedbackItems(input.boardId, config.defaultProject, input.team);
    const lines = [`Retrospective: ${board.title}`, ""];
    if (board.columns.length === 0) {
        lines.push("(No columns configured)");
    }
    else {
        for (const column of board.columns) {
            lines.push(`## ${column.title}`);
            const columnItems = feedbackItems.filter((item) => item.columnId === column.id);
            if (columnItems.length === 0) {
                lines.push("  (No feedback items)");
            }
            else {
                for (const item of columnItems) {
                    const votes = item.votes > 0 ? ` (${item.votes} vote${item.votes !== 1 ? "s" : ""})` : "";
                    const author = item.isAnonymous || !item.createdBy ? "" : ` - ${item.createdBy}`;
                    lines.push(`  • ${item.text}${votes}${author}`);
                }
            }
            lines.push("");
        }
    }
    return lines.join("\n");
}
async function handleAddFeedback(input) {
    const config = getConfig();
    const client = new AzureDevOpsClient(config);
    if (!config.defaultProject) {
        return "No project set. Use ado_set_project to select a project first.";
    }
    const item = await client.addFeedbackItem(input.boardId, input.columnId, input.text, input.isAnonymous, config.defaultProject);
    const anonymousText = input.isAnonymous ? " (anonymous)" : "";
    return `Feedback added${anonymousText}:\n\n"${item.text}"\n\nItem ID: ${item.id}`;
}
async function handleVoteFeedback(input) {
    const config = getConfig();
    const client = new AzureDevOpsClient(config);
    if (!config.defaultProject) {
        return "No project set. Use ado_set_project to select a project first.";
    }
    const item = await client.voteFeedback(input.itemId, input.voteAction, config.defaultProject);
    if (!item) {
        return `Feedback item "${input.itemId}" not found.`;
    }
    const actionText = input.voteAction === "upvote" ? "Upvoted" : "Removed vote from";
    return `${actionText} feedback item.\n\nCurrent votes: ${item.votes}`;
}
// Dispatcher for consolidated retros tool
export async function handleRetros(input) {
    switch (input.action) {
        case "discover":
            return handleDiscoverRetros(input);
        case "list":
            return handleListRetros(input);
        case "get":
            return handleGetRetro(input);
        case "add_feedback":
            return handleAddFeedback(input);
        case "vote":
            return handleVoteFeedback(input);
    }
}
//# sourceMappingURL=retros.js.map