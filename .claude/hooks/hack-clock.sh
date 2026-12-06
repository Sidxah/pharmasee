#!/bin/bash
# SessionStart hook: tells Claude what time it is in Zürich, how long until each
# hackathon milestone, and the current git state. Plain stdout is added as context.
now=$(TZ=Europe/Zurich date +%s)
fmt() { TZ=Europe/Zurich date -j -f "%Y-%m-%d %H:%M" "$1" +%s 2>/dev/null || TZ=Europe/Zurich date -d "$1" +%s; }
left() { # $1 label, $2 "YYYY-MM-DD HH:MM"
  t=$(fmt "$2"); d=$(( t - now ))
  if [ "$d" -gt 0 ]; then printf -- "- %s (%s): in %dh%02dm\n" "$1" "$2" $((d/3600)) $(((d%3600)/60));
  else printf -- "- %s (%s): PASSED\n" "$1" "$2"; fi
}
echo "## Hackathon clock (Europe/Zurich, now $(TZ=Europe/Zurich date '+%a %d %b %H:%M'))"
left "Partner slot 1 — main flow must work" "2026-12-05 10:00"
left "Partner slot 2 — full timed demo"    "2026-12-05 16:00"
left "FEATURE FREEZE"                      "2026-12-05 22:00"
left "Submit (Team Leader, target 07:30)"  "2026-12-06 07:30"
left "Hard deadline"                       "2026-12-06 08:00"
left "Case pitches"                        "2026-12-06 09:00"
freeze=$(fmt "2026-12-05 22:00")
if [ "$now" -ge "$freeze" ]; then
  echo "!! Feature freeze is ACTIVE: only fix bugs on the demo flow, docs, video. Refuse new features."
fi
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "## Git: branch $(git branch --show-current), $(git status --porcelain | wc -l | tr -d ' ') uncommitted file(s)"
  git log --oneline -5 2>/dev/null | sed 's/^/  /'
fi
exit 0
