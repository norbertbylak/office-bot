import { DatabaseSync } from "node:sqlite";
import { turnKind } from "./conversation-repository";

const schemaVersion = 13;

export function openDatabase(path: string) {
  return openVersionedDatabase(path, schemaVersion, initializeWorkspace, true);
}

function initializeWorkspace(db: DatabaseSync, version: number) {
  migrate(db, version);
  db.exec("UPDATE turns SET status='interrupted' WHERE status='running'");
}

export function openVersionedDatabase(
  path: string,
  supported: number,
  initialize: (db: DatabaseSync, version: number) => void,
  useWal = false,
) {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA foreign_keys=ON");
    transaction(db, () => {
      const version = Number(
        db.prepare("PRAGMA user_version").get()?.user_version,
      );
      if (!Number.isInteger(version) || version < 0 || version > supported)
        throw new Error("Unsupported workspace database version");
      initialize(db, version);
      if (version < supported) db.exec(`PRAGMA user_version=${supported}`);
    });
    if (useWal) db.exec("PRAGMA journal_mode=WAL");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function migrate(db: DatabaseSync, version: number) {
  db.exec(`
      CREATE TABLE IF NOT EXISTS accepted_commands(id TEXT PRIMARY KEY, digest TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS threads(
        id TEXT PRIMARY KEY, project TEXT NOT NULL, agent TEXT NOT NULL, title TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS drafts(
        key TEXT PRIMARY KEY, thread TEXT REFERENCES threads(id) ON DELETE CASCADE, value TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS threads_owner ON threads(project,agent);
      CREATE TABLE IF NOT EXISTS turns(
        id TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES threads(id), text TEXT NOT NULL,
        provider TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '', status TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS turn_mentions(
        turn TEXT PRIMARY KEY REFERENCES turns(id) ON DELETE CASCADE, ranges TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS turns_thread ON turns(thread);
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_turn ON turns(thread) WHERE status='running';
      CREATE TABLE IF NOT EXISTS chat_files(id TEXT PRIMARY KEY,thread TEXT NOT NULL REFERENCES threads(id),name TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS upload_devices(file TEXT PRIMARY KEY REFERENCES chat_files(id) ON DELETE CASCADE,device TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS files_thread ON chat_files(thread);
      CREATE TABLE IF NOT EXISTS turn_files(turn TEXT NOT NULL REFERENCES turns(id),file TEXT NOT NULL REFERENCES chat_files(id),PRIMARY KEY(turn,file));
      CREATE INDEX IF NOT EXISTS file_turns ON turn_files(file);
      CREATE TABLE IF NOT EXISTS facts(
        id INTEGER PRIMARY KEY AUTOINCREMENT, project TEXT NOT NULL, agent TEXT NOT NULL,
        text TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES turns(id), UNIQUE(project,agent,text)
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS fact_search USING fts5(text,content='facts',content_rowid='id');
      CREATE TRIGGER IF NOT EXISTS fact_add AFTER INSERT ON facts BEGIN
        INSERT INTO fact_search(rowid,text) VALUES (new.id,new.text); END;
      CREATE TRIGGER IF NOT EXISTS fact_remove AFTER DELETE ON facts BEGIN
        INSERT INTO fact_search(fact_search,rowid,text) VALUES ('delete',old.id,old.text); END;
      CREATE TRIGGER IF NOT EXISTS fact_edit AFTER UPDATE OF text ON facts BEGIN
        INSERT INTO fact_search(fact_search,rowid,text) VALUES ('delete',old.id,old.text);
        INSERT INTO fact_search(rowid,text) VALUES (new.id,new.text); END;
      CREATE TABLE IF NOT EXISTS projects(path TEXT PRIMARY KEY NOT NULL);
      CREATE TABLE IF NOT EXISTS agent_locations(agent TEXT PRIMARY KEY NOT NULL, location TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS provider_sessions(
        thread TEXT NOT NULL REFERENCES threads(id), provider TEXT NOT NULL, external_id TEXT NOT NULL,
        last_turn TEXT REFERENCES turns(id), PRIMARY KEY(thread,provider), UNIQUE(provider,external_id)
      );
      CREATE TABLE IF NOT EXISTS turn_reviews(
        turn TEXT PRIMARY KEY REFERENCES turns(id) ON DELETE CASCADE,
        summary TEXT NOT NULL, payload BLOB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS ticket_goals(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ticket_files(
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, content BLOB NOT NULL,
        draft TEXT REFERENCES drafts(key) ON DELETE CASCADE,
        ticket INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
        CHECK ((draft IS NULL) != (ticket IS NULL))
      );
      CREATE INDEX IF NOT EXISTS ticket_files_draft ON ticket_files(draft);
      CREATE INDEX IF NOT EXISTS ticket_files_ticket ON ticket_files(ticket);
      CREATE TABLE IF NOT EXISTS turn_work(
        turn TEXT PRIMARY KEY REFERENCES turns(id), started_at INTEGER NOT NULL, finished_at INTEGER, steps TEXT NOT NULL DEFAULT '[]'
      );
      CREATE INDEX IF NOT EXISTS recent_work ON turn_work(finished_at);
      CREATE TABLE IF NOT EXISTS achievements(goal TEXT PRIMARY KEY, stars INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS furnishings(item TEXT PRIMARY KEY, price INTEGER NOT NULL, placed INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS work_days(day TEXT PRIMARY KEY, duration INTEGER NOT NULL);
    `);
  if (version === 0) {
    db.exec(`
          INSERT OR IGNORE INTO projects(path) SELECT DISTINCT project FROM threads;
          INSERT OR IGNORE INTO projects(path) SELECT value FROM settings WHERE key='project';
          DELETE FROM settings WHERE key='project';
        `);
  }
  if (version < 3) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS workflows(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS workflow_runs(id INTEGER PRIMARY KEY AUTOINCREMENT, flow INTEGER NOT NULL REFERENCES workflows(id) ON DELETE CASCADE, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS runs_flow ON workflow_runs(flow);
      CREATE UNIQUE INDEX IF NOT EXISTS one_run ON workflow_runs(flow) WHERE json_extract(data,'$.status') IN ('queued','working','waiting');
      CREATE TABLE IF NOT EXISTS turn_context(
        turn TEXT PRIMARY KEY REFERENCES turns(id), tickets TEXT NOT NULL, automatic INTEGER NOT NULL
      );
    `);
  }
  if (version < 4) {
    db.exec(`
        DROP TABLE IF EXISTS reviews;
        DELETE FROM workflow_runs WHERE json_extract(data, '$.status')='waiting' AND json_extract(data, '$.ticketId') IS NULL;
      `);
  }
  if (version < 5) {
    // A folder selected before sharing was introduced belongs only to its existing users.
    db.exec(`CREATE TABLE IF NOT EXISTS project_grants(
        project TEXT NOT NULL REFERENCES projects(path) ON DELETE CASCADE,
        agent TEXT NOT NULL, level TEXT NOT NULL, PRIMARY KEY(project,agent));
        CREATE TABLE IF NOT EXISTS computers(agent TEXT PRIMARY KEY NOT NULL);`);
    if (
      !db
        .prepare(
          "SELECT 1 FROM pragma_table_info('projects') WHERE name='team'",
        )
        .get()
    ) {
      db.exec(
        "ALTER TABLE projects ADD COLUMN team TEXT NOT NULL DEFAULT 'none'",
      );
    }
    db.exec(`
        INSERT OR IGNORE INTO project_grants
        SELECT location,agent,'write' FROM agent_locations JOIN projects ON location=path;
        INSERT OR IGNORE INTO computers SELECT agent FROM agent_locations WHERE location='computer:'||agent;
      `);
  }
  if (version < 6) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS execution_settings(
          owner TEXT NOT NULL, capability TEXT NOT NULL, enabled INTEGER NOT NULL,
          PRIMARY KEY(owner,capability)
        );
        DELETE FROM provider_sessions;
        DELETE FROM agent_locations WHERE location='computer:'||agent;
        DROP TABLE IF EXISTS computers;
      `);
  }
  if (version < 8) {
    db.exec(`
        UPDATE tickets SET data=json_remove(
          json_set(data,'$.creatorId',(
            SELECT h.agent FROM turns t JOIN threads h ON h.id=t.thread
            WHERE t.id=json_extract(tickets.data,'$.source')
          )), '$.askFirstId', '$.corrections'
        );
        UPDATE tickets SET data=json_remove(data,'$.report')
          WHERE json_extract(data,'$.creatorId') IS NOT json_extract(data,'$.reportToId');
        UPDATE tickets SET data=json_remove(data,'$.reportToId');
        UPDATE tickets SET data=json_set(data,'$.agentId',json_extract(data,'$.questions[#-1].agentId'))
          WHERE json_extract(data,'$.status')='consulting';
        CREATE INDEX IF NOT EXISTS report_queue ON tickets(json_extract(data,'$.report.state'));
      `);
  }
  if (version < 9) {
    if (
      !db
        .prepare(
          "SELECT 1 FROM pragma_table_info('turn_context') WHERE name='project'",
        )
        .get()
    )
      db.exec("ALTER TABLE turn_context ADD COLUMN project TEXT");
    db.exec(`
        INSERT OR IGNORE INTO turn_context(turn,tickets,automatic) SELECT id,'[]',0 FROM turns;
        UPDATE turn_context SET project=(
          SELECT h.project FROM turns t JOIN threads h ON h.id=t.thread WHERE t.id=turn_context.turn
        ) WHERE project IS NULL;
        CREATE INDEX IF NOT EXISTS threads_agent ON threads(agent);
      `);
  }
  if (version < 10) {
    db.exec(`
        UPDATE tickets SET data=json_remove(data,'$.workVersion')
          WHERE json_type(data,'$.workVersion') IS NOT NULL;
        UPDATE tickets SET data=json_set(data,'$.activity',json((
          SELECT json_group_array(json_remove(value,'$.verification') ORDER BY key)
          FROM json_each(tickets.data,'$.activity')
        ))) WHERE EXISTS (
          SELECT 1 FROM json_each(tickets.data,'$.activity')
          WHERE json_type(value,'$.verification') IS NOT NULL
        );
      `);
  }
  if (version < 11) {
    // Older native sessions can contain context from other projects.
    db.exec("DELETE FROM provider_sessions");
  }
  if (version < 12) {
    // Early v10 upgrades stored the activity array as a JSON string when
    // removing verification metadata. Restore the array without replaying it.
    db.exec(`
      UPDATE tickets SET data=json_set(data,'$.activity',json(data->>'activity'))
      WHERE json_type(data,'$.activity')='text'
        AND json_valid(data->>'activity')
        AND json_type(data->>'activity')='array';
    `);
  }
  if (version < 13) {
    // A worker chat can outlive its ticket. Keep the checkout identity until
    // the thread itself is removed, including for existing worker chats.
    db.exec(`
      CREATE TABLE IF NOT EXISTS thread_worktrees(
        thread TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
        project TEXT NOT NULL, ticket INTEGER NOT NULL, PRIMARY KEY(thread,project)
      );
      INSERT OR IGNORE INTO thread_worktrees(thread,project,ticket)
        SELECT t.thread,c.project,k.id FROM turn_context c
        JOIN turns t ON t.id=c.turn
        JOIN tickets k ON k.id=json_extract(c.tickets,'$[0]')
        WHERE c.automatic=${turnKind.job} AND c.project=json_extract(k.data,'$.worktreeProject');
    `);
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS tickets_stage ON tickets(json_extract(data,'$.status'))",
  );
}

export function transaction<T>(db: DatabaseSync, write: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
