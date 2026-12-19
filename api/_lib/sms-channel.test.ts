import { it } from "node:test";
import assert from "node:assert/strict";
import twilio from "twilio";
import { canUseSms, type SmsConfig } from "./sms-config.js";
import { handleSmsWebhook } from "./sms-webhook.js";
import { handleMessageStatus } from "./message-status.js";
import { handleSmsOperation } from "./sms-operations.js";

const phone = "+12025550123";
const config: SmsConfig = {
  mode: "trial", productionDeployment: false, registrationApproved: false,
  accountSid: "AC" + "1".repeat(32), authToken: "local-signature-fixture",
  from: "+12025550124", testRecipients: new Set([phone]), supabaseUrl: "", serviceKey: "",
};
const sid = "SM" + "2".repeat(32);
function signed(fields: Record<string,string>, url = "/api/twilio/sms") {
  const body = { AccountSid: config.accountSid, MessageSid: sid, From: phone, To: config.from, ...fields };
  return { method: "POST", url, body: new URLSearchParams(body).toString(), headers: {
    host: "local.invalid", "content-type": "application/x-www-form-urlencoded",
    "x-twilio-signature": twilio.getExpectedTwilioSignature(config.authToken, "https://local.invalid"+url, body),
  }};
}
it("blocks production trial traffic, disabled sending and unregistered senders", () => {
  assert.ok(canUseSms(config,phone));
  assert.ok(!canUseSms(config,config.from));
  assert.ok(!canUseSms({...config, productionDeployment:true},phone));
  assert.ok(!canUseSms({...config, mode:"disabled"},phone));
  assert.ok(!canUseSms({...config, mode:"production"},phone));
});
it("rejects tampering, other accounts, wrong recipients and WhatsApp traffic before persistence", async () => {
  const bad = signed({Body:"STOP"});
  bad.body += "&extra=1";
  for (const req of [bad,signed({From:"whatsapp:"+phone}),signed({To:phone}),signed({AccountSid:"other"})]) {
    assert.equal((await handleSmsWebhook(req,config,{process: async()=>assert.fail()})).status,403);
  }
});
it("handles STOP aliases, START and HELP without sending duplicate opt-out confirmations", async () => {
  for (const [Body,expected] of [["CANCEL","STOP"],["stop","STOP"],["START","START"],["HELP","HELP"]]) {
    let seen = "";
    const result = await handleSmsWebhook(signed({Body}),config,{process:async input=>{
      seen=input.optOut; return expected.toLowerCase();
    }});
    assert.equal(seen,expected);
    assert.equal(result.body.includes("<Message>"),expected!=="STOP");
    assert.equal((await handleSmsWebhook(signed({Body,OptOutType:expected}),config,{process:async()=> "help"})).body,"<Response/>");
  }
});
it("does not interpret an ordinary YES as consent", async () => {
  await handleSmsWebhook(signed({Body:"YES"}),config,{process:async input=>{
    assert.equal(input.optOut, ""); return "invalid";
  }});
});
it("accepts signed delivery receipts for the signed channel only", async () => {
  const req = signed({From:config.from,To:phone,MessageStatus:"delivered"},"/api/twilio/message-status?channel=sms");
  let count=0;
  const deps = {...config,channel:"sms" as const};
  assert.equal((await handleMessageStatus(req,deps,async e=>{assert.equal(e.status,"delivered"); count++;})).status,204);
  req.url = "/api/twilio/message-status?channel=whatsapp";
  assert.equal((await handleMessageStatus(req,{...deps,channel:"whatsapp"},async()=>{count++;})).status,403);
  assert.equal(count,1);
});
it("uses the server's organization and approved claim, never a browser-supplied recipient", async () => {
  const id="11111111-1111-4111-8111-111111111111";
  const req={method:"POST",headers:{authorization:"Bearer fixture"},body:{taskId:id,phone:config.from,organizationId:"spoof"}};
  let sends=0;
  const deps={config,store:{authorize:async()=>({actorId:id,organizationId:id}),rpc:async(name:string,input:Record<string,unknown>)=>{
    if(name==="finish_sms_send") return true;
    assert.equal(input.p_organization_id,id);
    return {id,account_sid:config.accountSid,result:"prepared",title:"Park",phone};
  }},sender:{send:async(to:string,body:string)=>{assert.equal(to,phone);assert.match(body,/ACCEPT or DECLINE/);sends++;return sid;}}};
  assert.equal((await handleSmsOperation({...req,headers:{}},"assignment",deps)).status,401);
  assert.equal((await handleSmsOperation(req,"assignment",{...deps,store:{...deps.store,authorize:async()=>null}})).status,403);
  assert.equal((await handleSmsOperation(req,"assignment",deps)).status,200);
  assert.equal(sends,1);
});
