CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  password_hash text,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Session and login token ids are SHA-256 hashes of the secret the client holds,
-- so a leaked table can't be replayed.
CREATE TABLE sessions (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id_idx ON sessions(user_id);

CREATE TABLE magic_link_tokens (
  id text PRIMARY KEY,
  email citext NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX magic_link_tokens_email_idx ON magic_link_tokens(email);

CREATE TABLE tasks (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 500),
  done boolean NOT NULL DEFAULT false,
  due date,
  priority text CHECK (priority IN ('high', 'medium', 'low')),
  project text CHECK (length(project) <= 100),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 5000),
  subtasks jsonb NOT NULL DEFAULT '[]',
  jira_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_user_created_idx ON tasks(user_id, created_at);
