import { z } from "zod";
export declare const projectsSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"list">;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"set">;
    project: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"areas">;
}, z.core.$strip>], "action">;
export type ProjectsInput = z.infer<typeof projectsSchema>;
export declare function handleProjects(input: ProjectsInput): Promise<string>;
export declare function getCurrentProject(): string | null;
//# sourceMappingURL=projects.d.ts.map