# Office Bot feature map

## Finding your work

| Goal                    | Start here                                                                                    | What happens                                                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save an idea            | Tickets → Backlog                                                                             | You can assign an agent without starting work.                                                                                                        |
| Start work              | **Start** on a card or move it to **To do**                                                   | The assigned agent picks up the ticket when free and dependencies are satisfied. Unassigned cards wait.                                               |
| See who did what        | Ticket details → Comments                                                                     | Newest entries come first, including handoffs, answers and decisions.                                                                                 |
| Revisit an agent’s work | Conversation shortcuts on the ticket or a full ticket key in Team                             | Each participant has one shortcut. Team has the full history.                                                                                         |
| Group related tickets   | Ask any agent in chat or select **Goal** on the ticket                                        | Name a new or existing goal to group tickets. Click the goal on a card to filter the board. Choose **No goal** to remove the link.                    |
| Continue a discussion   | Start a comment with a selected **@agent** on a finished ticket or one in your **To do** list | The agent picks up your message in the ticket. Advice comes back to you. An explicit request can lead to changes using the agent’s usual permissions. |
| Unblock work            | Question under the ticket title                                                               | Submit a choice, a comment or both in the answer form. Ordinary comments leave the queue unchanged.                                                   |
| Request revisions       | Decision on a document version                                                                | Choose **Request changes** and add a comment. Approval applies to the displayed version.                                                              |
| Repeat a process        | Workflow                                                                                      | Define a schedule and steps. For a one-time handoff, describe it in a ticket.                                                                         |
| Switch languages        | Settings → Language                                                                           | New profiles use English. Choose Polski for Polish. The app remembers your choice after restart and preserves custom labels and message text.         |

## Recovery

| Situation                                | Action                                                           | What stays intact                                   |
| ---------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------- |
| Interrupted chat reply                   | Inspect changes and choose **Try again**                         | New message draft and original attachments          |
| Interrupted ticket                       | Open the changes on the ticket and choose **Resume work**        | Previous thread and folder, if access remains valid |
| Finished work with an undelivered report | Choose **Retry report** next to the final comment or in the plan | Comments, result and **Done** status                |

## Where decisions happen

| Area                                                                                                                             | Responsibility                                                        | Boundary                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Tickets](../src/renderer/features/tickets)                                                                                      | Board, filters, draft and answer form                                 | Commands include the current version. Opening or scrolling a ticket starts no work.                                                  |
| [Decisions](../src/shared/work/decision.ts)                                                                                      | Who answers, when to resume or hand off and how to finish an approval | Comments and answers use separate commands even when their fields look alike.                                                        |
| [Queue](../src/main/work/dispatcher.ts) and [ticket execution](../src/main/work/tickets/ticket-execution.ts)                     | Dependencies, availability, results, handoffs and reporting           | Work completion and report delivery have independent outcomes.                                                                       |
| [Team](../src/renderer/features/team) and [history](../src/main/db/conversation-repository.ts)                                   | Search and ticket links                                               | Each thread has one entry. Source message IDs or attachments establish links. Internal consultations and reports stay on the ticket. |
| [Chat](../src/renderer/features/chat) and [App](../src/renderer/app/App.tsx)                                                     | Threads, composition, attachments and response previews               | A name selects an agent. A thread ID selects a conversation. Switching chats grants no permissions.                                  |
| [Workspace](../src/main/workspace)                                                                                               | Workspace isolation, sessions and folder access                       | Reading history cannot restore file access.                                                                                          |
| [Workflow](../src/main/work/workflows)                                                                                           | Scheduling, steps, retries and pending decisions                      | Workflows use the shared decision rules.                                                                                             |
| [Files](../src/renderer/features/files), [Review](../src/renderer/features/review) and [Memory](../src/renderer/features/memory) | Shared files, changes per turn and saved facts                        | Each view has its own data source. Messages can link to files or reviews.                                                            |
| [Office](../src/renderer/features/office) and [Progress](../src/renderer/features/progress)                                      | Activity and progress indicators                                      | Animations leave ticket status unchanged.                                                                                            |

## Acceptance test example

Agent A hands a result to B. B requests corrections. A’s second attempt fails. Open the ticket and look for A’s first result, B’s notes and the recorded failure reason, if available. Search Team for the ticket key and check that the conversations match. Reopening an earlier attempt must preserve the owner and leave the job idle.
