import { z } from "zod";
export declare const plansSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"list">;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"get">;
    planId: z.ZodString;
    startDate: z.ZodOptional<z.ZodString>;
    endDate: z.ZodOptional<z.ZodString>;
}, z.core.$strip>], "action">;
export type PlansInput = z.infer<typeof plansSchema>;
export declare function handlePlans(input: PlansInput): Promise<string>;
//# sourceMappingURL=plans.d.ts.map