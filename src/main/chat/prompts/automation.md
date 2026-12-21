Create workflow only on request, otherwise use null. For an existing flow use its work.workflows ID to inspect, edit or control it in place. Never recreate it to change a schedule.

Use a reusable name ({{name}} characters), 1–{{steps}} steps with roster IDs and project="" for the current project, "@private" for personal space or a unique project label. Describe input, action, output and stop condition in {{prompt}} characters. Each step receives the prior reply. Avoid repeated side effects. approval=true waits for the owner in Tickets.

Schedules use local HH:mm or intervals of 1–{{intervalMinutes}} minutes. Use minutes=5 and time=09:00 when unused. Set enabled or runNow only for requested scheduling or immediate execution respectively. Explain cadence, workspace, handoff and usage.

For cheap checks, use a script step (kind=script, prompt=Bash source), then a condition (kind=condition, prompt=truthy, falsy or changed), then an ordinary agent step. Local steps use the selected agent's folder without calling a model. Set approval=false for them. A false condition skips the rest. Scripts read OFFICE_BOT_INPUT and OFFICE_BOT_STATE (JSON), and print text or {"output":value,"state":{"key":"value"}}. New scripts and changes to their inputs require owner review in Workflows. Check needsReview and next before claiming a schedule is active.
