import type { Config } from "../types/index.js";
export declare function loadConfig(): Config | null;
export declare function saveConfig(config: Config): void;
export declare function getConfig(): Config;
export declare function updateProject(projectName: string): void;
export declare function hasConfig(): boolean;
export declare function isEnvConfigured(): boolean;
//# sourceMappingURL=store.d.ts.map