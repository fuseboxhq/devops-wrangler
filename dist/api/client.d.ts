import type { Config, Project, WorkItem, WorkItemType, CreatedWorkItem, WorkItemInput, WorkItemUpdate, Sprint, Comment, DeliveryPlan, LinkType, Tag } from "../types/index.js";
export declare class AzureDevOpsClient {
    private readonly baseUrl;
    private readonly authHeader;
    private readonly defaultProject?;
    private readonly defaultAreaPath?;
    private readonly defaultTeam?;
    constructor(config: Config);
    private request;
    validateConnection(): Promise<boolean>;
    listProjects(): Promise<Project[]>;
    getProject(projectName: string): Promise<Project | null>;
    private getProjectName;
    private getTeamName;
    getCurrentSprintPath(): Promise<string | null>;
    createWorkItem(type: WorkItemType, title: string, description?: string, parentId?: number, projectName?: string, areaPath?: string, iterationPath?: string): Promise<CreatedWorkItem>;
    listAreaPaths(projectName?: string): Promise<string[]>;
    createWorkItemsWithHierarchy(items: WorkItemInput[], projectName?: string, areaPath?: string, iterationPath?: string): Promise<CreatedWorkItem[]>;
    queryWorkItems(projectName?: string, type?: string, state?: string, limit?: number): Promise<WorkItem[]>;
    updateWorkItem(id: number, updates: WorkItemUpdate, projectName?: string): Promise<WorkItem>;
    deleteWorkItem(id: number, permanent?: boolean, projectName?: string): Promise<{
        id: number;
        deleted: boolean;
    }>;
    linkWorkItem(id: number, linkType: LinkType, target: string, comment?: string, projectName?: string): Promise<WorkItem>;
    listSprints(timeframe?: "current" | "past" | "future", projectName?: string, teamName?: string): Promise<Sprint[]>;
    createIteration(name: string, startDate?: string, finishDate?: string, projectName?: string, parentPath?: string): Promise<{
        id: string;
        name: string;
        path: string;
    }>;
    deleteIteration(path: string, reclassifyId?: string, projectName?: string): Promise<{
        deleted: boolean;
    }>;
    addComment(workItemId: number, text: string, projectName?: string, useMarkdown?: boolean): Promise<Comment>;
    listComments(workItemId: number, limit?: number, projectName?: string): Promise<Comment[]>;
    listPlans(projectName?: string): Promise<DeliveryPlan[]>;
    getPlanTimeline(planId: string, startDate?: string, endDate?: string, projectName?: string): Promise<object>;
    listTags(projectName?: string): Promise<Tag[]>;
    getWorkItemTags(id: number, projectName?: string): Promise<string[]>;
    addTags(id: number, tags: string[], projectName?: string): Promise<WorkItem>;
    removeTags(id: number, tags: string[], projectName?: string): Promise<WorkItem>;
    queryByTag(tag: string, limit?: number, projectName?: string): Promise<WorkItem[]>;
}
//# sourceMappingURL=client.d.ts.map