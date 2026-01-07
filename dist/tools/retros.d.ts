import { z } from "zod";
export declare const retrosSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"discover">;
    team: z.ZodOptional<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"list">;
    team: z.ZodOptional<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"get">;
    boardId: z.ZodString;
    team: z.ZodOptional<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"add_feedback">;
    boardId: z.ZodString;
    columnId: z.ZodString;
    text: z.ZodString;
    isAnonymous: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"vote">;
    itemId: z.ZodString;
    voteAction: z.ZodEnum<{
        upvote: "upvote";
        remove: "remove";
    }>;
}, z.core.$strip>], "action">;
export type RetrosInput = z.infer<typeof retrosSchema>;
export declare function handleRetros(input: RetrosInput): Promise<string>;
//# sourceMappingURL=retros.d.ts.map