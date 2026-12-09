# Architecture

*Version 0.3.3. Last updated 2026-09-16.*

## Architectural boundary

`today-note-custom-hotkey` is an Obsidian community-plugin-style package running
inside Obsidian on macOS and iOS. Obsidian owns the vault, note rendering,
editing interface, command palette, keyboard binding, plugin settings storage,
and plugin lifecycle.

The plugin owns only the configuration needed to identify selected notes,
the commands that open them, and the in-app icon that invokes that command. It
does not own note content, vault backup, synchronization, or deployment.

## Components and flows

- **Settings component** presents selection of Markdown files from the current
  Obsidian vault, persists the Today path and additional path/identifier pairs through the standard plugin
  settings mechanism, and offers controls to clear the selection and to close
  the settings view. Keyboard shortcuts are assigned in Obsidian's own Hotkeys
  settings and are not stored by the plugin.
- **Open-note command** resolves the configured file through Obsidian's public
  vault/file APIs and asks Obsidian to open it in its standard interface.
- **macOS/iOS icon** is registered through Obsidian's public ribbon or
  equivalent in-app command surface and invokes the same open-note action.
- **Status component** reflects whether the configured file can currently be
  resolved. An unresolved file uses a red icon, a warning glyph, and a
  descriptive accessible label, and is refreshed on vault create, delete, and
  rename events.
- **Lifecycle component** registers commands, icon handlers, settings, and
  status updates through Obsidian's `Plugin` and `Component` lifecycle APIs and
  releases them when the plugin unloads.

The flow is:

1. The user picks a Today note or adds, changes or removes an additional shortcut.
2. The plugin serializes edits in standard settings. After saving, it registers or
   withdraws the affected commands. An additional command keeps its ID across
   target changes. Today retains its existing command and ribbon icon.
3. The user invokes either the keyboard command or the in-app icon.
4. Obsidian opens the selected file in its normal interface.
5. If resolution fails, the icon is red with a warning glyph and the invocation
   raises an Obsidian notice; the plugin does not create or alter a replacement
   note.

## Technology choices

- **Language:** Plain JavaScript in the single `main.js` artefact required by
  Obsidian.
- **Host API:** Obsidian's documented public plugin, component, vault,
  file-management, command, settings, and icon/ribbon APIs only.
- **Platforms:** macOS and iOS. Node.js/Electron APIs are excluded so that the
  plugin does not acquire a desktop-only restriction.
- **Build tooling:** no project-local build or package-manager step. `main.js`
  is the maintained plugin artefact and `oxlint` is the only selected static
  check. Node.js and npm are not part of the project architecture.
- **Release tooling:** a repository-owned `make release` entry point in Bash
  using `jq` and the GitHub CLI, and a GitHub Actions workflow with pinned
  action revisions that attests published releases. Both run outside the plugin
  runtime and add no plugin dependency.
- **Testing:** lightweight source-level linting and bounded user testing in
  Obsidian are proportionate. A browser harness, compiler, package manager, or
  new test framework is not part of the foundation.

## Data and trust boundaries

The plugin receives a file selection from the user and persists its path and, for an additional shortcut, its stable
command identifier in Obsidian's plugin configuration. It reads file identity and
availability through Obsidian's vault APIs and requests opening through
Obsidian. Note contents remain under Obsidian's ownership and are not written
by this plugin.

At runtime there is no network boundary, remote content, telemetry, credential,
secret, external file access, or child process. The plugin must not use direct
filesystem access to resolve or open the note.

The stored reference is the vault-relative path that Obsidian's public vault
APIs expose for the selected file, not a filesystem absolute path. The earlier
product wording described an "absolute path"; that wording is satisfied by the
exact file the user selects from the vault, and the architecture permits only
the public, portable host representation.

## Release and attestation boundary

Publishing is an explicit operator action; signing is automatic and separate:

- `make release` validates the artefacts, increments the manifest patch version
  or accepts an exact `VERSION`, commits it, pushes an annotated tag atomically,
  and publishes a release carrying exactly `main.js`, `manifest.json`, and
  `styles.css`. It refuses to run from a branch other than `master`, from a
  dirty working tree, from a branch that differs from its remote, or for a tag
  that already exists.
- Publishing a release triggers an attestation job on GitHub's hosted
  infrastructure. It checks out the published tag without persisting checkout
  credentials, verifies the tag, the manifest version, the exact asset set, and
  byte equality between checkout, tag, and downloaded assets, then attests those
  three files.
- Credentials are separated: the release action uses the operator's own
  authenticated Git and GitHub CLI access, while the attestation job holds only
  read, identity-token, and attestation permissions and cannot alter release
  assets.
- Verification failure must reject the release rather than relax the
  comparison.

## Failure and compatibility behaviour

- A missing, renamed, duplicated-by-name, or otherwise inaccessible target is
  represented by the red warning icon and warning glyph, and invoking the
  command or icon raises an Obsidian notice.
- The plugin does not guess among duplicate names and does not create a file
  when the target is unavailable.
- Obsidian's lifecycle facilities must make enable, disable, reload, and
  repeated initialization safe without duplicate commands, icons, handlers, or
  timers.
- Unsupported optional host capabilities must be detected and reported through
  the owning Obsidian interface rather than failing through desktop-only APIs.

The declared `minAppVersion` is `1.13.0`. It is the recorded support baseline,
not yet confirmed by version-specific compatibility testing.

## Deployment and ownership

There is no build step: the maintained source files are the released files.
The release workflow publishes and attests them automatically. Installation
into a vault is a manual copy, either through the repository's copy-only
installer or by placing the three released files in the vault's plugin
directory. Obsidian is the host and owns installation, vault storage, backup,
synchronization, and rollback.

Submission to the Obsidian community directory is outside the current
deployment boundary and requires a product decision that has not been taken.

## Architectural trade-offs

- **Public host APIs over filesystem access:** this preserves macOS/iOS
  portability and Obsidian ownership, at the cost of resolving the path using
  the representation the host exposes rather than an assumed filesystem path.
- **One shared open action over separate platform implementations:** this
  keeps keyboard and icon behaviour aligned and limits lifecycle state.
- **User testing over a browser harness:** host-specific opening and icon
  presentation need real Obsidian judgement, while a new harness would add
  disproportionate dependency and maintenance cost for this plugin's size.
- **Minimal dependencies over convenience packages:** the build remains
  smaller and reduces supply-chain exposure; formatting and linting tools are
  selected only when they can be pinned and maintained.
- **Explicit release over release per push:** publishing is a deliberate
  `make release` invocation rather than a consequence of pushing, so
  documentation-only changes do not produce releases; the cost is that a
  release is a remembered step rather than an automatic one.

## Foundation status

The foundation review is recorded in
[`docs/foundation-review.org`](foundation-review.org). Feature-level behaviour,
acceptance criteria, and implementation tasks belong in a separately approved
change specification.

## Document changelog

- 2026-12-09: W003 extends keyboard navigation to additional configured notes.

- **0.3.3, 2026-09-16:** the version header is Markdown rather than an embedded
  HTML comment, so it renders with the document.
- **0.3.2, 2026-09-16:** moved release publication to the repository-owned
  `make release` entry point, leaving the workflow responsible only for
  verifying and attesting a published release.
- **0.3.1, 2026-09-16:** recorded the `minAppVersion` `1.13.0` support
  baseline.
- **0.3.0, 2026-09-16:** corrected the settings component and data boundary to
  the stored note path only, recorded the notice raised for an unresolved
  target, settled the vault-relative path representation, added the release and
  attestation boundary, and replaced manual build and deployment with the
  automated release route.
- **0.2.0, 2026-09-08:** plain-JavaScript, no-Node/npm architecture amendment.
- **0.1.0, 2026-09-08:** initial foundation Architecture.
