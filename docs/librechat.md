# Test run: LibreChat

[LibreChat](https://github.com/danny-avila/LibreChat) is an open-source chat app built on Node.js and MongoDB. In 2025 a user [reported](https://github.com/danny-avila/LibreChat/issues/10540) that deleting an account left data behind. We ran the same test on the version from before that report and on the code from 24 December 2026.

**Method:** start the real server, register an account through its API, create one item for each of nine features, run `afterdelete before`, delete the account through the API, then run `afterdelete after`.

| Data | v0.8.0 | Commit 9470709 |
| --- | --- | --- |
| Memories | **Left behind** | Deleted |
| Prompts and prompt groups | **Left behind** | Deleted |
| Agents | **Left behind** | Deleted |
| Conversation tags | **Left behind** | Deleted |
| Permissions | **Left behind** | Deleted |
| Conversations, messages, presets, keys, sessions | Deleted | Deleted |

On v0.8.0 the app answered `User deleted`. A memory we had saved as "Has a private health condition" was still readable in the database.

LibreChat has fixed this for everything we tested.

**Limits:** we did not test file uploads, assistants, shared links, tools or other features. For the newer commit we replaced one spreadsheet library with its npm release, because its download site was unavailable to us. The server ran with placeholder API keys and no external services.
