-- Proposed only. Apply after review and a clean migration-history/dry-run check.
-- Existing WhatsApp functions, policies and operational rows are not replaced.
ALTER TABLE public.submissions ADD COLUMN messaging_channel text
  CHECK (messaging_channel IS NULL OR messaging_channel IN ('sms', 'whatsapp'));
ALTER TABLE public.submissions ADD CONSTRAINT sms_submission_has_no_photos CHECK (
  messaging_channel IS DISTINCT FROM 'sms' OR (before_photo_path IS NULL AND after_photo_path IS NULL)
);

CREATE TABLE public.sms_consents (
  account_sid text NOT NULL CHECK (account_sid ~ '^AC[0-9a-fA-F]{32}$'),
  phone text NOT NULL CHECK (phone ~ '^\+1[0-9]{10}$'),
  opted_in boolean NOT NULL,
  collector_id uuid REFERENCES public.collectors(id) ON DELETE SET NULL,
  consent_sid text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_sid, phone)
);
CREATE TABLE public.sms_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  collector_id uuid NOT NULL,
  task_id uuid NOT NULL,
  account_sid text NOT NULL,
  phone text NOT NULL,
  state text NOT NULL CHECK (state IN ('sending','awaiting_acceptance','waste_type','waste_quantity','notes','submitted','declined','stopped','failed')),
  waste_type text CHECK (char_length(waste_type) <= 120),
  quantity text CHECK (char_length(quantity) <= 120),
  outbound_sid text UNIQUE,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (task_id, organization_id) REFERENCES public.tasks(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (collector_id, organization_id) REFERENCES public.collectors(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (account_sid, phone) REFERENCES public.sms_consents(account_sid, phone)
);
CREATE UNIQUE INDEX sms_one_active_phone ON public.sms_sessions(account_sid, phone)
  WHERE state IN ('sending','awaiting_acceptance','waste_type','waste_quantity','notes');
CREATE UNIQUE INDEX sms_one_active_task ON public.sms_sessions(task_id)
  WHERE state IN ('sending','awaiting_acceptance','waste_type','waste_quantity','notes');
CREATE INDEX sms_sessions_organization ON public.sms_sessions(organization_id, collector_id);
CREATE TABLE public.sms_inbound_events (
  account_sid text NOT NULL,
  message_sid text NOT NULL CHECK (message_sid ~ '^SM[0-9a-fA-F]{32}$'),
  response_code text NOT NULL DEFAULT 'silent',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_sid, message_sid)
);
CREATE TABLE public.sms_review_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL UNIQUE,
  organization_id uuid NOT NULL,
  collector_id uuid NOT NULL,
  session_id uuid NOT NULL REFERENCES public.sms_sessions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  message_sid text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (submission_id, organization_id) REFERENCES public.submissions(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (collector_id, organization_id) REFERENCES public.collectors(id, organization_id)
);
CREATE INDEX sms_notifications_organization ON public.sms_review_notifications(organization_id);
CREATE TABLE public.messaging_delivery_events (
  channel text NOT NULL CHECK (channel IN ('sms','whatsapp')),
  account_sid text NOT NULL CHECK (account_sid ~ '^AC[0-9a-fA-F]{32}$'),
  message_sid text NOT NULL CHECK (message_sid ~ '^SM[0-9a-fA-F]{32}$'),
  status text NOT NULL CHECK (status IN ('accepted','scheduled','queued','sending','sent','delivered','undelivered','failed','read','canceled')),
  error_code text CHECK (error_code ~ '^[0-9]{3,6}$'),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(channel, account_sid, message_sid, status)
);

ALTER TABLE public.sms_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_inbound_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_review_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messaging_delivery_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sms_consents, public.sms_sessions, public.sms_inbound_events,
  public.sms_review_notifications, public.messaging_delivery_events FROM PUBLIC, anon, authenticated, service_role;
-- Server accesses tables exclusively through the restricted SECURITY DEFINER RPCs below.

CREATE FUNCTION public.sms_authorized(p_actor_id uuid, p_organization_id uuid, p_admin_only boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.organization_members m JOIN public.profiles p ON p.id = m.user_id
    WHERE m.user_id = p_actor_id AND m.organization_id = p_organization_id AND m.is_active
      AND p.active_organization_id = p_organization_id
      AND p.role::text IN ('admin','operator')
      AND m.role::text = ANY(CASE WHEN p_admin_only THEN ARRAY['admin'] ELSE ARRAY['admin','operator'] END));
$$;

CREATE FUNCTION public.prepare_sms_assignment(p_task_id uuid, p_organization_id uuid, p_actor_id uuid, p_account_sid text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t public.tasks%ROWTYPE; c public.collectors%ROWTYPE; s public.sms_sessions%ROWTYPE; new_id uuid;
BEGIN
  IF NOT public.sms_authorized(p_actor_id,p_organization_id,false) THEN RAISE EXCEPTION 'sms_forbidden'; END IF;
  SELECT * INTO t FROM public.tasks WHERE id=p_task_id AND organization_id=p_organization_id FOR UPDATE;
  IF t.id IS NULL OR t.status::text <> 'assigned' OR t.collector_id IS NULL THEN RETURN jsonb_build_object('result','unavailable'); END IF;
  SELECT * INTO c FROM public.collectors WHERE id=t.collector_id AND organization_id=p_organization_id FOR UPDATE;
  IF c.id IS NULL OR c.status::text<>'active' OR c.phone_e164 !~ '^\+1[0-9]{10}$' THEN RETURN jsonb_build_object('result','unavailable'); END IF;
  -- Do not choose between organizations sharing a phone.
  IF (SELECT count(*) FROM public.collectors WHERE phone_e164=c.phone_e164) <> 1 THEN RETURN jsonb_build_object('result','ambiguous'); END IF;
  PERFORM 1 FROM public.sms_consents WHERE account_sid=p_account_sid AND phone=c.phone_e164 AND collector_id=c.id AND opted_in FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result','consent_required'); END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_sessions w WHERE w.collector_id=c.id AND w.organization_id=p_organization_id
      AND w.assignment_status IN ('awaiting_response','accepted') AND w.expires_at>now()
      AND w.conversation_state::text <> 'submitted') THEN RETURN jsonb_build_object('result','busy'); END IF;
  SELECT * INTO s FROM public.sms_sessions WHERE account_sid=p_account_sid AND phone=c.phone_e164
    AND state IN ('sending','awaiting_acceptance','waste_type','waste_quantity','notes') FOR UPDATE;
  IF s.id IS NOT NULL THEN
    IF s.task_id=t.id AND s.outbound_sid IS NOT NULL AND s.expires_at>now() THEN RETURN jsonb_build_object('result','already_sent'); END IF;
    -- An uncertain send is deliberately never auto-retried, even after expiry.
    IF s.state='sending' OR s.expires_at>now() THEN RETURN jsonb_build_object('result','busy'); END IF;
    UPDATE public.sms_sessions SET state='stopped' WHERE id=s.id;
  END IF;
  INSERT INTO public.sms_sessions(organization_id,collector_id,task_id,account_sid,phone,state)
    VALUES(p_organization_id,c.id,t.id,p_account_sid,c.phone_e164,'sending') RETURNING id INTO new_id;
  RETURN jsonb_build_object('result','prepared','id',new_id,'phone',c.phone_e164,'title',t.title,'address',t.address,'account_sid',p_account_sid);
END;
$$;

CREATE FUNCTION public.finish_sms_send(p_id uuid, p_kind text, p_message_sid text, p_failed boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT p_failed AND coalesce(p_message_sid,'') !~ '^SM[0-9a-fA-F]{32}$' THEN RAISE EXCEPTION 'invalid_message_sid'; END IF;
  IF p_kind='assignment' THEN
    UPDATE public.sms_sessions SET state=CASE WHEN p_failed THEN 'failed' ELSE 'awaiting_acceptance' END,
      outbound_sid=p_message_sid WHERE id=p_id AND state='sending';
  ELSIF p_kind='notification' THEN
    UPDATE public.sms_review_notifications SET status=CASE WHEN p_failed THEN 'failed' ELSE 'sent' END,
      message_sid=p_message_sid WHERE id=p_id AND status='sending';
  ELSE RAISE EXCEPTION 'invalid_send_kind'; END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'send_not_claimed'; END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.process_sms_inbound(p_message_sid text, p_account_sid text, p_phone text,
  p_body text, p_opt_out text, p_has_media boolean, p_enabled boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c public.collectors%ROWTYPE; s public.sms_sessions%ROWTYPE; t public.tasks%ROWTYPE;
  reply_code text := 'silent'; clean_value text := btrim(coalesce(p_body,'')); new_submission uuid; affected integer;
BEGIN
  -- Serialize same phone, including consent changes and different simultaneous MessageSids.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_account_sid || ':' || p_phone,0));
  INSERT INTO public.sms_inbound_events(account_sid,message_sid) VALUES(p_account_sid,p_message_sid) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected=0 THEN RETURN 'silent'; END IF; -- suppress duplicate TwiML replies as well as writes
  IF p_opt_out='STOP' THEN
    INSERT INTO public.sms_consents(account_sid,phone,opted_in) VALUES(p_account_sid,p_phone,false)
      ON CONFLICT(account_sid,phone) DO UPDATE SET opted_in=false,updated_at=now();
    UPDATE public.sms_sessions SET state='stopped' WHERE account_sid=p_account_sid AND phone=p_phone
      AND state IN ('sending','awaiting_acceptance','waste_type','waste_quantity','notes');
  ELSE
    IF (SELECT count(*) FROM public.collectors WHERE phone_e164=p_phone) <> 1 THEN RETURN 'silent'; END IF;
    SELECT * INTO c FROM public.collectors WHERE phone_e164=p_phone;
    IF p_opt_out='START' AND p_enabled AND c.status::text='active' THEN
      INSERT INTO public.sms_consents(account_sid,phone,opted_in,collector_id,consent_sid) VALUES(p_account_sid,p_phone,true,c.id,p_message_sid)
        ON CONFLICT(account_sid,phone) DO UPDATE SET opted_in=true,updated_at=now(),collector_id=c.id,consent_sid=p_message_sid;
      IF p_enabled THEN reply_code := 'start'; END IF;
    ELSIF p_opt_out='HELP' THEN
      IF p_enabled THEN reply_code := 'help'; END IF;
    ELSIF p_enabled AND c.status::text='active' AND EXISTS (SELECT 1 FROM public.sms_consents WHERE account_sid=p_account_sid AND phone=p_phone AND collector_id=c.id AND opted_in) THEN
      -- Lock the task before its session, matching assignment/review lock ordering.
      SELECT task.* INTO t FROM public.tasks task JOIN public.sms_sessions session ON session.task_id=task.id
        AND session.organization_id=task.organization_id AND session.collector_id=task.collector_id
        WHERE session.account_sid=p_account_sid AND session.phone=p_phone AND session.collector_id=c.id
        AND session.organization_id=c.organization_id
        AND session.state IN ('awaiting_acceptance','waste_type','waste_quantity','notes') FOR UPDATE OF task;
      SELECT * INTO s FROM public.sms_sessions WHERE account_sid=p_account_sid AND phone=p_phone
        AND collector_id=c.id AND organization_id=c.organization_id
        AND state IN ('awaiting_acceptance','waste_type','waste_quantity','notes') FOR UPDATE;
      IF s.id IS NULL OR t.id IS NULL OR s.expires_at<=now() OR t.status::text NOT IN ('assigned','accepted','in_progress') THEN
        reply_code := 'unavailable';
      ELSIF p_has_media THEN reply_code := 'media';
      ELSIF s.state='awaiting_acceptance' AND t.status::text='assigned' THEN
        IF upper(clean_value) IN ('ACCEPT','DECLINE') THEN
          reply_code := CASE WHEN upper(clean_value)='ACCEPT' THEN 'waste_type' ELSE 'declined' END;
          UPDATE public.sms_sessions SET state=reply_code WHERE id=s.id;
          UPDATE public.tasks SET status=CASE WHEN reply_code='waste_type' THEN 'accepted'::public.task_status ELSE 'declined'::public.task_status END,updated_at=now() WHERE id=t.id;
          INSERT INTO public.task_events(organization_id,task_id,event_type,previous_status,new_status,actor_type,actor_id,metadata)
            VALUES(c.organization_id,t.id,'sms_' || lower(clean_value),t.status,
              CASE WHEN reply_code='waste_type' THEN 'accepted'::public.task_status ELSE 'declined'::public.task_status END,
              'collector',c.id,jsonb_build_object('channel','sms'));
        ELSE reply_code := 'acceptance'; END IF;
      ELSIF t.status::text NOT IN ('accepted','in_progress') THEN reply_code := 'unavailable';
      ELSIF clean_value='' OR clean_value ~ '[[:cntrl:]]' OR upper(clean_value) IN ('ACCEPT','DECLINE') THEN reply_code := 'invalid';
      ELSIF s.state IN ('waste_type','waste_quantity') THEN
        IF char_length(clean_value)>120 OR upper(clean_value)='SKIP' THEN reply_code := 'invalid';
        ELSIF s.state='waste_type' THEN
          UPDATE public.sms_sessions SET waste_type=clean_value,state='waste_quantity' WHERE id=s.id;
          UPDATE public.tasks SET status='in_progress',updated_at=now() WHERE id=t.id;
          reply_code := 'waste_quantity';
        ELSE
          UPDATE public.sms_sessions SET quantity=clean_value,state='notes' WHERE id=s.id;
          reply_code := 'notes';
        END IF;
      ELSIF s.state='notes' THEN
        IF char_length(clean_value)>1000 OR s.waste_type IS NULL OR s.quantity IS NULL THEN reply_code := 'invalid';
        ELSE
          INSERT INTO public.submissions(organization_id,task_id,collector_id,messaging_channel,waste_type,quantity_estimate,
            collector_notes,submitted_at,review_status,before_photo_path,after_photo_path)
            VALUES(c.organization_id,t.id,c.id,'sms',s.waste_type,s.quantity,
              '[SMS — no photo evidence]' || CASE WHEN upper(clean_value)='SKIP' THEN '' ELSE E'\n' || clean_value END,
              now(),'pending',NULL,NULL) RETURNING id INTO new_submission;
          UPDATE public.tasks SET status='submitted',updated_at=now() WHERE id=t.id;
          UPDATE public.sms_sessions SET state='submitted' WHERE id=s.id;
          INSERT INTO public.task_events(organization_id,task_id,event_type,previous_status,new_status,actor_type,actor_id,metadata)
            VALUES(c.organization_id,t.id,'submission_received',t.status,'submitted','collector',c.id,
              jsonb_build_object('channel','sms','photo_verified',false,'submission_id',new_submission));
          reply_code := 'submitted';
        END IF;
      ELSE reply_code := 'unavailable'; END IF;
    END IF;
  END IF;
  UPDATE public.sms_inbound_events SET response_code=reply_code WHERE account_sid=p_account_sid AND message_sid=p_message_sid;
  RETURN reply_code;
END;
$$;

CREATE FUNCTION public.review_sms_submission(p_submission_id uuid,p_organization_id uuid,p_actor_id uuid,p_decision text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE sub public.submissions%ROWTYPE; t public.tasks%ROWTYPE; s public.sms_sessions%ROWTYPE; notification uuid;
BEGIN
  IF NOT public.sms_authorized(p_actor_id,p_organization_id,true) THEN RAISE EXCEPTION 'sms_forbidden'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') OR (p_decision='rejected' AND (nullif(btrim(p_reason),'') IS NULL OR char_length(btrim(p_reason))>500)) THEN RAISE EXCEPTION 'invalid_review'; END IF;
  SELECT * INTO sub FROM public.submissions WHERE id=p_submission_id AND organization_id=p_organization_id AND messaging_channel='sms' FOR UPDATE;
  IF sub.id IS NULL THEN RAISE EXCEPTION 'sms_submission_not_found'; END IF;
  SELECT * INTO t FROM public.tasks WHERE id=sub.task_id AND organization_id=sub.organization_id AND collector_id=sub.collector_id FOR UPDATE;
  SELECT * INTO s FROM public.sms_sessions WHERE task_id=t.id AND organization_id=t.organization_id AND collector_id=t.collector_id AND state='submitted';
  IF t.id IS NULL OR s.id IS NULL THEN RAISE EXCEPTION 'sms_review_context_unavailable'; END IF;
  IF sub.review_status::text<>'pending' THEN
    IF sub.review_status::text<>p_decision THEN RAISE EXCEPTION 'decision_already_final'; END IF;
    SELECT id INTO notification FROM public.sms_review_notifications WHERE submission_id=sub.id;
    IF notification IS NULL THEN RAISE EXCEPTION 'sms_outbox_missing'; END IF;
    RETURN jsonb_build_object('notification_id',notification);
  END IF;
  IF t.status::text<>'submitted' THEN RAISE EXCEPTION 'task_not_submitted'; END IF;
  UPDATE public.submissions SET review_status=p_decision::public.review_status,reviewed_by=p_actor_id,reviewed_at=now(),updated_at=now(),
    rejection_reason=CASE WHEN p_decision='rejected' THEN btrim(p_reason) ELSE NULL END WHERE id=sub.id;
  UPDATE public.tasks SET status=p_decision::public.task_status,updated_at=now() WHERE id=t.id;
  INSERT INTO public.task_events(organization_id,task_id,event_type,previous_status,new_status,actor_type,actor_id,metadata)
    VALUES(t.organization_id,t.id,'submission_'||p_decision,t.status,p_decision::public.task_status,'admin',p_actor_id,
      jsonb_build_object('channel','sms','photo_verified',false,'submission_id',sub.id));
  INSERT INTO public.sms_review_notifications(submission_id,organization_id,collector_id,session_id)
    VALUES(sub.id,sub.organization_id,sub.collector_id,s.id) RETURNING id INTO notification;
  RETURN jsonb_build_object('notification_id',notification);
END;
$$;

CREATE FUNCTION public.claim_sms_notification(p_notification_id uuid,p_organization_id uuid,p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE n public.sms_review_notifications%ROWTYPE; s public.sms_sessions%ROWTYPE; sub public.submissions%ROWTYPE; t public.tasks%ROWTYPE;
BEGIN
  IF NOT public.sms_authorized(p_actor_id,p_organization_id,true) THEN RAISE EXCEPTION 'sms_forbidden'; END IF;
  SELECT * INTO n FROM public.sms_review_notifications WHERE id=p_notification_id AND organization_id=p_organization_id FOR UPDATE;
  IF n.id IS NULL THEN RAISE EXCEPTION 'notification_not_found'; END IF;
  IF n.status='sent' THEN RETURN jsonb_build_object('result','already_sent'); END IF;
  IF n.status='sending' OR n.attempts>=5 THEN RETURN jsonb_build_object('result','busy'); END IF;
  SELECT * INTO s FROM public.sms_sessions WHERE id=n.session_id AND organization_id=n.organization_id AND collector_id=n.collector_id;
  SELECT * INTO sub FROM public.submissions WHERE id=n.submission_id AND organization_id=n.organization_id AND messaging_channel='sms';
  SELECT * INTO t FROM public.tasks WHERE id=sub.task_id AND organization_id=n.organization_id AND collector_id=n.collector_id;
  IF s.id IS NULL OR sub.id IS NULL OR t.id IS NULL OR sub.review_status::text NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'notification_context_unavailable'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sms_consents WHERE account_sid=s.account_sid AND phone=s.phone AND collector_id=s.collector_id AND opted_in)
     OR (SELECT count(*) FROM public.collectors WHERE phone_e164=s.phone) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.collectors WHERE id=s.collector_id AND organization_id=s.organization_id AND phone_e164=s.phone AND status='active') THEN RETURN jsonb_build_object('result','consent_required'); END IF;
  UPDATE public.sms_review_notifications SET status='sending',attempts=attempts+1 WHERE id=n.id;
  RETURN jsonb_build_object('result','prepared','id',n.id,'phone',s.phone,'title',t.title,'decision',sub.review_status,'reason',sub.rejection_reason,'account_sid',s.account_sid);
END;
$$;

CREATE FUNCTION public.record_messaging_delivery(p_channel text,p_account_sid text,p_message_sid text,p_status text,p_error_code text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.messaging_delivery_events(channel,account_sid,message_sid,status,error_code)
    VALUES(p_channel,p_account_sid,p_message_sid,p_status,p_error_code) ON CONFLICT DO NOTHING;
$$;

-- Defense in depth: no SMS submission can enqueue a WhatsApp outcome even through an old caller.
CREATE FUNCTION public.prevent_sms_whatsapp_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.submissions WHERE id=NEW.submission_id AND messaging_channel='sms') THEN RAISE EXCEPTION 'sms_requires_sms_notification'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER prevent_sms_whatsapp_notification BEFORE INSERT ON public.whatsapp_review_notifications
  FOR EACH ROW EXECUTE FUNCTION public.prevent_sms_whatsapp_notification();

CREATE FUNCTION public.protect_sms_channel()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_TABLE_NAME='whatsapp_sessions' THEN
    IF NEW.assignment_status='awaiting_response' THEN
      PERFORM 1 FROM public.tasks WHERE id=NEW.task_id FOR UPDATE;
      IF EXISTS (SELECT 1 FROM public.sms_sessions WHERE collector_id=NEW.collector_id
          AND organization_id=NEW.organization_id AND state IN ('sending','awaiting_acceptance','waste_type','waste_quantity','notes')
          AND (expires_at>now() OR state='sending')) THEN RAISE EXCEPTION 'collector_sms_workflow_active'; END IF;
    END IF;
  ELSE
    IF NEW.collector_id IS DISTINCT FROM OLD.collector_id OR NEW.status::text='canceled' THEN
      UPDATE public.sms_sessions SET state='stopped' WHERE task_id=NEW.id AND organization_id=NEW.organization_id
        AND state IN ('sending','awaiting_acceptance','waste_type','waste_quantity','notes');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_sms_assignment BEFORE INSERT OR UPDATE ON public.whatsapp_sessions
  FOR EACH ROW EXECUTE FUNCTION public.protect_sms_channel();
CREATE TRIGGER cancel_sms_on_task_change AFTER UPDATE OF collector_id,status ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.protect_sms_channel();

CREATE FUNCTION public.protect_submission_channel()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF current_user IN ('anon','authenticated') AND
    ((TG_OP='INSERT' AND NEW.messaging_channel IS NOT NULL) OR
     (TG_OP='UPDATE' AND (OLD.messaging_channel='sms' OR NEW.messaging_channel IS DISTINCT FROM OLD.messaging_channel))) THEN
    RAISE EXCEPTION 'submission_channel_server_only';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_submission_channel BEFORE INSERT OR UPDATE ON public.submissions
  FOR EACH ROW EXECUTE FUNCTION public.protect_submission_channel();

REVOKE ALL ON FUNCTION public.sms_authorized(uuid,uuid,boolean),
  public.prepare_sms_assignment(uuid,uuid,uuid,text), public.finish_sms_send(uuid,text,text,boolean),
  public.process_sms_inbound(text,text,text,text,text,boolean,boolean), public.review_sms_submission(uuid,uuid,uuid,text,text),
  public.claim_sms_notification(uuid,uuid,uuid), public.record_messaging_delivery(text,text,text,text,text),
  public.prevent_sms_whatsapp_notification(), public.protect_sms_channel(), public.protect_submission_channel() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prepare_sms_assignment(uuid,uuid,uuid,text), public.finish_sms_send(uuid,text,text,boolean),
  public.process_sms_inbound(text,text,text,text,text,boolean,boolean), public.review_sms_submission(uuid,uuid,uuid,text,text),
  public.claim_sms_notification(uuid,uuid,uuid), public.record_messaging_delivery(text,text,text,text,text) TO service_role;
