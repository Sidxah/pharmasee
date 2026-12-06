"""PreToolUse guard for Bash: blocks commands that break the Lovable two-way sync
or leak secrets. Exit 2 blocks the call and shows the reason to Claude.
The permission deny rules cover the simple forms; this catches variants such as
`git -C . push --force` that a prefix rule cannot match."""
import json
import re
import sys

try:
    cmd = json.load(sys.stdin).get("tool_input", {}).get("command", "")
except Exception:
    sys.exit(0)

RULES = [
    (r"\bgit\b[^;&|]*\bpush\b[^;&|]*(--force\b|--force-with-lease\b|\s-f\b)",
     "Force push breaks the Lovable sync. Make a new commit instead."),
    (r"\bgit\b[^;&|]*\brebase\b", "No rebase: Lovable needs merge commits. Use `git merge`."),
    (r"\bgit\b[^;&|]*\bmerge\b[^;&|]*--squash\b", "No squash merges with Lovable. Use a merge commit."),
    (r"\bgit\b[^;&|]*\bbranch\b[^;&|]*\s-(D|d|m|M)\b",
     "Never delete or rename branches in a Lovable-synced repo."),
    (r"(^|[\s;&|])(cat|less|more|head|tail|bat|sed|awk|grep)\b[^;&|]*\.env\b",
     "Do not read .env files: secrets stay out of the conversation."),
    (r"\bgit\s+add\b[^;&|]*\.env\b", "Never stage .env files."),
]
for pattern, reason in RULES:
    if re.search(pattern, cmd):
        print(f"Blocked by hack-kit git-guard: {reason}", file=sys.stderr)
        sys.exit(2)
sys.exit(0)
