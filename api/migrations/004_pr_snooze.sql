-- Where to reach the other app, and the token it gave us for calling it.
ALTER TABLE integrations ADD COLUMN peer_url text;
ALTER TABLE integrations ADD COLUMN peer_token_enc text;

-- Ticked-off PRs stay hidden until Mergewatch reports an event newer than event_id.
-- Separate from pr_items, which is replaced on every push.
CREATE TABLE pr_snoozes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  node_id text NOT NULL,
  event_id bigint NOT NULL,
  PRIMARY KEY (user_id, node_id)
);
