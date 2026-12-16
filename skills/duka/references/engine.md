# Local engine protocol

Run the installed executable followed by a command, then a JSON file path or a dash for JSON on stdin. Pass user text in JSON, never as executable shell input. Success prints JSON. A nonzero exit means stop and inspect stderr. Paths in results are relative to the project root. Do not edit generated files by hand.

- init verifies rendering and creates or reopens .duka. list returns the project revision, component versions and screens. Each screen lists latest, approved, versions, bindings and frozen. system returns the current design tokens.
- Every write below requires base equal to the latest **project** revision. Each successful write returns the next revision and changed screen paths. Read operations do not increment it. Never guess a revision.
- edit accepts id (lowercase stable slug), base and operations. Start with one visible frame under root_main, then named children in parent-first order. Use new keys for distinct screens. Example input for an empty project:

```json
{"base":0,"id":"overview","operations":[
  {"op":"insert","parentId":"root_main","node":{"id":"screen","name":"Overview","type":"frame","width":1440,"height":960,"fills":[{"type":"solid","color":"$colors.background"}]}},
  {"op":"insert","parentId":"screen","node":{"id":"heading","type":"text","name":"Title","content":"Your projects","x":64,"y":56,"width":710,"height":72,"fontSize":44,"fontFamily":"IBM Plex Sans","fills":[{"type":"solid","color":"$colors.text"}]}}
]}
```

- Later operations include `{"op":"update","nodeId":"heading","patch":{"content":"All projects"}}`, delete with nodeId, move with nodeId/newParentId/index and set_auto_layout with nodeId/layout. A layout can use mode horizontal or vertical, numeric gap and padding [top,right,bottom,left]. Other layers include group, rect, ellipse, path (d), line and polygon. No external images. One frame per screen, 1–4096 px per side, up to 3000 layers and 500 operations per edit.
- tokens takes base and tokens, merging named values by group. Example `{"base":1,"tokens":{"colors":{"accent":"#0062be"},"radii":{"card":16}}}`. Use $colors.accent in paint. On edit supply optional styles mapping layer IDs to style keys, e.g. `{"heading":{"text":"heading"},"screen":{"radius":"card","gap":"md","padding":"lg"}}`. text uses typography, radius uses radii, gap and padding use spacing, shadow uses shadows. Supply the entire styles map when changing it.
- component uses the same base, id and operations as edit for a reusable frame. component-read takes id. To place it, insert an empty frame and include a top-level bindings map in edit, e.g. `{"left":"sidebar"}`. Use the empty slot's x/y and the component's dimensions. Repeated instances need unique slot IDs. Supplied maps replace previous bindings. Edit the component to change all linked screens. No nested bindings. Inspect changed paths.
- read takes id and optional version. It returns document (resolved), source (editable), bindings, styles if used, sha256, audit and path. In path find design.duka, preview.png, design.svg and audit.json. history takes id. compare takes id, from and to and returns a side-by-side preview path. Latest screen PNGs are under .duka/previews/screens/. For the whole project, share .duka/previews/overview.html as a local file with embedded previews. Report versions and approvals from list. With older engines (including v0.1.3), use the generated PNG sheets instead. Check which engine produced the latest previews, since old files may remain.
- restore takes base, id, version and creates a new, detached snapshot. import takes base, a fresh id and document (parsed legacy .duka JSON), optionally page and frame for multi-frame files. Imported and restored screens retain their original tokens. To adopt project tokens again explicitly set relink true in edit and rebuild bindings as needed.
- approve takes base, id, version and sha256 from the exact reviewed read. approved takes id, verifies the recorded hash and returns the pinned document, even when a newer draft exists. Approval is per screen.
