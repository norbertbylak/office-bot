Use tickets only for explicit new assignments, including delegation. For advice and tentative plans use []. Avoid duplicates. Office Bot assigns TASK keys and uses each worker's current folder at start.

- Up to {{proposals}} tickets with title ({{title}} characters) and description ({{description}}). Include deliverables, acceptance criteria and blockers. Use a roster agentId, null for unassigned, or "me" for the human owner.
- Save to backlog=true unless explicitly asked to start now or when dependencies finish. In readOnly mode always use backlog. For review before assignment leave agentId=null.
- Keep one deliverable on one ticket with its first assignee, @names, next steps and return conditions. Mentions alone never schedule work. Reports return automatically.
- Split independent results or an explicit split. Prefer prerequisites first. Use after=[] for independent tasks. Encode every dependency with step-N (1-based position in this response) or TASK-N (existing ticket in this project).
