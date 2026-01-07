export interface Config {
    pat: string;
    organization: string;
    defaultProject?: string;
    defaultAreaPath?: string;
    defaultTeam?: string;
}
export type WorkItemType = "Epic" | "Feature" | "User Story" | "Task" | "Bug";
export interface WorkItemInput {
    type: WorkItemType;
    title: string;
    description?: string;
    children?: WorkItemInput[];
}
export interface CreatedWorkItem {
    id: number;
    type: WorkItemType;
    title: string;
    url: string;
    children?: CreatedWorkItem[];
}
export interface Project {
    id: string;
    name: string;
    description?: string;
    url: string;
}
export interface WorkItem {
    id: number;
    type: string;
    title: string;
    state: string;
    url: string;
    assignedTo?: string;
    parentId?: number;
    tags?: string[];
}
export interface ApiError {
    message: string;
    statusCode?: number;
}
export interface Sprint {
    id: string;
    name: string;
    path: string;
    startDate?: string;
    finishDate?: string;
    timeframe: "past" | "current" | "future";
}
export interface Comment {
    id: number;
    workItemId: number;
    text: string;
    createdBy: string;
    createdDate: string;
}
export interface DeliveryPlan {
    id: string;
    name: string;
    description?: string;
    createdBy: string;
    createdDate: string;
}
export type LinkType = "parent" | "child" | "related" | "pr" | "commit" | "branch";
export interface Tag {
    id: string;
    name: string;
    active: boolean;
}
export interface WorkItemUpdate {
    title?: string;
    state?: string;
    assignedTo?: string;
    description?: string;
    areaPath?: string;
    iterationPath?: string;
    storyPoints?: number;
}
//# sourceMappingURL=index.d.ts.map