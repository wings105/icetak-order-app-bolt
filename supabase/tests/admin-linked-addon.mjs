import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const moduleName = process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite';
const { PGlite } = await import(moduleName);
const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create role service_role;
create table customers(id uuid primary key,phone text);
create table orders(
 id uuid primary key,customer_id uuid,order_no text,public_token text,date_need date,created_at timestamptz default now(),
 delivery_method text,delivery text,delivery_name text,delivery_phone text,delivery_address text,delivery_postcode text,delivery_city text,delivery_state text,
 payment_status text,pickup_collected_at timestamptz,delivered_at timestamptz,tracking text,connote_url text,status text,admin_status text,
 shipment_status_group text,fulfillment_stage text,source text,production_completed_at timestamptz
);
create table shipments(id uuid default gen_random_uuid() primary key,order_id uuid,archived_at timestamptz,cancelled_at timestamptz);
create table fulfillment_groups(id uuid primary key,master_order_id uuid,created_at timestamptz default now());
create table fulfillment_group_orders(fulfillment_group_id uuid,order_id uuid,role text);
create table unmatched_payment_transactions(transaction_id text,amount numeric,paid_at timestamptz default now(),created_at timestamptz default now(),sender_name text);
create table payment_transactions(transaction_id text,order_id uuid);
create table payment_sessions(transaction_id text);
create table qrpay_order_drafts(id uuid primary key,working_draft jsonb,order_id uuid,order_no text,
 combine_with_order_id uuid,shipping_fee numeric,payment_status text,draft_total numeric,status text,transaction_id text,admin_approved_at timestamptz);
create function icetak_order_component_readiness(p uuid) returns jsonb language sql as $$ select '{"total_components":0}'::jsonb $$;
create table order_items(id uuid default gen_random_uuid(), order_id uuid,title text,qty integer,size text);
-- Stub the already-live canonical mutation; no real customer/payment/courier service is used.
create function icetak_admin_link_payment_to_draft_and_finalize(tx text,did uuid,actor text,mismatch boolean)
returns jsonb language plpgsql as $$
begin
 if mismatch then raise exception 'mismatch bypass'; end if;
 update qrpay_order_drafts set transaction_id=tx,payment_status='paid' where id=did;
 return '{"success":true}'::jsonb;
end $$;
`);
await db.exec(await readFile(new URL('../migrations/20261214152518_admin_linked_addon.sql',import.meta.url),'utf8'));
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const master=id(1),child=id(2),customer=id(3),draft=id(4),other=id(5),group=id(6);
const one=async(sql,args=[])=> (await db.query(sql,args)).rows[0]?.v;
await db.exec(`insert into customers values ('${customer}','60129999999'),('${id(10)}','60128888888');
insert into orders(id,customer_id,order_no,public_token,delivery_method,delivery_name,delivery_phone,delivery_address,delivery_postcode,delivery_city,delivery_state,payment_status,status,source,production_completed_at)
values ('${master}','${customer}','IC260101-0001','test-token-master','spx','Synthetic','60129999999','1 Jalan Ujian','16000','Test City','Kelantan','paid','Ready to Process','draft_engine',now()),
('${child}','${customer}','IC260101-0002','test-token-child','spx','Synthetic','60129999999','1 Jalan Ujian','16000','Test City','Kelantan','paid','Ready to Process','draft_engine',null),
('${other}','${id(10)}','IC260101-0003','test-token-other','pickup','Different','60128888888','','','','','paid','Ready to Process','draft_engine',null);
insert into unmatched_payment_transactions(transaction_id,amount) values ('synth-exact-20',20),('synth-under-19',19),('synth-already',20),('synth-dupe',20),('synth-dupe',20);
insert into payment_transactions values ('synth-already','${other}');
insert into order_items(order_id,title,qty,size) values ('${master}','Acrylic original',1,'A6'),('${child}','Acrylic extra',1,'A6'),('${other}','Unrelated',1,'A5');
`);
const parent=await one("select icetak_admin_addon_parent('IC260101-0001') v");
assert.equal(parent.can_combine,true);
assert.equal(parent.delivery,'spx');
assert.equal(await one("select icetak_admin_addon_bank('synth-already') v"),null);
assert.equal(await one("select icetak_admin_addon_bank('synth-dupe') v"),null);
assert.equal((await one("select icetak_admin_addon_bank('synth-exact-20') v")).amount,20);
const work={icetak_addon:{parent_id:master,parent_no:'IC260101-0001',combine:true},combine_with_order_id:master,delivery:'spx',delivery_fee:0,customer:parent.customer};
await db.query("insert into qrpay_order_drafts(id,working_draft,combine_with_order_id,shipping_fee,draft_total,status,payment_status) values($1,$2,$3,0,20,'pending_admin','unpaid')",[draft,work,master]);
await assert.rejects(db.query("update qrpay_order_drafts set shipping_fee=4.50 where id=$1",[draft]),/addon_delivery_mismatch/);
await assert.rejects(db.query("update qrpay_order_drafts set working_draft=jsonb_set(working_draft,'{customer,phone}',to_jsonb('60128888888'::text)) where id=$1",[draft]),/addon_customer_mismatch/);
await assert.rejects(db.query("update qrpay_order_drafts set working_draft=jsonb_set(working_draft,'{delivery}',to_jsonb('ninja'::text)) where id=$1",[draft]),/addon_delivery_mismatch/);
await assert.rejects(db.query("update qrpay_order_drafts set working_draft=working_draft-'icetak_addon' where id=$1",[draft]),/addon_original_locked/);
assert.equal((await one('select icetak_addon_shipping_context($1) v',[master])).has_addons,false);
await db.query('update qrpay_order_drafts set admin_approved_at=now() where id=$1',[draft]);
assert.equal((await one('select icetak_addon_shipping_context($1) v',[master])).pending,true);
await assert.rejects(db.query('insert into shipments(order_id) values($1)',[master]),/addon_packing_not_ready/);
await assert.rejects(one("select icetak_admin_confirm_addon_payment('synth-under-19',$1,'test') v",[draft]),/not_exact/);
assert.equal((await one("select icetak_admin_confirm_addon_payment('synth-exact-20',$1,'test') v",[draft])).success,true);
await db.query("update qrpay_order_drafts set order_id=$1,order_no='IC260101-0002',status='confirmed' where id=$2",[child,draft]);
await db.exec(`insert into fulfillment_groups(id,master_order_id) values ('${group}','${master}');
insert into fulfillment_group_orders values ('${group}','${master}','master'),('${group}','${child}','addon');`);
assert.equal((await one("select icetak_admin_confirm_addon_payment('synth-exact-20',$1,'test') v",[draft])).duplicate,true);
const extra=await one("select icetak_customer_addon_summary('test-token-master') v");
assert.equal(extra.length,1);assert.equal(extra[0].items[0].title,'Acrylic extra');
assert.deepEqual(await one("select icetak_customer_addon_summary('test-token-other') v"),[]);
assert.equal((await one('select icetak_addon_shipping_context($1) v',[child])).customer_master_shipping,true);
await assert.rejects(db.query('insert into shipments(order_id) values($1)',[child]),/addon_book_master_only/);
assert.equal((await one("select icetak_addon_claim_booking($1,'initial') v",[master])).allowed,false);
await db.query('update orders set production_completed_at=now() where id=$1',[child]);
assert.equal((await one("select icetak_addon_claim_booking($1,'first') v",[master])).allowed,true);
assert.equal((await one("select icetak_addon_claim_booking($1,'second') v",[master])).allowed,false);
assert.equal((await one("select icetak_admin_addon_parent('IC260101-0001') v")).can_combine,false);
await db.query('insert into shipments(order_id) values($1)',[master]);
await assert.rejects(db.query('insert into shipments(order_id) values($1)',[master]),/addon_awb_already_exists/);
assert.equal(await one("select has_function_privilege('anon','public.icetak_admin_addon_bank(text)','execute') v"),false);
assert.equal(await one("select has_function_privilege('authenticated','public.icetak_customer_addon_summary(text)','execute') v"),false);
console.log('PASS: exact unused payment, mismatch and duplicate protection, pending packing hold, one master shipment, customer isolation, least privilege');
await db.close();
