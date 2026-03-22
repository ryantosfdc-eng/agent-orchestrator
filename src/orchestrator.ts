import * as fs from "fs";
import * as path from "path";
import * as yaml from "js-yaml";
import { execSync, spawn } from "child_process";
import { Project, ProjectsConfig, ProjectAnalysis, ProjectResult, OrchestratorResult } from "./types";

function loadProjects(): Project[] {
  const configPath = path.join(__dirname, "../projects.yaml");
  const raw = fs.readFileSync(configPath, "utf-8");
  const config = yaml.load(raw) as ProjectsConfig;
  return config.projects;
}

function resolvePath(p: string): string {
  return p.replace(/^~/, process.env.HOME || "");
}

async function analyzeTask(task: string, projects: Project[]): Promise<ProjectAnalysis> {
  const projectList = projects
    .map((p) => `- ${p.name}: ${p.description}`)
    .join("\n");

  const prompt = `You are helping route a development task to the correct project(s).

Available projects:
${projectList}

Task: "${task}"

Respond with JSON only (no markdown, no code blocks):
{
  "involved_projects": ["Project Name 1", "Project Name 2"],
  "reasoning": "brief explanation"
}

Only include projects that are clearly relevant to the task.`;

  const result = execSync(`claude -p ${JSON.stringify(prompt)} --output-format json`, {
    encoding: "utf-8",
    timeout: 60000,
  });

  const parsed = JSON.parse(result);
  // claude -p --output-format json wraps result in a "result" field
  const content = parsed.result ?? parsed;
  if (typeof content === "string") {
    return JSON.parse(content) as ProjectAnalysis;
  }
  return content as ProjectAnalysis;
}

function runClaudeInProject(task: string, project: Project): Promise<ProjectResult> {
  const localPath = resolvePath(project.local_path);

  const fullPrompt = `${task}

Project context:
- Type: ${project.type}
- Repo: ${project.repo}
- Branch prefix: ${project.branch_prefix}
- Test command: ${project.test_command}
- Deploy command: ${project.deploy_command}

Instructions:
1. Create a new branch with prefix "${project.branch_prefix}" and a descriptive name
2. Make the necessary code changes
3. Run the test command to verify: ${project.test_command}
4. Commit the changes with a clear message
5. Push the branch and open a PR via: gh pr create --title "..." --body "..."
6. Output the PR URL at the end`;

  return new Promise((resolve) => {
    console.log(`\n[${project.name}] Starting Claude session in ${localPath}...`);

    const child = spawn(
      "claude",
      ["-p", fullPrompt, "--output-format", "json"],
      {
        cwd: localPath,
        env: { ...process.env },
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data: Buffer) => {
      stdout += data.toString();
    });

    child.stderr.on("data", (data: Buffer) => {
      stderr += data.toString();
      process.stderr.write(`[${project.name}] ${data.toString()}`);
    });

    child.on("close", (code) => {
      if (code !== 0) {
        resolve({
          project,
          success: false,
          error: stderr || `Process exited with code ${code}`,
          output: stdout,
        });
        return;
      }

      // Extract PR URL from output
      const prUrlMatch = stdout.match(/https:\/\/github\.com\/[^\s"]+\/pull\/\d+/);
      const prUrl = prUrlMatch ? prUrlMatch[0] : undefined;

      resolve({
        project,
        success: true,
        pr_url: prUrl,
        output: stdout,
      });
    });
  });
}

function printResults(result: OrchestratorResult): void {
  console.log("\n" + "=".repeat(60));
  console.log("ORCHESTRATION COMPLETE");
  console.log("=".repeat(60));
  console.log(`Task: ${result.task}`);
  console.log(`\nRouting: ${result.analysis.reasoning}`);
  console.log(`\nProjects involved: ${result.analysis.involved_projects.join(", ")}`);
  console.log("\nResults:");

  for (const r of result.results) {
    const status = r.success ? "✓" : "✗";
    console.log(`\n  ${status} ${r.project.name}`);
    if (r.pr_url) {
      console.log(`    PR: ${r.pr_url}`);
    }
    if (r.error) {
      console.log(`    Error: ${r.error}`);
    }
  }

  console.log("");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error("Usage: ts-node src/orchestrator.ts \"<task description>\"");
    console.error('Example: ts-node src/orchestrator.ts "Add dark mode support"');
    process.exit(1);
  }

  const task = args.join(" ");
  console.log(`Task: "${task}"\n`);

  const projects = loadProjects();
  console.log(`Loaded ${projects.length} projects from projects.yaml`);

  console.log("\nAnalyzing task to determine involved projects...");
  const analysis = await analyzeTask(task, projects);
  console.log(`Involved: ${analysis.involved_projects.join(", ")}`);
  console.log(`Reasoning: ${analysis.reasoning}`);

  const involvedProjects = projects.filter((p) =>
    analysis.involved_projects.includes(p.name)
  );

  if (involvedProjects.length === 0) {
    console.log("\nNo projects identified as relevant to this task.");
    process.exit(0);
  }

  console.log(`\nSpawning ${involvedProjects.length} Claude session(s)...`);

  // Run all involved projects in parallel
  const results = await Promise.all(
    involvedProjects.map((p) => runClaudeInProject(task, p))
  );

  const orchestratorResult: OrchestratorResult = { task, analysis, results };
  printResults(orchestratorResult);

  const allSucceeded = results.every((r) => r.success);
  process.exit(allSucceeded ? 0 : 1);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
