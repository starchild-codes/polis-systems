import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { describe, it } from "node:test";

// A disposable, in-memory PostgreSQL runtime. No network or production fixtures.
// Set POLIS_PGLITE_MODULE to an externally installed @electric-sql/pglite/dist/index.js.
const modulePath = process.env.POLIS_PGLITE_MODULE;
const versions = ["20260720110000_production_schema_baseline", "20260720120000_add_whatsapp_webhook_events",
  "20260720130000_restrict_whatsapp_event_service_role_privileges", "20260720150000_add_whatsapp_assignment_workflow",
  "20260720160000_add_whatsapp_proof_submission_workflow", "20260720170000_harden_whatsapp_proof_trigger_privileges",
  "20260720180000_protect_active_whatsapp_proof_session", "20260721100000_fix_whatsapp_proof_photo_transition",
  "20260721110000_fix_whatsapp_proof_detail_transition", "20260721120000_add_whatsapp_review_notifications",
  "20261217120000_add_isolated_sms_workflow"];
const account = `AC${"1".repeat(32)}`;
let seq = 0;
const sid = () => `SM${(++seq).toString(16).padStart(32,"0")}`;
describe("SMS disposable database integration", { skip: !modulePath }, () => {
  it("runs real migrations, text-only approval/rejection, isolation, idempotency, opt-outs and rollback", async () => {
    const { PGlite } = await import(pathToFileURL(modulePath!).href);
    const db = new PGlite();
    try {
      await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
        CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb);
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
        CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
      for (const version of versions) await db.exec(await readFile(new URL(`../../supabase/migrations/${version}.sql`, import.meta.url),"utf8"));
      const one = async (sql: string, args: unknown[] = []) => (await db.query(sql,args)).rows[0];
      const org = (await one("insert into organizations(name) values('Local SMS fixture') returning id")).id;
      const otherOrg = (await one("insert into organizations(name) values('Other local fixture') returning id")).id;
      const actor = (await one("insert into auth.users values(gen_random_uuid(),'local@example.invalid','{}') returning id")).id;
      await db.query("insert into organization_members(organization_id,user_id,role) values($1,$2,'admin')",[org,actor]);
      await db.query("update profiles set role='admin',active_organization_id=$1 where id=$2",[org,actor]);
      const collector = (await one("insert into collectors(name,phone_e164,status,organization_id) values('Local collector','+12025550123','active',$1) returning id",[org])).id;
      const inbound = async (body: string, optOut = "", messageSid = sid(), enabled = true, hasMedia = false) =>
        (await one("select process_sms_inbound($1,$2,'+12025550123',$3,$4,$5,$6) as result",[messageSid,account,body,optOut,hasMedia,enabled])).result;
      const prepare = async (task: string, organization = org) => (await one("select prepare_sms_assignment($1,$2,$3,$4) as result",[task,organization,actor,account])).result;
      const task = async () => (await one("insert into tasks(title,hotspot_type,priority,status,collector_id,organization_id) values('Local task','mixed','medium','assigned',$1,$2) returning id",[collector,org])).id;
      const task1 = await task();
      assert.equal((await prepare(task1)).result,'consent_required');
      assert.equal(await inbound('START','START'),'start');
      const a = await prepare(task1);
      assert.equal(a.result,'prepared');
      await db.query("select finish_sms_send($1,'assignment',$2,false)",[a.id,sid()]);
      assert.equal((await prepare(task1)).result,'already_sent');
      const firstSid = sid();
      assert.equal(await inbound('ACCEPT','',firstSid),'waste_type');
      assert.equal(await inbound('ACCEPT','',firstSid),'silent');
      assert.equal(await inbound('photo','',sid(),true,true),'media');
      assert.equal(await inbound('Plastic'),'waste_quantity');
      assert.equal(await inbound('3 bags'),'notes');
      assert.equal(await inbound('SKIP'),'submitted');
      const sub = await one("select * from submissions where task_id=$1",[task1]);
      assert.equal(sub.messaging_channel,'sms'); assert.equal(sub.before_photo_path,null); assert.equal(sub.after_photo_path,null);
      assert.equal(sub.review_status,'pending'); assert.match(sub.collector_notes,/SMS — no photo evidence/);
      assert.equal(await inbound('SKIP'),'unavailable');
      assert.equal((await one("select count(*)::int as n from submissions where task_id=$1",[task1])).n,1);
      await assert.rejects(() => db.query("select review_sms_submission($1,$2,$3,'approved',null)",[sub.id,otherOrg,actor]));
      const n = (await one("select review_sms_submission($1,$2,$3,'approved',null) as result",[sub.id,org,actor])).result;
      assert.equal((await one("select status from tasks where id=$1",[task1])).status,'approved');
      assert.equal((await one("select count(*)::int as n from task_events where task_id=$1 and event_type='submission_approved'",[task1])).n,1);
      const repeated = (await one("select review_sms_submission($1,$2,$3,'approved',null) as result",[sub.id,org,actor])).result;
      assert.equal(repeated.notification_id,n.notification_id);
      const claim = (await one("select claim_sms_notification($1,$2,$3) as result",[n.notification_id,org,actor])).result;
      assert.equal(claim.result,'prepared');
      assert.equal((await one("select claim_sms_notification($1,$2,$3) as result",[n.notification_id,org,actor])).result.result,'busy');
      await db.query("select finish_sms_send($1,'notification',$2,false)",[n.notification_id,sid()]);
      assert.equal((await one("select claim_sms_notification($1,$2,$3) as result",[n.notification_id,org,actor])).result.result,'already_sent');
      await assert.rejects(() => db.query("select review_submission_with_whatsapp_outbox($1,$2,$3,'approved',null)",[sub.id,org,actor]));
      const task2 = await task(); const b = await prepare(task2);
      await db.query("select finish_sms_send($1,'assignment',$2,false)",[b.id,sid()]);
      assert.equal(await inbound('DECLINE'),'declined');
      assert.equal((await one("select status from tasks where id=$1",[task2])).status,'declined');
      const task3 = await task(); const c = await prepare(task3);
      await db.query("select finish_sms_send($1,'assignment',$2,false)",[c.id,sid()]);
      await inbound('ACCEPT'); await inbound('Organic'); await inbound('12 kg');
      // Genuine database failure must roll back both the new ledger and transition.
      await db.exec("CREATE FUNCTION fail_local_submission() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture_failure'; END $$; CREATE TRIGGER fail_local_submission BEFORE INSERT ON submissions FOR EACH ROW EXECUTE FUNCTION fail_local_submission();");
      const retrySid = sid();
      await assert.rejects(() => inbound('Done','',retrySid));
      assert.equal((await one("select count(*)::int as n from sms_inbound_events where message_sid=$1",[retrySid])).n,0);
      assert.equal((await one("select state from sms_sessions where id=$1",[c.id])).state,'notes');
      await db.exec("DROP TRIGGER fail_local_submission ON submissions; DROP FUNCTION fail_local_submission();");
      assert.equal(await inbound('Done','',retrySid),'submitted');
      const sub3 = await one("select * from submissions where task_id=$1",[task3]);
      const n3 = (await one("select review_sms_submission($1,$2,$3,'rejected','Please contact the supervisor') as result",[sub3.id,org,actor])).result;
      assert.equal((await one("select rejection_reason from submissions where id=$1",[sub3.id])).rejection_reason,'Please contact the supervisor');
      await inbound('STOP','STOP');
      assert.equal((await one("select claim_sms_notification($1,$2,$3) as result",[n3.notification_id,org,actor])).result.result,'consent_required');
      assert.equal(await inbound('START','START',sid(),false),'silent');
      await assert.rejects(() => prepare(task1,otherOrg));
      await db.query("update profiles set role='pending' where id=$1",[actor]);
      await assert.rejects(() => prepare(task2));
      const security = await one("select has_function_privilege('authenticated','public.process_sms_inbound(text,text,text,text,text,boolean,boolean)','execute') as browser,has_function_privilege('service_role','public.process_sms_inbound(text,text,text,text,text,boolean,boolean)','execute') as server,relrowsecurity as rls from pg_class where oid='public.sms_sessions'::regclass");
      assert.equal(security.browser,false); assert.equal(security.server,true); assert.equal(security.rls,true);
    } finally { await db.close(); }
  });
});
