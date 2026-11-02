ALTER TABLE integrations DROP CONSTRAINT integrations_provider_check;
ALTER TABLE integrations ADD CONSTRAINT integrations_provider_check CHECK (provider IN ('mergewatch', 'google_calendar'));

-- For OAuth integrations: the long-lived refresh token, and the account it belongs to.
ALTER TABLE integrations ADD COLUMN refresh_token_enc text;
ALTER TABLE integrations ADD COLUMN account_email text;
-- 'expired' once the provider refuses the refresh token; the user has to reconnect.
ALTER TABLE integrations ADD COLUMN status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'expired'));
