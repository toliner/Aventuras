# Aventuras Vault MCP Server

## What this is

Aventuras keeps its character, scenario, and lorebook vault in a local SQLite database. This package
is a small stdio MCP server that operates that database directly, so any MCP-capable agent can read
and manage your vault from outside the app. Bring your own agent: Claude Code, OpenCode, Cursor, or
anything else that speaks the Model Context Protocol.

The server talks to the same file the app uses. It works whether Aventuras is running or not, and it
makes no changes to the shipped application binaries. There is no network service and nothing that
runs in the background. Your agent launches the server on demand, over stdio, and talks to it
through the standard protocol.

In read-write mode it exposes 29 tools. In `--read-only` mode it exposes 13. Server name is
`aventuras-vault`, version 0.1.0. Diagnostic and startup logs go to stderr only; stdout carries
nothing but protocol frames.

## Install

Build from source in this directory:

```bash
cd mcp
npm install
npm run build
```

Requires Node.js 22 or newer.

The `better-sqlite3` dependency ships prebuilt native binaries for common Node versions. If a
prebuild exists for your Node, `npm install` just downloads it. If not, npm compiles the native
module from source, which needs a C++ toolchain:

- Linux: `python3`, `make`, and `g++`
- Windows: Visual Studio Build Tools with the C++ workload

Pinning a Node version that has prebuilds, currently 22 or 24, avoids the source build entirely.

### Server options

| Option         | Kind | Meaning                                                   |
| -------------- | ---- | --------------------------------------------------------- |
| `--db <path>`  | flag | Vault database file, overrides auto-detection             |
| `--read-only`  | flag | Register only the 13 read tools; writes are not available |
| `--help`       | flag | Print usage and exit                                      |
| `--version`    | flag | Print the server version and exit                         |
| `AVENTURAS_DB` | env  | Vault database file, used when `--db` is not given        |

Precedence is `--db` flag, then `AVENTURAS_DB`, then auto-detection.

## Database discovery

The server needs the path to your vault file, named `aventura.db`. Resolution order:

1. `--db <path>` flag
2. `AVENTURAS_DB` environment variable
3. Auto-detection, probing the candidates below and using the first one that exists and is not empty

Auto-detect candidates are checked with the config directory first. The app's database driver
(`tauri-plugin-sql` 2.4.x) resolves `sqlite:aventura.db` against the app config directory, so that
is where a running app keeps its data. The data-directory path is the legacy location used by the
native backup and import code, so it is probed second. Both are tried because real installs have
been observed in either place.

**Linux** (config dir first, then data dir; standard env overrides honored):

```text
$XDG_CONFIG_HOME/com.karelian.aventura/aventura.db
~/.config/com.karelian.aventura/aventura.db
$XDG_DATA_HOME/com.karelian.aventura/aventura.db
~/.local/share/com.karelian.aventura/aventura.db
```

**macOS**:

```text
~/Library/Application Support/com.karelian.aventura/aventura.db
```

**Windows**:

```text
%APPDATA%\com.karelian.aventura\aventura.db
%LOCALAPPDATA%\com.karelian.aventura\aventura.db
```

If nothing is found, the server exits with a hard error that lists every path it tried, one per
line. The database is opened with `fileMustExist`, so a missing or wrong path never creates an
empty database. Point at an existing vault with `--db` (or `AVENTURAS_DB`) if auto-detection does
not cover your install:

```bash
node /absolute/path/to/Aventuras/mcp/dist/index.js --db /anywhere/aventura.db
```

## Client configuration

All three configurations below run the built server with `node` plus the absolute path to
`mcp/dist/index.js`. Using `node` directly avoids executable-bit and Windows-shim problems. Replace
`/absolute/path/to/Aventuras` with the real path to your checkout.

### Claude Code

```bash
# Read-write, auto-detected vault database
claude mcp add aventuras-vault -- node /absolute/path/to/Aventuras/mcp/dist/index.js

# Read-only: writes are not registered
claude mcp add aventuras-vault-ro -- node /absolute/path/to/Aventuras/mcp/dist/index.js --read-only

# Pin the database through the environment instead of auto-detection
claude mcp add aventuras-vault --env AVENTURAS_DB=/absolute/path/to/aventura.db -- node /absolute/path/to/Aventuras/mcp/dist/index.js
```

### OpenCode

Add this to `opencode.json`. For read-only mode, append `"--read-only"` to the `command` array.

```json
{
  "mcp": {
    "aventuras-vault": {
      "type": "local",
      "command": ["node", "/absolute/path/to/Aventuras/mcp/dist/index.js"],
      "environment": {
        "AVENTURAS_DB": "/absolute/path/to/aventura.db"
      },
      "enabled": true
    }
  }
}
```

### Generic MCP JSON

The shape used by Claude Desktop, Cursor, and other clients that read an `mcpServers` block. The
second entry shows the read-only form.

```json
{
  "mcpServers": {
    "aventuras-vault": {
      "command": "node",
      "args": ["/absolute/path/to/Aventuras/mcp/dist/index.js"],
      "env": {
        "AVENTURAS_DB": "/absolute/path/to/aventura.db"
      }
    },
    "aventuras-vault-ro": {
      "command": "node",
      "args": ["/absolute/path/to/Aventuras/mcp/dist/index.js", "--read-only"]
    }
  }
}
```

## Tool reference

Generated from the live registry; it matches server output exactly. The `Destructive` column marks
tools that carry the MCP `destructiveHint` annotation. These 13 tools are the ones available under
`--read-only`: `list_characters`, `read_character`, `search_characters`, `list_scenarios`,
`read_scenario`, `search_scenarios`, `list_lorebooks`, `read_lorebook_summary`, `search_lorebooks`,
`list_entries`, `read_entry`, `list_tags`, and `vault_info`.

### Characters (6)

| Tool                | Description                                                  | Destructive |
| ------------------- | ------------------------------------------------------------ | ----------- |
| `list_characters`   | List vault characters with compact summaries.                | no          |
| `read_character`    | Read one full character by id.                               | no          |
| `create_character`  | Create a vault character with MCP provenance.                | no          |
| `update_character`  | Update supplied character fields and retain MCP provenance.  | no          |
| `delete_character`  | Permanently delete a vault character. This cannot be undone. | yes         |
| `search_characters` | Search vault characters by name, description, or tags.       | no          |

### Scenarios (9)

| Tool                  | Description                                                  | Destructive |
| --------------------- | ------------------------------------------------------------ | ----------- |
| `list_scenarios`      | List vault scenarios with compact summaries.                 | no          |
| `read_scenario`       | Read one full scenario by id.                                | no          |
| `create_scenario`     | Create a vault scenario with MCP provenance.                 | no          |
| `update_scenario`     | Update supplied scenario fields and retain MCP provenance.   | no          |
| `delete_scenario`     | Permanently delete a vault scenario. This cannot be undone.  | yes         |
| `search_scenarios`    | Search scenarios by name, description, setting, or tags.     | no          |
| `add_scenario_npc`    | Append an NPC to a scenario.                                 | no          |
| `update_scenario_npc` | Replace one scenario NPC at its zero-based index.            | no          |
| `remove_scenario_npc` | Permanently remove the scenario NPC at its zero-based index. | yes         |

### Lorebooks (12)

| Tool                    | Description                                                                        | Destructive |
| ----------------------- | ---------------------------------------------------------------------------------- | ----------- |
| `list_lorebooks`        | List lorebooks with entry totals and type breakdowns.                              | no          |
| `read_lorebook_summary` | Read lorebook metadata and entry names without full descriptions.                  | no          |
| `create_lorebook`       | Create an empty vault lorebook with MCP provenance.                                | no          |
| `update_lorebook`       | Update supplied lorebook fields and retain MCP provenance.                         | no          |
| `delete_lorebook`       | Permanently delete a vault lorebook and all of its entries. This cannot be undone. | yes         |
| `search_lorebooks`      | Search lorebooks by name, description, or tags.                                    | no          |
| `list_entries`          | List indexed entries with descriptions truncated to 200 characters.                | no          |
| `read_entry`            | Read a full lorebook entry by its zero-based index.                                | no          |
| `create_entry`          | Append a full entry to a lorebook.                                                 | no          |
| `update_entry`          | Update one or more fields of the entry at its zero-based index.                    | no          |
| `delete_entry`          | Permanently remove the lorebook entry at its zero-based index.                     | yes         |
| `merge_entries`         | Replace two or more indexed entries with one merged entry at the lowest index.     | yes         |

### Tags (1)

| Tool        | Description                                                | Destructive |
| ----------- | ---------------------------------------------------------- | ----------- |
| `list_tags` | List registered vault tags, optionally for one vault type. | no          |

### Vault info (1)

| Tool         | Description                                          | Destructive |
| ------------ | ---------------------------------------------------- | ----------- |
| `vault_info` | Read vault connection diagnostics and entity counts. | no          |

## Concurrency and safety

**Edits apply immediately.** There is no app-side confirmation dialog for outside changes. Your MCP
client's own tool-approval prompt is the consent layer. If your client auto-approves tool calls,
those calls write the database the moment they run.

**Writes from two MCP connections are transaction-safe.** Every mutation of a JSON-array column
(lorebook entries, scenario NPCs, alternate greetings) runs inside a synchronous immediate
transaction, with the entity re-read inside the transaction. Connections open per tool call and use
a 30-second busy timeout, so overlapping agent calls serialize rather than corrupt data.

**App-versus-agent edits to the same entity are last-write-wins.** When the Aventuras app and an
agent both edit the same character, scenario, or lorebook, the later write wins. The app performs
blind overwrites from its in-memory snapshot, so an agent edit landing between the app's read and
its save can be clobbered. This is a known intra-app hazard the app already has with itself; it is
out of scope for this server to fix.

The app's vault panel polls for outside changes roughly every 3 seconds and reloads when it sees
them. That narrows the window but does not close it, and it has documented exceptions where the
panel will not refresh:

- an editor modal is open in the vault panel
- the vault tab is hidden in the background
- the rename came from the app's own tag manager, which does not bump item `updated_at`, so that
  change becomes visible to the watcher lazily

**Backups: use the app's own backup and restore.** Never copy the bare `aventura.db` file by hand.
With a WAL database, committed data can live in the `-wal` sidecar, so a bare file copy can miss
recent writes. The in-app backup flows handle this correctly.

## Provenance and badges

Every item created through this server is stamped so you can tell it apart from app-created
content:

- `source` is set to `mcp`
- `metadata.createdBy` is set to `aventuras-mcp`
- every update merges in `metadata.lastEditedBy` set to `aventuras-mcp`, preserving any existing
  metadata

The app only draws a source badge for the source values it knows about, and the database columns
carry no constraint against new values, so writing `source = 'mcp'` is safe at runtime. Verified:
unknown `source` values render no badge (src/lib/components/vault/UniversalVaultCard.svelte). In
that component the character branch draws a badge only for a linked lorebook and never reads
`source`; the lorebook branch badges only `story` and `import`; the scenario branch badges only
`wizard` and `import`. An `mcp` source produces no badge in any of the three.

## Troubleshooting

**`No Aventuras vault database found. Tried:` and a list of paths.** Auto-detection did not find a
vault where it expected one, and the server never creates a database. Pass the real path with
`--db /path/to/aventura.db`, or set `AVENTURAS_DB`. The error lists every path it probed so you can
see what it checked.

**Read-only warning about missing `-shm`/`-wal` sidecars.** In `--read-only` mode the server first
tries to open the database truly read-only. A WAL database that has lost its `-shm` and `-wal`
sidecars cannot be opened read-only by SQLite, so the server reopens it read-write and prints a
warning to stderr instead. Read-only is then enforced at the tool layer: no write tools are
registered, so a write attempt fails with "tool not found". Your data is not modified in this
state.

**`SQLITE_BUSY`.** Another process held the write lock longer than the server's 30-second busy
timeout. This usually means the app (or another agent connection) is writing right now. Wait a
moment and retry. If it persists, make sure the app is idle before running large batch writes.
