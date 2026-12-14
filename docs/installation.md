# Install and update duka

Install the two skills once for your user account. Run the engine from each project where you want to design. Your designs stay in that project's `.duka/` folder.

## Install globally

Use Git and Node.js 22.20 or newer with npm and npx. In a terminal, run:

```sh
npx skills@latest add Sirkyomi/duka --skill duka --skill duka-init -g
```

Choose your agent, for example Claude Code. Restart it and open the project root. Send this in the agent chat:

```text
/duka-init
```

The installer reuses the required engine or downloads the matching release and checks its SHA-256 checksum. If your agent has no slash commands, ask it to run the duka-init skill.

- `skills@latest` selects the installer version.
- `Sirkyomi/duka` follows the repository’s default branch, currently `main`. Its skills can change between releases.
- `-g` installs for your account. The selected skills specify which released engine to use.

## Update later

Run this in a terminal to check and update **all global skills**, including skills from other projects:

```sh
npx skills update -g
```

To refresh only duka, repeat the global install command instead. After either route, restart your agent and run `/duka-init` in the project. Updating skills alone does not download the engine.

## Switch from an older installation

From the project root, check the project and global lists separately:

```sh
npx skills list
npx skills list -g
```

- **Installed globally with a tag** such as `Sirkyomi/duka@v0.1.2`? The updater checks that same tag and can report “up to date” even after a new release. Run the global install command above once without the tag for the same agent. Then restart it and run `/duka-init`.
- **Installed in the project**? A global update leaves this copy untouched. To switch, install globally first, verify both skills with `npx skills list -g`, then use your agent’s skill manager to disable or remove only the old project copies of `duka` and `duka-init` if they take precedence. Preserve local edits and coordinate changes to shared project files. Keep the project's `.duka/` folder.
- **Prefer project-only updates**? Run the install command with `-p` instead of `-g` in the project root. Use `npx skills update -p` there for future project updates.
- **Installed manually**? Replace both skill folders together or follow the [manual and offline instructions](../README.md#quick-start). If you set `DUKA_PACKAGES`, point it to the matching package and checksum or unset it for online downloads.

Restart your agent after changing the active skills. Run `/duka-init` from the project root to reopen existing screens.

[Skills CLI reference](https://github.com/vercel-labs/skills/blob/main/docs/commands.md)
