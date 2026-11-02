-- Links to other apps. token_hash is the SHA-256 of a bearer token the other app sends us.
CREATE TABLE integrations (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('mergewatch')),
  token_hash text UNIQUE,
  last_push_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

-- Mirror of the PRs Mergewatch says need attention. Replaced wholesale on every push.
CREATE TABLE pr_items (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  node_id text NOT NULL,
  repo text NOT NULL,
  number integer NOT NULL,
  title text NOT NULL,
  url text NOT NULL,
  status text NOT NULL,
  section text NOT NULL CHECK (section IN ('needs', 'waiting')),
  role text NOT NULL,
  reason text NOT NULL DEFAULT '',
  unread_count integer NOT NULL DEFAULT 0,
  latest_event_id bigint NOT NULL DEFAULT 0,
  last_activity_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, node_id)
);
