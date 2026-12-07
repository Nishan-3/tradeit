BEGIN;

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_user_id uuid NOT NULL REFERENCES users (id),
  second_user_id uuid NOT NULL REFERENCES users (id),
  listing_id uuid REFERENCES listings (id) ON DELETE SET NULL,
  listing_title text,
  last_message_number bigint NOT NULL DEFAULT 0 CHECK (last_message_number >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (first_user_id < second_user_id),
  UNIQUE (first_user_id, second_user_id, listing_id)
);

CREATE INDEX conversations_first_activity_idx ON conversations (first_user_id, updated_at DESC, id DESC);
CREATE INDEX conversations_second_activity_idx ON conversations (second_user_id, updated_at DESC, id DESC);
CREATE INDEX conversations_listing_idx ON conversations (listing_id);

CREATE TABLE messages (
  conversation_id uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  message_number bigint NOT NULL CHECK (message_number > 0),
  -- The sender is one of the conversation's two users by construction.
  sender_is_first boolean NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000 AND body ~ '[^[:space:]]'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, message_number)
);

COMMIT;
