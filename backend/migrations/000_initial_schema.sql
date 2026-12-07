-- Empty database baseline before migrations 001–006. Schema only, with no database data.
BEGIN;
--
--



SET LOCAL statement_timeout = 0;
SET LOCAL lock_timeout = 0;
SET LOCAL idle_in_transaction_session_timeout = 0;
SET LOCAL client_encoding = 'UTF8';
SET LOCAL standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', true);
SET LOCAL check_function_bodies = false;
SET LOCAL xmloption = content;
SET LOCAL client_min_messages = warning;
SET LOCAL row_security = off;

--
-- Name: update_timestamp(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_timestamp() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


--
-- Name: validate_trade_ring(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_trade_ring() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    participant_count INTEGER;
    valid_transfers INTEGER;
    accepted_count INTEGER;
BEGIN
    IF NEW.status IN ('ACCEPTED', 'COMPLETED') THEN

        SELECT COUNT(*),
               COUNT(*) FILTER (WHERE accepted = TRUE)
        INTO participant_count, accepted_count
        FROM trade_ring_participants
        WHERE ring_id = NEW.id;

        SELECT COUNT(*)
        INTO valid_transfers
        FROM trade_ring_participants p
        JOIN trade_ring_participants receiver
          ON receiver.ring_id = p.ring_id
         AND receiver.receives_listing_id = p.offered_listing_id
         AND receiver.user_id <> p.user_id
        WHERE p.ring_id = NEW.id;

        IF participant_count <> 3
           OR accepted_count <> 3
           OR valid_transfers <> 3 THEN
            RAISE EXCEPTION
                'Invalid circular trade: three users must form an accepted cycle';
        END IF;

    END IF;

    RETURN NEW;
END;
$$;


SET LOCAL default_tablespace = '';

SET LOCAL default_table_access_method = heap;

--
-- Name: auth_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone
);


--
-- Name: exchange_confirmations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.exchange_confirmations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    user_id uuid NOT NULL,
    challenge_hash text NOT NULL,
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    confirmed_at timestamp with time zone,
    CONSTRAINT exchange_confirmations_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'CONFIRMED'::character varying, 'EXPIRED'::character varying])::text[]))),
    CONSTRAINT valid_confirmation_timestamp CHECK (((((status)::text = 'CONFIRMED'::text) AND (confirmed_at IS NOT NULL)) OR (((status)::text <> 'CONFIRMED'::text) AND (confirmed_at IS NULL))))
);


--
-- Name: exchange_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.exchange_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    trade_offer_id uuid,
    trade_ring_id uuid,
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    purchase_request_id uuid,
    CONSTRAINT exchange_sessions_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'IN_PROGRESS'::character varying, 'VERIFIED'::character varying, 'DISPUTED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT one_exchange_source CHECK ((num_nonnulls(trade_offer_id, trade_ring_id, purchase_request_id) = 1))
);


--
-- Name: listing_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listing_images (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    listing_id uuid NOT NULL,
    image_url text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    cloudinary_public_id text,
    CONSTRAINT listing_images_position_check CHECK (("position" >= 0))
);


--
-- Name: listing_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listing_reservations (
    listing_id uuid NOT NULL,
    session_id uuid NOT NULL,
    reserved_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: listings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    title character varying(150) NOT NULL,
    description text,
    price numeric(12,2),
    listing_type character varying(10) NOT NULL,
    status character varying(15) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT listings_listing_type_check CHECK (((listing_type)::text = ANY ((ARRAY['SELL'::character varying, 'TRADE'::character varying, 'BOTH'::character varying])::text[]))),
    CONSTRAINT listings_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'RESERVED'::character varying, 'COMPLETED'::character varying, 'REMOVED'::character varying])::text[]))),
    CONSTRAINT sale_requires_price CHECK ((((listing_type)::text = 'TRADE'::text) OR (price IS NOT NULL))),
    CONSTRAINT valid_listing_price CHECK (((price IS NULL) OR (price >= (0)::numeric)))
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    user_id uuid NOT NULL,
    display_name character varying(100) NOT NULL,
    bio text,
    avatar_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: purchase_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    buyer_id uuid NOT NULL,
    listing_id uuid NOT NULL,
    offered_price numeric(12,2) NOT NULL,
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT purchase_requests_offered_price_check CHECK ((offered_price >= (0)::numeric)),
    CONSTRAINT purchase_requests_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'ACCEPTED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- Name: trade_offer_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trade_offer_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    offer_id uuid NOT NULL,
    listing_id uuid NOT NULL,
    offered_by_user_id uuid NOT NULL
);


--
-- Name: trade_offers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trade_offers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sender_id uuid NOT NULL,
    receiver_id uuid NOT NULL,
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT different_trade_users CHECK ((sender_id <> receiver_id)),
    CONSTRAINT trade_offers_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'ACCEPTED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- Name: trade_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trade_preferences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    desired_category character varying(100),
    desired_keywords text,
    min_estimated_value numeric(12,2),
    max_estimated_value numeric(12,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT trade_preferences_max_estimated_value_check CHECK ((max_estimated_value >= (0)::numeric)),
    CONSTRAINT trade_preferences_min_estimated_value_check CHECK ((min_estimated_value >= (0)::numeric)),
    CONSTRAINT valid_trade_value_range CHECK (((min_estimated_value IS NULL) OR (max_estimated_value IS NULL) OR (min_estimated_value <= max_estimated_value)))
);


--
-- Name: trade_ring_participants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trade_ring_participants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ring_id uuid NOT NULL,
    user_id uuid NOT NULL,
    offered_listing_id uuid NOT NULL,
    receives_listing_id uuid NOT NULL,
    "position" integer NOT NULL,
    accepted boolean DEFAULT false NOT NULL,
    CONSTRAINT ring_no_self_exchange CHECK ((offered_listing_id <> receives_listing_id)),
    CONSTRAINT trade_ring_participants_position_check CHECK (("position" >= 0))
);


--
-- Name: trade_rings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trade_rings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    status character varying(20) DEFAULT 'PROPOSED'::character varying NOT NULL,
    algorithm character varying(50) NOT NULL,
    score numeric(12,4),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT trade_rings_status_check CHECK (((status)::text = ANY ((ARRAY['PROPOSED'::character varying, 'ACCEPTED'::character varying, 'CANCELLED'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- Name: transaction_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transaction_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_id uuid,
    trade_offer_id uuid,
    purchase_request_id uuid,
    trade_ring_id uuid,
    event_type character varying(100) NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT one_event_subject CHECK ((((((trade_offer_id IS NOT NULL))::integer + ((purchase_request_id IS NOT NULL))::integer) + ((trade_ring_id IS NOT NULL))::integer) = 1))
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auth_sessions auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: exchange_confirmations exchange_confirmations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_confirmations
    ADD CONSTRAINT exchange_confirmations_pkey PRIMARY KEY (id);


--
-- Name: exchange_confirmations exchange_confirmations_session_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_confirmations
    ADD CONSTRAINT exchange_confirmations_session_id_user_id_key UNIQUE (session_id, user_id);


--
-- Name: exchange_sessions exchange_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_sessions
    ADD CONSTRAINT exchange_sessions_pkey PRIMARY KEY (id);


--
-- Name: listing_images listing_images_listing_id_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_images
    ADD CONSTRAINT listing_images_listing_id_position_key UNIQUE (listing_id, "position");


--
-- Name: listing_images listing_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_images
    ADD CONSTRAINT listing_images_pkey PRIMARY KEY (id);


--
-- Name: listing_reservations listing_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_reservations
    ADD CONSTRAINT listing_reservations_pkey PRIMARY KEY (listing_id);


--
-- Name: listings listings_id_owner_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT listings_id_owner_unique UNIQUE (id, owner_id);


--
-- Name: listings listings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT listings_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (user_id);


--
-- Name: purchase_requests purchase_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_pkey PRIMARY KEY (id);


--
-- Name: trade_offer_items trade_offer_items_offer_id_listing_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offer_items
    ADD CONSTRAINT trade_offer_items_offer_id_listing_id_key UNIQUE (offer_id, listing_id);


--
-- Name: trade_offer_items trade_offer_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offer_items
    ADD CONSTRAINT trade_offer_items_pkey PRIMARY KEY (id);


--
-- Name: trade_offers trade_offers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offers
    ADD CONSTRAINT trade_offers_pkey PRIMARY KEY (id);


--
-- Name: trade_preferences trade_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_preferences
    ADD CONSTRAINT trade_preferences_pkey PRIMARY KEY (id);


--
-- Name: trade_ring_participants trade_ring_participants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_pkey PRIMARY KEY (id);


--
-- Name: trade_ring_participants trade_ring_participants_ring_id_offered_listing_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_ring_id_offered_listing_id_key UNIQUE (ring_id, offered_listing_id);


--
-- Name: trade_ring_participants trade_ring_participants_ring_id_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_ring_id_position_key UNIQUE (ring_id, "position");


--
-- Name: trade_ring_participants trade_ring_participants_ring_id_receives_listing_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_ring_id_receives_listing_id_key UNIQUE (ring_id, receives_listing_id);


--
-- Name: trade_ring_participants trade_ring_participants_ring_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_ring_id_user_id_key UNIQUE (ring_id, user_id);


--
-- Name: trade_rings trade_rings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_rings
    ADD CONSTRAINT trade_rings_pkey PRIMARY KEY (id);


--
-- Name: transaction_events transaction_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_events
    ADD CONSTRAINT transaction_events_pkey PRIMARY KEY (id);


--
-- Name: exchange_confirmations unique_qr_challenge; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_confirmations
    ADD CONSTRAINT unique_qr_challenge UNIQUE (challenge_hash);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: idx_auth_sessions_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auth_sessions_user ON public.auth_sessions USING btree (user_id);


--
-- Name: idx_listing_reservations_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listing_reservations_session ON public.listing_reservations USING btree (session_id);


--
-- Name: idx_listings_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_owner ON public.listings USING btree (owner_id);


--
-- Name: idx_listings_type_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_listings_type_status ON public.listings USING btree (listing_type, status);


--
-- Name: idx_purchase_requests_buyer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_requests_buyer ON public.purchase_requests USING btree (buyer_id);


--
-- Name: idx_ring_participants_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ring_participants_user ON public.trade_ring_participants USING btree (user_id);


--
-- Name: idx_trade_offers_receiver; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trade_offers_receiver ON public.trade_offers USING btree (receiver_id, status);


--
-- Name: idx_trade_preferences_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trade_preferences_user ON public.trade_preferences USING btree (user_id);


--
-- Name: idx_transaction_events_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transaction_events_created ON public.transaction_events USING btree (created_at);


--
-- Name: listings listings_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER listings_updated_at BEFORE UPDATE ON public.listings FOR EACH ROW EXECUTE FUNCTION public.update_timestamp();


--
-- Name: purchase_requests purchase_requests_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER purchase_requests_updated_at BEFORE UPDATE ON public.purchase_requests FOR EACH ROW EXECUTE FUNCTION public.update_timestamp();


--
-- Name: trade_offers trade_offers_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trade_offers_updated_at BEFORE UPDATE ON public.trade_offers FOR EACH ROW EXECUTE FUNCTION public.update_timestamp();


--
-- Name: trade_rings trade_rings_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trade_rings_updated_at BEFORE UPDATE ON public.trade_rings FOR EACH ROW EXECUTE FUNCTION public.update_timestamp();


--
-- Name: users users_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.update_timestamp();


--
-- Name: trade_rings validate_trade_ring_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER validate_trade_ring_trigger BEFORE UPDATE OF status ON public.trade_rings FOR EACH ROW EXECUTE FUNCTION public.validate_trade_ring();


--
-- Name: auth_sessions auth_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: exchange_confirmations exchange_confirmations_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_confirmations
    ADD CONSTRAINT exchange_confirmations_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.exchange_sessions(id);


--
-- Name: exchange_confirmations exchange_confirmations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_confirmations
    ADD CONSTRAINT exchange_confirmations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: exchange_sessions exchange_sessions_purchase_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_sessions
    ADD CONSTRAINT exchange_sessions_purchase_request_id_fkey FOREIGN KEY (purchase_request_id) REFERENCES public.purchase_requests(id);


--
-- Name: exchange_sessions exchange_sessions_trade_offer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_sessions
    ADD CONSTRAINT exchange_sessions_trade_offer_id_fkey FOREIGN KEY (trade_offer_id) REFERENCES public.trade_offers(id);


--
-- Name: exchange_sessions exchange_sessions_trade_ring_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_sessions
    ADD CONSTRAINT exchange_sessions_trade_ring_id_fkey FOREIGN KEY (trade_ring_id) REFERENCES public.trade_rings(id);


--
-- Name: listing_images listing_images_listing_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_images
    ADD CONSTRAINT listing_images_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES public.listings(id) ON DELETE CASCADE;


--
-- Name: listing_reservations listing_reservations_listing_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_reservations
    ADD CONSTRAINT listing_reservations_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES public.listings(id);


--
-- Name: listing_reservations listing_reservations_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_reservations
    ADD CONSTRAINT listing_reservations_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.exchange_sessions(id);


--
-- Name: listings listings_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listings
    ADD CONSTRAINT listings_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id);


--
-- Name: trade_offer_items offered_item_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offer_items
    ADD CONSTRAINT offered_item_owner_fk FOREIGN KEY (listing_id, offered_by_user_id) REFERENCES public.listings(id, owner_id);


--
-- Name: profiles profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: purchase_requests purchase_requests_buyer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES public.users(id);


--
-- Name: purchase_requests purchase_requests_listing_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES public.listings(id);


--
-- Name: trade_ring_participants ring_offered_listing_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT ring_offered_listing_owner_fk FOREIGN KEY (offered_listing_id, user_id) REFERENCES public.listings(id, owner_id);


--
-- Name: trade_offer_items trade_offer_items_listing_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offer_items
    ADD CONSTRAINT trade_offer_items_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES public.listings(id);


--
-- Name: trade_offer_items trade_offer_items_offer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offer_items
    ADD CONSTRAINT trade_offer_items_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES public.trade_offers(id) ON DELETE CASCADE;


--
-- Name: trade_offer_items trade_offer_items_offered_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offer_items
    ADD CONSTRAINT trade_offer_items_offered_by_user_id_fkey FOREIGN KEY (offered_by_user_id) REFERENCES public.users(id);


--
-- Name: trade_offers trade_offers_receiver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offers
    ADD CONSTRAINT trade_offers_receiver_id_fkey FOREIGN KEY (receiver_id) REFERENCES public.users(id);


--
-- Name: trade_offers trade_offers_sender_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_offers
    ADD CONSTRAINT trade_offers_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.users(id);


--
-- Name: trade_preferences trade_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_preferences
    ADD CONSTRAINT trade_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: trade_ring_participants trade_ring_participants_offered_listing_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_offered_listing_id_fkey FOREIGN KEY (offered_listing_id) REFERENCES public.listings(id);


--
-- Name: trade_ring_participants trade_ring_participants_receives_listing_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_receives_listing_id_fkey FOREIGN KEY (receives_listing_id) REFERENCES public.listings(id);


--
-- Name: trade_ring_participants trade_ring_participants_ring_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_ring_id_fkey FOREIGN KEY (ring_id) REFERENCES public.trade_rings(id) ON DELETE CASCADE;


--
-- Name: trade_ring_participants trade_ring_participants_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trade_ring_participants
    ADD CONSTRAINT trade_ring_participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: transaction_events transaction_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_events
    ADD CONSTRAINT transaction_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: transaction_events transaction_events_purchase_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_events
    ADD CONSTRAINT transaction_events_purchase_request_id_fkey FOREIGN KEY (purchase_request_id) REFERENCES public.purchase_requests(id);


--
-- Name: transaction_events transaction_events_trade_offer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_events
    ADD CONSTRAINT transaction_events_trade_offer_id_fkey FOREIGN KEY (trade_offer_id) REFERENCES public.trade_offers(id);


--
-- Name: transaction_events transaction_events_trade_ring_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_events
    ADD CONSTRAINT transaction_events_trade_ring_id_fkey FOREIGN KEY (trade_ring_id) REFERENCES public.trade_rings(id);


--
--
COMMIT;
