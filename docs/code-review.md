# Reviewing changes in Office Bot

## Why each reply has its own comparison

Users have reported [old replies showing the latest changes](https://github.com/openai/codex/issues/40830), [diffs disappearing after a commit](https://github.com/openai/codex/issues/31157) and [inconsistent results after repeated edits](https://github.com/openai/codex/issues/38121) in specific tool versions. Office Bot compares the files just before the agent starts with their state at the end of the turn. Opening a saved comparison requires no access to the project’s current contents.

The layouts, viewed markers and line comments follow [GitHub’s review patterns](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-proposed-changes-in-a-pull-request). Feedback goes to the agent in the same conversation. Marking a file as viewed records your progress and leaves the ticket and repository unchanged.

## Using the review

1. Open **Review changes** below a reply. The file with the most changed lines appears first. Search by path or hide the file list for more space.
2. Choose a unified or side-by-side view. Added and deleted files use the full width. Click between hunks to expand unchanged lines.
3. Press **J** and **K** to move between changes and files. **V** marks a file as viewed and opens the next unreviewed file. Toggle the mark again to undo it.
4. Click a line number. Save a note with the button, **⌘ Enter** or **Ctrl Enter**. **Esc** closes the editor without saving. Click a saved note to edit or delete it.
5. **Add to chat** appends notes to the draft as `file:line — comment`. Duplicate filenames retain their paths. Send the message separately. Earlier reviews remain accessible after switching folders, so check the agent’s working folder before sending feedback.

## Data and limits

- [ChatService](../src/main/chat/chat-service.ts) handles both CLI providers and reconnected sessions. Consultations without file access skip the comparison. Failed or stopped turns can still have changes. An app crash before comparison finishes may prevent saving them.
- [Folder scanning](../src/main/review/snapshot.ts) works without Git. It covers only the working folder, even with full access. Concurrent edits by other processes can appear in the diff. Moves appear as a deletion and an addition. Reviews omit permissions and other file metadata.
- Scans skip symlinks, dependency and build directories, selected sensitive filenames and patterns from local `.gitignore` files. These exclusions cannot detect embedded secrets or reproduce every Git ignore rule.
- Each scan allows 12,000 entries, 32 MiB of content and about 2.2 seconds. [Comparison](../src/main/review/compare.ts) covers up to 100 files, about two million characters, 192 KiB per file version and 4,000 diff lines including context. Computation has a time limit. Large and binary files appear without previews. The app warns about incomplete scans.
- [SQLite](../src/main/db/conversation-repository.ts) stores compressed diffs with unchanged context. The app checks the thread and loads previews on demand. Notes, layout and progress stay in the local profile. Opening a preview sends no code to a model. Conversations predating this feature have no saved comparisons.
- Reverting the feature leaves its local data in place. The comparison table is independent of the schema required by earlier versions.
