# Install and update duka

Install the single `duka` skill once for your user account. Run `/duka <prompt>` from each project where you want to design. Your designs stay in that project's `.duka/` folder.

## Install globally

Use Git and Node.js 22.20 or newer with npm and npx. In a terminal, run:

```sh
npx skills@latest add Sirkyomi/duka --skill duka -g
```

Choose your agent, for example Claude Code. Restart it, open the project root, and send your first design prompt in the agent chat:

```text
/duka Design a revenue dashboard with an overview and a payments screen. Use fictional data.
```

On the first run, `/duka` reuses the required engine or downloads the matching release, verifies its SHA-256 checksum, initializes `.duka/project.json`, renders your screens, and launches the local live preview server automatically. Send `/duka` without a prompt in an existing project to open the live preview and overview directly. If your agent has no slash commands, ask it to use the `duka` skill.

- `skills@latest` selects the installer version.
- `Sirkyomi/duka` follows the repository’s default branch, currently `main`. Its skill can change between releases.
- `-g` installs for your account. The skill specifies which released engine to use.

## Update later

Run this in a terminal to check and update **all global skills**, including skills from other projects:

```sh
npx skills update -g
```

To refresh only duka, repeat the global install command instead. After either route, restart your agent and run `/duka` in the project. Updating the skill alone does not download the engine until `/duka` runs.

## Switch from an older installation

From the project root, check the project and global lists separately:

```sh
npx skills list
npx skills list -g
```

- **Upgrading from an older two-skill setup (`duka-init`)?** The separate setup skill has been retired and merged into `duka`. Remove the old `duka-init` skill via `npx skills remove duka-init -g` (or your agent's skill manager) and run the global install command above.
- **Installed globally with a tag** such as `Sirkyomi/duka@v0.1.2`? The updater checks that same tag and can report “up to date” even after a new release. Run the global install command above once without the tag for the same agent. Then restart it and run `/duka`.
- **Installed in the project**? A global update leaves this copy untouched. To switch, install globally first, verify `duka` with `npx skills list -g`, then use your agent’s skill manager to disable or remove only the old project copies if they take precedence. Preserve local edits and coordinate changes to shared project files. Keep the project's `.duka/` folder.
- **Prefer project-only updates**? Run the install command with `-p` instead of `-g` in the project root. Use `npx skills update -p` there for future project updates.
- **Installed manually**? Replace the `skills/duka` folder (and delete any old `duka-init` folder) or follow the [manual and offline instructions](../README.md#quick-start). If you set `DUKA_PACKAGES`, point it to the matching package and checksum or unset it for online downloads.

Restart your agent after changing the active skill. Run `/duka` from the project root to reopen existing screens and start the live preview.

[Skills CLI reference](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)
