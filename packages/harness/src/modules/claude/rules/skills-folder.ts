import { claudeConfigFolder } from "./config-folder.ts"

export const claudeSkillsFolder = (
  env: { readonly CLAUDE_CONFIG_DIR?: string | undefined },
  home: string,
) => `${claudeConfigFolder(env, home)}/skills`
