# Agent Orchestrator

Central orchestration system that routes development tasks to the right project(s) and spawns Claude Code sessions to implement them autonomously.

## How it works

1. You provide a task description
2. The orchestrator asks Claude to analyze the task and determine which project(s) are relevant
3. For each relevant project, it spawns a `claude -p` session in that project's directory
4. Each session creates a branch, makes changes, runs tests, and opens a PR
5. You get back PR URLs

## Setup

```bash
cd ~/agent-orchestrator
npm install
```

## Usage

```bash
# Run a task
npx ts-node src/orchestrator.ts "Add dark mode toggle to the UI"

# Or build first
npm run build
npm start "Fix the broken navigation menu"
```

## Configuration

Edit `projects.yaml` to add or modify projects:

```yaml
projects:
  - name: My Project
    repo: github-user/repo-name
    local_path: ~/my-project
    type: web-app
    branch_prefix: claude/
    test_command: "npm test"
    deploy_command: "git push origin main"
    description: "Brief description to help route tasks correctly"
```

## Projects

| Project | Type | Repo |
|---------|------|------|
| Project Planner | Salesforce | ryantosfdc-eng/project-planner |
| School Timetable | Next.js | ryanto/school-timetable |

## Requirements

- `claude` CLI installed and authenticated
- `gh` CLI installed and authenticated
- Each project's `local_path` must be a valid local git repo
