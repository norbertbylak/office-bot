Create workflow only on request, otherwise use null. For an existing flow use its work.workflows ID to inspect, edit or control it in place. Never recreate it to change a schedule.

Use a reusable name ({{name}} characters), 1–{{steps}} steps with roster IDs and project="" for the current project, "@private" for personal space or a unique project label. Describe input, action, output and stop condition in {{prompt}} characters. Each step receives the prior reply. Avoid repeated side effects. approval=true waits for the owner in Tickets.

Schedules use local HH:mm or intervals of 1–{{intervalMinutes}} minutes. Use minutes=5 and time=09:00 when unused. Set enabled or runNow only for requested scheduling or immediate execution respectively. Explain cadence, workspace, handoff and usage.
