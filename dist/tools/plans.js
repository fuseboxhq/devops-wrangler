import { z } from "zod";
import { getConfig } from "../config/store.js";
import { AzureDevOpsClient } from "../api/client.js";
// ==================== PLANS (Consolidated) ====================
// Action schemas for discriminated union
const listPlansAction = z.object({
    action: z.literal("list"),
});
const getPlansAction = z.object({
    action: z.literal("get"),
    planId: z.string().describe("Delivery plan ID"),
    startDate: z.string().optional().describe("Timeline start date (YYYY-MM-DD)"),
    endDate: z.string().optional().describe("Timeline end date (YYYY-MM-DD)"),
});
// Consolidated plans schema
export const plansSchema = z.discriminatedUnion("action", [
    listPlansAction,
    getPlansAction,
]);
// Individual handlers (internal)
async function handleListPlans() {
    const config = getConfig();
    const client = new AzureDevOpsClient(config);
    if (!config.defaultProject) {
        return "No project set. Use ado_set_project to select a project first.";
    }
    const plans = await client.listPlans(config.defaultProject);
    if (plans.length === 0) {
        return "No delivery plans found in this project.";
    }
    const lines = [`Delivery Plans in ${config.defaultProject}:`, ""];
    for (const plan of plans) {
        lines.push(`• ${plan.name} (id: ${plan.id})`);
        if (plan.description) {
            lines.push(`  ${plan.description}`);
        }
        const createdDate = new Date(plan.createdDate).toLocaleDateString();
        lines.push(`  Created by ${plan.createdBy} on ${createdDate}`);
        lines.push("");
    }
    return lines.join("\n");
}
async function handleGetPlan(input) {
    const config = getConfig();
    const client = new AzureDevOpsClient(config);
    if (!config.defaultProject) {
        return "No project set. Use ado_set_project to select a project first.";
    }
    const timeline = await client.getPlanTimeline(input.planId, input.startDate, input.endDate, config.defaultProject);
    // Format the timeline response
    const lines = ["Delivery Plan Timeline:", ""];
    // The timeline object structure varies, so we do a best-effort format
    if (timeline && typeof timeline === "object") {
        const data = timeline;
        if (data.id) {
            lines.push(`Plan ID: ${data.id}`);
        }
        if (data.revision) {
            lines.push(`Revision: ${data.revision}`);
        }
        // Teams and iterations
        if (Array.isArray(data.teams)) {
            lines.push("");
            lines.push("Teams:");
            for (const team of data.teams) {
                const t = team;
                lines.push(`  • ${t.name || "Unknown Team"}`);
                if (Array.isArray(t.iterations)) {
                    for (const iteration of t.iterations) {
                        const iter = iteration;
                        const name = iter.name || "Unknown Iteration";
                        const start = iter.startDate ? new Date(iter.startDate).toLocaleDateString() : "N/A";
                        const end = iter.endDate ? new Date(iter.endDate).toLocaleDateString() : "N/A";
                        lines.push(`    - ${name} (${start} to ${end})`);
                        if (Array.isArray(iter.workItems)) {
                            for (const wi of iter.workItems) {
                                const item = wi;
                                lines.push(`      #${item.id}: ${item.title || "Untitled"}`);
                            }
                        }
                    }
                }
            }
        }
    }
    if (lines.length === 2) {
        lines.push("(No timeline data available)");
        lines.push("");
        lines.push("Raw data:");
        lines.push(JSON.stringify(timeline, null, 2));
    }
    return lines.join("\n");
}
// Dispatcher for consolidated plans tool
export async function handlePlans(input) {
    switch (input.action) {
        case "list":
            return handleListPlans();
        case "get":
            return handleGetPlan(input);
    }
}
//# sourceMappingURL=plans.js.map