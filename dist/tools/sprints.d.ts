import { z } from "zod";
export declare const sprintsSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"list">;
    timeframe: z.ZodDefault<z.ZodEnum<{
        past: "past";
        current: "current";
        future: "future";
        all: "all";
    }>>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"set">;
    id: z.ZodNumber;
    sprint: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"create">;
    name: z.ZodString;
    startDate: z.ZodOptional<z.ZodString>;
    finishDate: z.ZodOptional<z.ZodString>;
    parent: z.ZodOptional<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"delete">;
    path: z.ZodString;
    reclassifyId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>], "action">;
export type SprintsInput = z.infer<typeof sprintsSchema>;
export declare function handleSprints(input: SprintsInput): Promise<string>;
//# sourceMappingURL=sprints.d.ts.map