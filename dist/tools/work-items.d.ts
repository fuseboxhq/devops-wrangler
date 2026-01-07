import { z } from "zod";
import type { WorkItemInput } from "../types/index.js";
export declare const createItemsSchema: z.ZodObject<{
    items: z.ZodArray<z.ZodType<WorkItemInput, unknown, z.core.$ZodTypeInternals<WorkItemInput, unknown>>>;
    addToCurrentSprint: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export declare const queryItemsSchema: z.ZodObject<{
    type: z.ZodOptional<z.ZodEnum<{
        Epic: "Epic";
        Feature: "Feature";
        "User Story": "User Story";
        Task: "Task";
        Bug: "Bug";
    }>>;
    state: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export type CreateItemsInput = z.infer<typeof createItemsSchema>;
export type QueryItemsInput = z.infer<typeof queryItemsSchema>;
export declare function handleCreateItems(input: CreateItemsInput): Promise<string>;
export declare function handleQueryItems(input: QueryItemsInput): Promise<string>;
export declare const updateItemSchema: z.ZodObject<{
    id: z.ZodNumber;
    title: z.ZodOptional<z.ZodString>;
    state: z.ZodOptional<z.ZodString>;
    assignedTo: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
    areaPath: z.ZodOptional<z.ZodString>;
    iterationPath: z.ZodOptional<z.ZodString>;
    storyPoints: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export declare function handleUpdateItem(input: UpdateItemInput): Promise<string>;
export declare const deleteItemSchema: z.ZodObject<{
    id: z.ZodNumber;
    permanent: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type DeleteItemInput = z.infer<typeof deleteItemSchema>;
export declare function handleDeleteItem(input: DeleteItemInput): Promise<string>;
export declare const linkItemSchema: z.ZodObject<{
    id: z.ZodNumber;
    linkType: z.ZodEnum<{
        parent: "parent";
        child: "child";
        related: "related";
        pr: "pr";
        commit: "commit";
        branch: "branch";
    }>;
    target: z.ZodString;
    comment: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type LinkItemInput = z.infer<typeof linkItemSchema>;
export declare function handleLinkItem(input: LinkItemInput): Promise<string>;
export declare const commentsSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"add">;
    id: z.ZodNumber;
    text: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"list">;
    id: z.ZodNumber;
    limit: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>], "action">;
export type CommentsInput = z.infer<typeof commentsSchema>;
export declare function handleComments(input: CommentsInput): Promise<string>;
export declare const tagsSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"list">;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"add">;
    id: z.ZodNumber;
    tags: z.ZodArray<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"remove">;
    id: z.ZodNumber;
    tags: z.ZodArray<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"query">;
    tag: z.ZodString;
    limit: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>], "action">;
export type TagsInput = z.infer<typeof tagsSchema>;
export declare function handleTags(input: TagsInput): Promise<string>;
//# sourceMappingURL=work-items.d.ts.map