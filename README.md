# Duka

Duka pairs an [agent skill](skills/duka/SKILL.md) with a local design engine. Screens, revisions, approvals and static previews stay in the project's `.duka` directory.
The optional [Desktop preview](apps/desktop/README.md) connects a local Codex installation to this engine. The command-line workflow remains standalone.
The [shared design system](design-system/tokens.css) unifies Duka Desktop, the static [website](website/README.md), and the offline `overview.html` preview.


## Setup

Use Node.js 22 and npm. From the repository root run

```sh
npm ci
npm test
```

The tests also build the engine. From your design project run

```sh
node /path/to/duka/dist/duka.mjs init
node /path/to/duka/dist/duka.mjs list
```

See the [engine commands](skills/duka/references/engine.md) for editing and exporting screens.
