export interface Project {
  name: string;
  repo: string;
  local_path: string;
  type: "salesforce" | "web-app" | string;
  branch_prefix: string;
  test_command: string;
  deploy_command: string;
  description: string;
}

export interface ProjectsConfig {
  projects: Project[];
}

export interface ProjectAnalysis {
  involved_projects: string[];
  reasoning: string;
}

export interface ProjectResult {
  project: Project;
  success: boolean;
  pr_url?: string;
  error?: string;
  output?: string;
}

export interface OrchestratorResult {
  task: string;
  analysis: ProjectAnalysis;
  results: ProjectResult[];
}
