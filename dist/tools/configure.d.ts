import { z } from "zod";
export declare const configureSchema: z.ZodObject<{
    pat: z.ZodString;
    organization: z.ZodString;
    defaultProject: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type ConfigureInput = z.infer<typeof configureSchema>;
export declare function handleConfigure(input: ConfigureInput): Promise<string>;
export declare function getConfigStatus(): string;
//# sourceMappingURL=configure.d.ts.map