import type { Config, Project, WorkItem, WorkItemType, CreatedWorkItem, WorkItemInput, WorkItemUpdate, Sprint, Comment, DeliveryPlan, LinkType, Tag } from "../types/index.js";

const API_VERSION = "7.1";

export class AzureDevOpsClient {
  private readonly baseUrl: string;
  private readonly authHeader: string;
  private readonly defaultProject?: string;
  private readonly defaultAreaPath?: string;
  private readonly defaultTeam?: string;

  constructor(config: Config) {
    this.baseUrl = config.organization.replace(/\/$/, "");
    this.authHeader = `Basic ${Buffer.from(`:${config.pat}`).toString("base64")}`;
    this.defaultProject = config.defaultProject;
    this.defaultAreaPath = config.defaultAreaPath;
    this.defaultTeam = config.defaultTeam;
  }

  private async request<T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> {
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
      let errorMessage: string;
      try {
        const errorJson = JSON.parse(errorText);
        errorMessage = errorJson.message || errorJson.Message || errorText;
      } catch {
        errorMessage = errorText;
      }
      throw new Error(`Azure DevOps API error (${response.status}): ${errorMessage}`);
    }

    return response.json() as Promise<T>;
  }

  async validateConnection(): Promise<boolean> {
    try {
      await this.listProjects();
      return true;
    } catch {
      return false;
    }
  }

  async listProjects(): Promise<Project[]> {
    interface ProjectsResponse {
      value: Array<{
        id: string;
        name: string;
        description?: string;
        url: string;
      }>;
    }

    const response = await this.request<ProjectsResponse>("/_apis/projects");

    return response.value.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      url: `${this.baseUrl}/${p.name}`,
    }));
  }

  async getProject(projectName: string): Promise<Project | null> {
    try {
      interface ProjectResponse {
        id: string;
        name: string;
        description?: string;
        url: string;
      }

      const response = await this.request<ProjectResponse>(
        `/_apis/projects/${encodeURIComponent(projectName)}`
      );

      return {
        id: response.id,
        name: response.name,
        description: response.description,
        url: `${this.baseUrl}/${response.name}`,
      };
    } catch {
      return null;
    }
  }

  private getProjectName(): string {
    if (!this.defaultProject) {
      throw new Error("No project set. Use ado_set_project to select a project.");
    }
    return this.defaultProject;
  }

  private getTeamName(): string {
    if (!this.defaultTeam) {
      throw new Error("No team set. Set ADO_TEAM environment variable.");
    }
    return this.defaultTeam;
  }

  async getCurrentSprintPath(): Promise<string | null> {
    try {
      const sprints = await this.listSprints("current");
      if (sprints.length > 0) {
        return sprints[0].path;
      }
      return null;
    } catch {
      return null;
    }
  }

  async createWorkItem(
    type: WorkItemType,
    title: string,
    description?: string,
    parentId?: number,
    projectName?: string,
    areaPath?: string,
    iterationPath?: string
  ): Promise<CreatedWorkItem> {
    const project = projectName || this.getProjectName();
    const area = areaPath || this.defaultAreaPath;

    interface PatchOperation {
      op: string;
      path: string;
      value: string | { url: string; rel: string };
    }

    const operations: PatchOperation[] = [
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

    interface WorkItemResponse {
      id: number;
      fields: {
        "System.Title": string;
        "System.WorkItemType": string;
      };
      _links: {
        html: {
          href: string;
        };
      };
    }

    const response = await this.request<WorkItemResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/$${encodedType}`,
      {
        method: "POST",
        body: JSON.stringify(operations),
      }
    );

    return {
      id: response.id,
      type: response.fields["System.WorkItemType"] as WorkItemType,
      title: response.fields["System.Title"],
      url: response._links.html.href,
    };
  }

  async listAreaPaths(projectName?: string): Promise<string[]> {
    const project = projectName || this.getProjectName();

    interface ClassificationNode {
      name: string;
      path: string;
      children?: ClassificationNode[];
    }

    interface AreaPathResponse {
      name: string;
      path: string;
      children?: ClassificationNode[];
    }

    const response = await this.request<AreaPathResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/classificationnodes/Areas?$depth=10`
    );

    const paths: string[] = [];

    const collectPaths = (node: ClassificationNode, parentPath: string = "") => {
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

  async createWorkItemsWithHierarchy(
    items: WorkItemInput[],
    projectName?: string,
    areaPath?: string,
    iterationPath?: string
  ): Promise<CreatedWorkItem[]> {
    const project = projectName || this.getProjectName();
    const area = areaPath || this.defaultAreaPath;
    const results: CreatedWorkItem[] = [];

    const createRecursive = async (
      item: WorkItemInput,
      parentId?: number
    ): Promise<CreatedWorkItem> => {
      const created = await this.createWorkItem(
        item.type,
        item.title,
        item.description,
        parentId,
        project,
        area,
        iterationPath
      );

      const createdItem: CreatedWorkItem = {
        ...created,
        children: [],
      };

      if (item.children && item.children.length > 0) {
        for (const child of item.children) {
          const childResult = await createRecursive(child, created.id);
          createdItem.children!.push(childResult);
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

  async queryWorkItems(
    projectName?: string,
    type?: string,
    state?: string,
    limit: number = 50
  ): Promise<WorkItem[]> {
    const project = projectName || this.getProjectName();

    const conditions: string[] = [`[System.TeamProject] = '${project}'`];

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

    interface WiqlResponse {
      workItems: Array<{ id: number; url: string }>;
    }

    const wiqlResponse = await this.request<WiqlResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/wiql`,
      {
        method: "POST",
        body: JSON.stringify({ query }),
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (!wiqlResponse.workItems || wiqlResponse.workItems.length === 0) {
      return [];
    }

    const ids = wiqlResponse.workItems.slice(0, limit).map((wi) => wi.id);

    interface WorkItemsBatchResponse {
      value: Array<{
        id: number;
        fields: {
          "System.WorkItemType": string;
          "System.Title": string;
          "System.State": string;
          "System.AssignedTo"?: { displayName: string };
        };
        _links: {
          html: { href: string };
        };
        relations?: Array<{
          rel: string;
          url: string;
        }>;
      }>;
    }

    const batchResponse = await this.request<WorkItemsBatchResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitemsbatch`,
      {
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
      }
    );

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

  async updateWorkItem(
    id: number,
    updates: WorkItemUpdate,
    projectName?: string
  ): Promise<WorkItem> {
    const project = projectName || this.getProjectName();

    interface PatchOperation {
      op: string;
      path: string;
      value: string | number;
    }

    const operations: PatchOperation[] = [];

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

    interface WorkItemResponse {
      id: number;
      fields: {
        "System.WorkItemType": string;
        "System.Title": string;
        "System.State": string;
        "System.AssignedTo"?: { displayName: string };
      };
      _links: { html: { href: string } };
    }

    const response = await this.request<WorkItemResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify(operations),
      }
    );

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

  async deleteWorkItem(
    id: number,
    permanent: boolean = false,
    projectName?: string
  ): Promise<{ id: number; deleted: boolean }> {
    const project = projectName || this.getProjectName();

    await this.request<void>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?destroy=${permanent}`,
      {
        method: "DELETE",
      }
    );

    return { id, deleted: true };
  }

  // ==================== LINK WORK ITEM ====================

  async linkWorkItem(
    id: number,
    linkType: LinkType,
    target: string,
    comment?: string,
    projectName?: string
  ): Promise<WorkItem> {
    const project = projectName || this.getProjectName();

    let relationUrl: string;
    let relationType: string;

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

    interface WorkItemResponse {
      id: number;
      fields: {
        "System.WorkItemType": string;
        "System.Title": string;
        "System.State": string;
        "System.AssignedTo"?: { displayName: string };
      };
      _links: { html: { href: string } };
    }

    const response = await this.request<WorkItemResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify([operation]),
      }
    );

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

  async listSprints(
    timeframe?: "current" | "past" | "future",
    projectName?: string,
    teamName?: string
  ): Promise<Sprint[]> {
    const project = projectName || this.getProjectName();
    const team = teamName || this.getTeamName();

    const timeframeParam = timeframe ? `&$timeframe=${timeframe}` : "";

    interface IterationResponse {
      value: Array<{
        id: string;
        name: string;
        path: string;
        attributes: {
          startDate?: string;
          finishDate?: string;
          timeFrame: string;
        };
      }>;
    }

    const response = await this.request<IterationResponse>(
      `/${encodeURIComponent(project)}/${encodeURIComponent(team)}/_apis/work/teamsettings/iterations?${timeframeParam}`
    );

    return response.value.map((iter) => ({
      id: iter.id,
      name: iter.name,
      path: iter.path,
      startDate: iter.attributes.startDate,
      finishDate: iter.attributes.finishDate,
      timeframe: iter.attributes.timeFrame.toLowerCase() as "past" | "current" | "future",
    }));
  }

  async createIteration(
    name: string,
    startDate?: string,
    finishDate?: string,
    projectName?: string,
    parentPath?: string
  ): Promise<{ id: string; name: string; path: string }> {
    const project = projectName || this.getProjectName();

    interface IterationBody {
      name: string;
      attributes?: {
        startDate?: string;
        finishDate?: string;
      };
    }

    const body: IterationBody = { name };

    if (startDate || finishDate) {
      body.attributes = {};
      if (startDate) body.attributes.startDate = startDate;
      if (finishDate) body.attributes.finishDate = finishDate;
    }

    interface IterationResponse {
      id: number;
      identifier: string;
      name: string;
      path: string;
    }

    // Build URL with optional parent path for nested iterations
    let url = `/${encodeURIComponent(project)}/_apis/wit/classificationnodes/Iterations`;
    if (parentPath) {
      url += `/${encodeURIComponent(parentPath)}`;
    }

    const response = await this.request<IterationResponse>(
      url,
      {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      }
    );

    return {
      id: response.identifier,
      name: response.name,
      path: response.path,
    };
  }

  async deleteIteration(
    path: string,
    reclassifyId?: string,
    projectName?: string
  ): Promise<{ deleted: boolean }> {
    const project = projectName || this.getProjectName();

    // Path should be relative to the project (e.g., "Sprint 1" or "Release 1\\Sprint 1")
    const encodedPath = encodeURIComponent(path);
    const reclassifyParam = reclassifyId ? `&$reclassifyId=${reclassifyId}` : "";

    await this.request<void>(
      `/${encodeURIComponent(project)}/_apis/wit/classificationnodes/Iterations/${encodedPath}?${reclassifyParam}`,
      {
        method: "DELETE",
      }
    );

    return { deleted: true };
  }

  // ==================== COMMENTS ====================

  async addComment(
    workItemId: number,
    text: string,
    projectName?: string,
    useMarkdown: boolean = true
  ): Promise<Comment> {
    const project = projectName || this.getProjectName();

    // Use the work item PATCH API with System.History to support markdown formatting
    // The comments API doesn't support format specification
    interface PatchOperation {
      op: string;
      path: string;
      value: string;
    }

    const operations: PatchOperation[] = [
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

    interface WorkItemResponse {
      id: number;
      rev: number;
      fields: {
        "System.ChangedBy": { displayName: string };
        "System.ChangedDate": string;
      };
    }

    const response = await this.request<WorkItemResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/${workItemId}`,
      {
        method: "PATCH",
        body: JSON.stringify(operations),
      }
    );

    return {
      id: response.rev,
      workItemId: workItemId,
      text: text,
      createdBy: response.fields["System.ChangedBy"].displayName,
      createdDate: response.fields["System.ChangedDate"],
    };
  }

  async listComments(
    workItemId: number,
    limit: number = 10,
    projectName?: string
  ): Promise<Comment[]> {
    const project = projectName || this.getProjectName();

    interface CommentsResponse {
      comments: Array<{
        id: number;
        workItemId: number;
        text: string;
        createdBy: { displayName: string };
        createdDate: string;
      }>;
    }

    const response = await this.request<CommentsResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workItems/${workItemId}/comments?$top=${limit}&api-version=7.1-preview.4`,
      {
        headers: { "Content-Type": "application/json" },
      }
    );

    return response.comments.map((c) => ({
      id: c.id,
      workItemId: c.workItemId,
      text: c.text,
      createdBy: c.createdBy.displayName,
      createdDate: c.createdDate,
    }));
  }

  // ==================== DELIVERY PLANS ====================

  async listPlans(projectName?: string): Promise<DeliveryPlan[]> {
    const project = projectName || this.getProjectName();

    interface PlansResponse {
      value: Array<{
        id: string;
        name: string;
        description?: string;
        createdByIdentity: { displayName: string };
        createdDate: string;
      }>;
    }

    const response = await this.request<PlansResponse>(
      `/${encodeURIComponent(project)}/_apis/work/plans`
    );

    return response.value.map((plan) => ({
      id: plan.id,
      name: plan.name,
      description: plan.description,
      createdBy: plan.createdByIdentity.displayName,
      createdDate: plan.createdDate,
    }));
  }

  async getPlanTimeline(
    planId: string,
    startDate?: string,
    endDate?: string,
    projectName?: string
  ): Promise<object> {
    const project = projectName || this.getProjectName();

    let queryParams = "";
    if (startDate) queryParams += `&startDate=${startDate}`;
    if (endDate) queryParams += `&endDate=${endDate}`;

    const response = await this.request<object>(
      `/${encodeURIComponent(project)}/_apis/work/plans/${planId}/deliverytimeline?${queryParams}`
    );

    return response;
  }

  // ==================== TAGS ====================

  async listTags(projectName?: string): Promise<Tag[]> {
    const project = projectName || this.getProjectName();

    interface TagsResponse {
      value: Array<{
        id: string;
        name: string;
        active: boolean;
      }>;
    }

    const response = await this.request<TagsResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/tags`
    );

    return response.value.map((tag) => ({
      id: tag.id,
      name: tag.name,
      active: tag.active,
    }));
  }

  async getWorkItemTags(id: number, projectName?: string): Promise<string[]> {
    const project = projectName || this.getProjectName();

    interface WorkItemResponse {
      fields: {
        "System.Tags"?: string;
      };
    }

    const response = await this.request<WorkItemResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/${id}?fields=System.Tags`
    );

    const tagsString = response.fields["System.Tags"];
    if (!tagsString) {
      return [];
    }

    return tagsString.split(";").map((tag) => tag.trim()).filter(Boolean);
  }

  async addTags(id: number, tags: string[], projectName?: string): Promise<WorkItem> {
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

    interface WorkItemResponse {
      id: number;
      fields: {
        "System.WorkItemType": string;
        "System.Title": string;
        "System.State": string;
        "System.AssignedTo"?: { displayName: string };
        "System.Tags"?: string;
      };
      _links: { html: { href: string } };
    }

    const response = await this.request<WorkItemResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify([
          { op: "add", path: "/fields/System.Tags", value: tagsString },
        ]),
      }
    );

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

  async removeTags(id: number, tags: string[], projectName?: string): Promise<WorkItem> {
    const project = projectName || this.getProjectName();

    // Get current tags
    const currentTags = await this.getWorkItemTags(id, project);

    // Filter out tags to remove (case-insensitive)
    const tagsToRemoveLower = new Set(tags.map((t) => t.toLowerCase()));
    const remainingTags = currentTags.filter((t) => !tagsToRemoveLower.has(t.toLowerCase()));

    const tagsString = remainingTags.join("; ");

    interface WorkItemResponse {
      id: number;
      fields: {
        "System.WorkItemType": string;
        "System.Title": string;
        "System.State": string;
        "System.AssignedTo"?: { displayName: string };
        "System.Tags"?: string;
      };
      _links: { html: { href: string } };
    }

    const response = await this.request<WorkItemResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitems/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify([
          { op: "add", path: "/fields/System.Tags", value: tagsString },
        ]),
      }
    );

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

  async queryByTag(tag: string, limit: number = 50, projectName?: string): Promise<WorkItem[]> {
    const project = projectName || this.getProjectName();

    const query = `
      SELECT [System.Id], [System.WorkItemType], [System.Title], [System.State], [System.AssignedTo], [System.Tags]
      FROM WorkItems
      WHERE [System.Tags] CONTAINS '${tag}'
      ORDER BY [System.CreatedDate] DESC
    `;

    interface WiqlResponse {
      workItems: Array<{ id: number; url: string }>;
    }

    const wiqlResponse = await this.request<WiqlResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/wiql`,
      {
        method: "POST",
        body: JSON.stringify({ query }),
        headers: { "Content-Type": "application/json" },
      }
    );

    if (!wiqlResponse.workItems || wiqlResponse.workItems.length === 0) {
      return [];
    }

    const ids = wiqlResponse.workItems.slice(0, limit).map((wi) => wi.id);

    interface WorkItemsBatchResponse {
      value: Array<{
        id: number;
        fields: {
          "System.WorkItemType": string;
          "System.Title": string;
          "System.State": string;
          "System.AssignedTo"?: { displayName: string };
          "System.Tags"?: string;
        };
        _links: { html: { href: string } };
      }>;
    }

    const batchResponse = await this.request<WorkItemsBatchResponse>(
      `/${encodeURIComponent(project)}/_apis/wit/workitemsbatch`,
      {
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
      }
    );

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
