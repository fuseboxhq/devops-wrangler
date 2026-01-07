const API_VERSION = "7.1";
export class AzureDevOpsClient {
    baseUrl;
    authHeader;
    defaultProject;
    defaultAreaPath;
    defaultTeam;
    constructor(config) {
        this.baseUrl = config.organization.replace(/\/$/, "");
        this.authHeader = `Basic ${Buffer.from(`:${config.pat}`).toString("base64")}`;
        this.defaultProject = config.defaultProject;
        this.defaultAreaPath = config.defaultAreaPath;
        this.defaultTeam = config.defaultTeam;
    }
    async request(path, options = {}) {
        const url = `${this.baseUrl}${path}${path.includes("?") ? "&" : "?"}api-version=${API_VERSION}`;
        const response = await fetch(url, {
            ...options,
            headers: {
                Authorization: this.authHeader,
                "Content-Type": "application/json-patch+json",
                ...options.headers,
            },
        });
        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage;
            try {
                const errorJson = JSON.parse(errorText);
                errorMessage = errorJson.message || errorJson.Message || errorText;
            }
            catch {
                errorMessage = errorText;
            }
            throw new Error(`Azure DevOps API error (${response.status}): ${errorMessage}`);
        }
        return response.json();
    }
    async validateConnection() {
        try {
            await this.listProjects();
            return true;
        }
        catch {
            return false;
        }
    }
    async listProjects() {
        const response = await this.request("/_apis/projects");
        return response.value.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            url: `${this.baseUrl}/${p.name}`,
        }));
    }
    async getProject(projectName) {
        try {
            const response = await this.request(`/_apis/projects/${encodeURIComponent(projectName)}`);
            return {
                id: response.id,
                name: response.name,
                description: response.description,
                url: `${this.baseUrl}/${response.name}`,
            };
        }
        catch {
            return null;
        }
    }
    getProjectName() {
        if (!this.defaultProject) {
            throw new Error("No project set. Use ado_set_project to select a project.");
        }
        return this.defaultProject;
    }
    getTeamName() {
        if (!this.defaultTeam) {
            throw new Error("No team set. Set ADO_TEAM environment variable.");
        }
        return this.defaultTeam;
    }
    async getCurrentSprintPath() {
        try {
            const sprints = await this.listSprints("current");
            if (sprints.length > 0) {
                return sprints[0].path;
            }
            return null;
        }
        catch {
            return null;
        }
    }
    async createWorkItem(type, title, description, parentId, projectName, areaPath, iterationPath) {
        const project = projectName || this.getProjectName();
        const area = areaPath || this.defaultAreaPath;
        const operations = [
            {
                op: "add",
                path: "/fields/System.Title",
                value: title,
            },
        ];
        if (area) {
            operations.push({
                op: "add",
                path: "/fields/System.AreaPath",
                value: area,
            });
        }
        if (iterationPath) {
            operations.push({
                op: "add",
                path: "/fields/System.IterationPath",
                value: iterationPath,
            });
        }
        if (description) {
            operations.push({
                op: "add",
                path: "/fields/System.Description",
                value: description,
            });
            // Enable markdown formatting for description field
            operations.push({
                op: "add",
                path: "/multilineFieldsFormat/System.Description",
                value: "Markdown",
            });
        }
        if (parentId) {
            operations.push({
                op: "add",
                path: "/relations/-",
                value: {
                    rel: "System.LinkTypes.Hierarchy-Reverse",
                    url: `${this.baseUrl}/${project}/_apis/wit/workItems/${parentId}`,
                },
            });
        }
        const encodedType = encodeURIComponent(type);
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/$${encodedType}`, {
            method: "POST",
            body: JSON.stringify(operations),
        });
        return {
            id: response.id,
            type: response.fields["System.WorkItemType"],
            title: response.fields["System.Title"],
            url: response._links.html.href,
        };
    }
    async listAreaPaths(projectName) {
        const project = projectName || this.getProjectName();
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/classificationnodes/Areas?$depth=10`);
        const paths = [];
        const collectPaths = (node, parentPath = "") => {
            const fullPath = parentPath ? `${parentPath}\\${node.name}` : node.name;
            paths.push(fullPath);
            if (node.children) {
                for (const child of node.children) {
                    collectPaths(child, fullPath);
                }
            }
        };
        collectPaths({ name: response.name, path: response.path, children: response.children });
        return paths;
    }
    async createWorkItemsWithHierarchy(items, projectName, areaPath, iterationPath) {
        const project = projectName || this.getProjectName();
        const area = areaPath || this.defaultAreaPath;
        const results = [];
        const createRecursive = async (item, parentId) => {
            const created = await this.createWorkItem(item.type, item.title, item.description, parentId, project, area, iterationPath);
            const createdItem = {
                ...created,
                children: [],
            };
            if (item.children && item.children.length > 0) {
                for (const child of item.children) {
                    const childResult = await createRecursive(child, created.id);
                    createdItem.children.push(childResult);
                }
            }
            return createdItem;
        };
        for (const item of items) {
            const result = await createRecursive(item);
            results.push(result);
        }
        return results;
    }
    async queryWorkItems(projectName, type, state, limit = 50) {
        const project = projectName || this.getProjectName();
        const conditions = [`[System.TeamProject] = '${project}'`];
        if (type) {
            conditions.push(`[System.WorkItemType] = '${type}'`);
        }
        if (state) {
            conditions.push(`[System.State] = '${state}'`);
        }
        const whereClause = `WHERE ${conditions.join(" AND ")}`;
        const query = `
      SELECT [System.Id], [System.WorkItemType], [System.Title], [System.State], [System.AssignedTo]
      FROM WorkItems
      ${whereClause}
      ORDER BY [System.CreatedDate] DESC
    `;
        const wiqlResponse = await this.request(`/${encodeURIComponent(project)}/_apis/wit/wiql`, {
            method: "POST",
            body: JSON.stringify({ query }),
            headers: {
                "Content-Type": "application/json",
            },
        });
        if (!wiqlResponse.workItems || wiqlResponse.workItems.length === 0) {
            return [];
        }
        const ids = wiqlResponse.workItems.slice(0, limit).map((wi) => wi.id);
        const batchResponse = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitemsbatch`, {
            method: "POST",
            body: JSON.stringify({
                ids,
                fields: [
                    "System.Id",
                    "System.WorkItemType",
                    "System.Title",
                    "System.State",
                    "System.AssignedTo",
                ],
            }),
            headers: {
                "Content-Type": "application/json",
            },
        });
        return batchResponse.value.map((wi) => ({
            id: wi.id,
            type: wi.fields["System.WorkItemType"],
            title: wi.fields["System.Title"],
            state: wi.fields["System.State"],
            url: wi._links?.html?.href || `${this.baseUrl}/${project}/_workitems/edit/${wi.id}`,
            assignedTo: wi.fields["System.AssignedTo"]?.displayName,
        }));
    }
    // ==================== UPDATE WORK ITEM ====================
    async updateWorkItem(id, updates, projectName) {
        const project = projectName || this.getProjectName();
        const operations = [];
        if (updates.title) {
            operations.push({ op: "add", path: "/fields/System.Title", value: updates.title });
        }
        if (updates.state) {
            operations.push({ op: "add", path: "/fields/System.State", value: updates.state });
        }
        if (updates.assignedTo) {
            operations.push({ op: "add", path: "/fields/System.AssignedTo", value: updates.assignedTo });
        }
        if (updates.description) {
            operations.push({ op: "add", path: "/fields/System.Description", value: updates.description });
            // Enable markdown formatting for description field
            operations.push({ op: "add", path: "/multilineFieldsFormat/System.Description", value: "Markdown" });
        }
        if (updates.areaPath) {
            operations.push({ op: "add", path: "/fields/System.AreaPath", value: updates.areaPath });
        }
        if (updates.iterationPath) {
            operations.push({ op: "add", path: "/fields/System.IterationPath", value: updates.iterationPath });
        }
        if (updates.storyPoints !== undefined) {
            operations.push({ op: "add", path: "/fields/Microsoft.VSTS.Scheduling.StoryPoints", value: updates.storyPoints });
        }
        if (operations.length === 0) {
            throw new Error("No updates provided");
        }
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`, {
            method: "PATCH",
            body: JSON.stringify(operations),
        });
        return {
            id: response.id,
            type: response.fields["System.WorkItemType"],
            title: response.fields["System.Title"],
            state: response.fields["System.State"],
            url: response._links.html.href,
            assignedTo: response.fields["System.AssignedTo"]?.displayName,
        };
    }
    // ==================== DELETE WORK ITEM ====================
    async deleteWorkItem(id, permanent = false, projectName) {
        const project = projectName || this.getProjectName();
        await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?destroy=${permanent}`, {
            method: "DELETE",
        });
        return { id, deleted: true };
    }
    // ==================== LINK WORK ITEM ====================
    async linkWorkItem(id, linkType, target, comment, projectName) {
        const project = projectName || this.getProjectName();
        let relationUrl;
        let relationType;
        switch (linkType) {
            case "parent":
                relationType = "System.LinkTypes.Hierarchy-Reverse";
                relationUrl = `${this.baseUrl}/${project}/_apis/wit/workItems/${target}`;
                break;
            case "child":
                relationType = "System.LinkTypes.Hierarchy-Forward";
                relationUrl = `${this.baseUrl}/${project}/_apis/wit/workItems/${target}`;
                break;
            case "related":
                relationType = "System.LinkTypes.Related";
                relationUrl = `${this.baseUrl}/${project}/_apis/wit/workItems/${target}`;
                break;
            case "pr":
                relationType = "ArtifactLink";
                relationUrl = `vstfs:///Git/PullRequestId/${project}/${target}`;
                break;
            case "commit":
                relationType = "ArtifactLink";
                relationUrl = `vstfs:///Git/Commit/${project}/${target}`;
                break;
            case "branch":
                relationType = "ArtifactLink";
                relationUrl = `vstfs:///Git/Ref/${project}/${target}`;
                break;
        }
        const operation = {
            op: "add",
            path: "/relations/-",
            value: {
                rel: relationType,
                url: relationUrl,
                attributes: comment ? { comment } : {},
            },
        };
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`, {
            method: "PATCH",
            body: JSON.stringify([operation]),
        });
        return {
            id: response.id,
            type: response.fields["System.WorkItemType"],
            title: response.fields["System.Title"],
            state: response.fields["System.State"],
            url: response._links.html.href,
            assignedTo: response.fields["System.AssignedTo"]?.displayName,
        };
    }
    // ==================== SPRINTS ====================
    async listSprints(timeframe, projectName, teamName) {
        const project = projectName || this.getProjectName();
        const team = teamName || this.getTeamName();
        const timeframeParam = timeframe ? `&$timeframe=${timeframe}` : "";
        const response = await this.request(`/${encodeURIComponent(project)}/${encodeURIComponent(team)}/_apis/work/teamsettings/iterations?${timeframeParam}`);
        return response.value.map((iter) => ({
            id: iter.id,
            name: iter.name,
            path: iter.path,
            startDate: iter.attributes.startDate,
            finishDate: iter.attributes.finishDate,
            timeframe: iter.attributes.timeFrame.toLowerCase(),
        }));
    }
    async createIteration(name, startDate, finishDate, projectName, parentPath) {
        const project = projectName || this.getProjectName();
        const body = { name };
        if (startDate || finishDate) {
            body.attributes = {};
            if (startDate)
                body.attributes.startDate = startDate;
            if (finishDate)
                body.attributes.finishDate = finishDate;
        }
        // Build URL with optional parent path for nested iterations
        let url = `/${encodeURIComponent(project)}/_apis/wit/classificationnodes/Iterations`;
        if (parentPath) {
            url += `/${encodeURIComponent(parentPath)}`;
        }
        const response = await this.request(url, {
            method: "POST",
            body: JSON.stringify(body),
            headers: { "Content-Type": "application/json" },
        });
        return {
            id: response.identifier,
            name: response.name,
            path: response.path,
        };
    }
    async deleteIteration(path, reclassifyId, projectName) {
        const project = projectName || this.getProjectName();
        // Path should be relative to the project (e.g., "Sprint 1" or "Release 1\\Sprint 1")
        const encodedPath = encodeURIComponent(path);
        const reclassifyParam = reclassifyId ? `&$reclassifyId=${reclassifyId}` : "";
        await this.request(`/${encodeURIComponent(project)}/_apis/wit/classificationnodes/Iterations/${encodedPath}?${reclassifyParam}`, {
            method: "DELETE",
        });
        return { deleted: true };
    }
    // ==================== COMMENTS ====================
    async addComment(workItemId, text, projectName, useMarkdown = true) {
        const project = projectName || this.getProjectName();
        const operations = [
            {
                op: "add",
                path: "/fields/System.History",
                value: text,
            },
        ];
        // Add markdown format specification if enabled
        if (useMarkdown) {
            operations.push({
                op: "add",
                path: "/multilineFieldsFormat/System.History",
                value: "Markdown",
            });
        }
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/${workItemId}`, {
            method: "PATCH",
            body: JSON.stringify(operations),
        });
        return {
            id: response.rev,
            workItemId: workItemId,
            text: text,
            createdBy: response.fields["System.ChangedBy"].displayName,
            createdDate: response.fields["System.ChangedDate"],
        };
    }
    async listComments(workItemId, limit = 10, projectName) {
        const project = projectName || this.getProjectName();
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workItems/${workItemId}/comments?$top=${limit}&api-version=7.1-preview.4`, {
            headers: { "Content-Type": "application/json" },
        });
        return response.comments.map((c) => ({
            id: c.id,
            workItemId: c.workItemId,
            text: c.text,
            createdBy: c.createdBy.displayName,
            createdDate: c.createdDate,
        }));
    }
    // ==================== DELIVERY PLANS ====================
    async listPlans(projectName) {
        const project = projectName || this.getProjectName();
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/work/plans`);
        return response.value.map((plan) => ({
            id: plan.id,
            name: plan.name,
            description: plan.description,
            createdBy: plan.createdByIdentity.displayName,
            createdDate: plan.createdDate,
        }));
    }
    async getPlanTimeline(planId, startDate, endDate, projectName) {
        const project = projectName || this.getProjectName();
        let queryParams = "";
        if (startDate)
            queryParams += `&startDate=${startDate}`;
        if (endDate)
            queryParams += `&endDate=${endDate}`;
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/work/plans/${planId}/deliverytimeline?${queryParams}`);
        return response;
    }
    // ==================== TAGS ====================
    async listTags(projectName) {
        const project = projectName || this.getProjectName();
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/tags`);
        return response.value.map((tag) => ({
            id: tag.id,
            name: tag.name,
            active: tag.active,
        }));
    }
    async getWorkItemTags(id, projectName) {
        const project = projectName || this.getProjectName();
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?fields=System.Tags`);
        const tagsString = response.fields["System.Tags"];
        if (!tagsString) {
            return [];
        }
        return tagsString.split(";").map((tag) => tag.trim()).filter(Boolean);
    }
    async addTags(id, tags, projectName) {
        const project = projectName || this.getProjectName();
        // Get current tags
        const currentTags = await this.getWorkItemTags(id, project);
        // Merge and deduplicate (case-insensitive)
        const tagSet = new Set(currentTags.map((t) => t.toLowerCase()));
        const newTags = [...currentTags];
        for (const tag of tags) {
            if (!tagSet.has(tag.toLowerCase())) {
                tagSet.add(tag.toLowerCase());
                newTags.push(tag);
            }
        }
        const tagsString = newTags.join("; ");
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`, {
            method: "PATCH",
            body: JSON.stringify([
                { op: "add", path: "/fields/System.Tags", value: tagsString },
            ]),
        });
        return {
            id: response.id,
            type: response.fields["System.WorkItemType"],
            title: response.fields["System.Title"],
            state: response.fields["System.State"],
            url: response._links.html.href,
            assignedTo: response.fields["System.AssignedTo"]?.displayName,
            tags: response.fields["System.Tags"]?.split(";").map((t) => t.trim()).filter(Boolean),
        };
    }
    async removeTags(id, tags, projectName) {
        const project = projectName || this.getProjectName();
        // Get current tags
        const currentTags = await this.getWorkItemTags(id, project);
        // Filter out tags to remove (case-insensitive)
        const tagsToRemoveLower = new Set(tags.map((t) => t.toLowerCase()));
        const remainingTags = currentTags.filter((t) => !tagsToRemoveLower.has(t.toLowerCase()));
        const tagsString = remainingTags.join("; ");
        const response = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`, {
            method: "PATCH",
            body: JSON.stringify([
                { op: "add", path: "/fields/System.Tags", value: tagsString },
            ]),
        });
        return {
            id: response.id,
            type: response.fields["System.WorkItemType"],
            title: response.fields["System.Title"],
            state: response.fields["System.State"],
            url: response._links.html.href,
            assignedTo: response.fields["System.AssignedTo"]?.displayName,
            tags: response.fields["System.Tags"]?.split(";").map((t) => t.trim()).filter(Boolean),
        };
    }
    async queryByTag(tag, limit = 50, projectName) {
        const project = projectName || this.getProjectName();
        const query = `
      SELECT [System.Id], [System.WorkItemType], [System.Title], [System.State], [System.AssignedTo], [System.Tags]
      FROM WorkItems
      WHERE [System.Tags] CONTAINS '${tag}'
      ORDER BY [System.CreatedDate] DESC
    `;
        const wiqlResponse = await this.request(`/${encodeURIComponent(project)}/_apis/wit/wiql`, {
            method: "POST",
            body: JSON.stringify({ query }),
            headers: { "Content-Type": "application/json" },
        });
        if (!wiqlResponse.workItems || wiqlResponse.workItems.length === 0) {
            return [];
        }
        const ids = wiqlResponse.workItems.slice(0, limit).map((wi) => wi.id);
        const batchResponse = await this.request(`/${encodeURIComponent(project)}/_apis/wit/workitemsbatch`, {
            method: "POST",
            body: JSON.stringify({
                ids,
                fields: [
                    "System.Id",
                    "System.WorkItemType",
                    "System.Title",
                    "System.State",
                    "System.AssignedTo",
                    "System.Tags",
                ],
            }),
            headers: { "Content-Type": "application/json" },
        });
        return batchResponse.value.map((wi) => ({
            id: wi.id,
            type: wi.fields["System.WorkItemType"],
            title: wi.fields["System.Title"],
            state: wi.fields["System.State"],
            url: wi._links?.html?.href || `${this.baseUrl}/${project}/_workitems/edit/${wi.id}`,
            assignedTo: wi.fields["System.AssignedTo"]?.displayName,
            tags: wi.fields["System.Tags"]?.split(";").map((t) => t.trim()).filter(Boolean),
        }));
    }
}
//# sourceMappingURL=client.js.map