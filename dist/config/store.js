import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const CONFIG_DIR = join(homedir(), ".devops-wrangler");
const CONFIG_FILE = join(CONFIG_DIR, "config.json");
function ensureConfigDir() {
    if (!existsSync(CONFIG_DIR)) {
        mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
    }
}
function getEnvConfig() {
    const pat = process.env.ADO_PAT;
    const organization = process.env.ADO_ORGANIZATION;
    const defaultProject = process.env.ADO_PROJECT;
    const defaultAreaPath = process.env.ADO_AREA_PATH;
    const defaultTeam = process.env.ADO_TEAM;
    if (pat && organization) {
        return {
            pat,
            organization: organization.replace(/\/$/, ""),
            defaultProject,
            defaultAreaPath,
            defaultTeam,
        };
    }
    return null;
}
export function loadConfig() {
    // Environment variables take priority
    const envConfig = getEnvConfig();
    if (envConfig) {
        // Merge with file config for project override
        const fileConfig = loadFileConfig();
        return {
            ...envConfig,
            defaultProject: envConfig.defaultProject || fileConfig?.defaultProject,
        };
    }
    return loadFileConfig();
}
function loadFileConfig() {
    try {
        if (!existsSync(CONFIG_FILE)) {
            return null;
        }
        const data = readFileSync(CONFIG_FILE, "utf-8");
        return JSON.parse(data);
    }
    catch {
        return null;
    }
}
export function saveConfig(config) {
    ensureConfigDir();
    writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
    chmodSync(CONFIG_FILE, 0o600);
}
export function getConfig() {
    const config = loadConfig();
    if (!config) {
        throw new Error("Not configured. Set ADO_PAT and ADO_ORGANIZATION environment variables in your MCP config, or use ado_configure.");
    }
    return config;
}
export function updateProject(projectName) {
    // If using env vars, we still save project to file for persistence
    const envConfig = getEnvConfig();
    if (envConfig) {
        ensureConfigDir();
        const fileConfig = loadFileConfig() || {};
        writeFileSync(CONFIG_FILE, JSON.stringify({ ...fileConfig, defaultProject: projectName }, null, 2), { mode: 0o600 });
        return;
    }
    const config = getConfig();
    config.defaultProject = projectName;
    saveConfig(config);
}
export function hasConfig() {
    return loadConfig() !== null;
}
export function isEnvConfigured() {
    return getEnvConfig() !== null;
}
//# sourceMappingURL=store.js.map