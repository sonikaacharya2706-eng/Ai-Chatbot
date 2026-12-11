import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'budgetwise.db');
const db = new DatabaseSync(dbPath);

// Enable foreign keys and WAL mode for reliable concurrent reads/writes
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT 'New Conversation',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
`);

const stmtListConversations = db.prepare(`
  SELECT
    c.id,
    c.title,
    c.created_at,
    c.updated_at,
    COUNT(m.id) AS message_count
  FROM conversations c
  LEFT JOIN messages m ON m.conversation_id = c.id
  GROUP BY c.id
  ORDER BY c.updated_at DESC, c.rowid DESC
`);

const stmtGetConversation = db.prepare(`
  SELECT id, title, created_at, updated_at
  FROM conversations
  WHERE id = ?
`);

const stmtGetMessages = db.prepare(`
  SELECT id, role, content, created_at
  FROM messages
  WHERE conversation_id = ?
  ORDER BY id ASC
`);

const stmtInsertConversation = db.prepare(`
  INSERT INTO conversations (id, title)
  VALUES (?, ?)
`);

const stmtUpdateConversationTitle = db.prepare(`
  UPDATE conversations
  SET title = ?, updated_at = datetime('now')
  WHERE id = ?
`);

const stmtTouchConversation = db.prepare(`
  UPDATE conversations
  SET updated_at = datetime('now')
  WHERE id = ?
`);

const stmtInsertMessage = db.prepare(`
  INSERT INTO messages (conversation_id, role, content)
  VALUES (?, ?, ?)
`);

const stmtDeleteConversation = db.prepare(`
  DELETE FROM conversations WHERE id = ?
`);

export function listConversations() {
  return stmtListConversations.all();
}

export function createConversation(id, title = 'New Conversation') {
  const existing = stmtGetConversation.get(id);
  if (existing) return existing;
  stmtInsertConversation.run(id, title);
  return stmtGetConversation.get(id);
}

export function getConversationWithMessages(id) {
  const conversation = stmtGetConversation.get(id);
  if (!conversation) return null;
  const messages = stmtGetMessages.all(id);
  return { conversation, messages };
}

export function addMessage(conversationId, role, content) {
  let conversation = stmtGetConversation.get(conversationId);
  if (!conversation) {
    const initialTitle = role === 'user' ? formatTitle(content) : 'New Conversation';
    createConversation(conversationId, initialTitle);
    conversation = stmtGetConversation.get(conversationId);
  } else if (role === 'user' && conversation.title === 'New Conversation') {
    stmtUpdateConversationTitle.run(formatTitle(content), conversationId);
  } else {
    stmtTouchConversation.run(conversationId);
  }

  const result = stmtInsertMessage.run(conversationId, role, content);
  return {
    id: Number(result.lastInsertRowid),
    conversation_id: conversationId,
    role,
    content
  };
}

export function deleteConversation(id) {
  const result = stmtDeleteConversation.run(id);
  return result.changes > 0;
}

function formatTitle(text) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Conversation';
  return clean.length > 42 ? clean.slice(0, 42) + '...' : clean;
}
