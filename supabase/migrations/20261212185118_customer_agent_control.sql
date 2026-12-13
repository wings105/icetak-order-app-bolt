-- Order System owns GPT usage and the canonical product/order reads.
insert into openai_control.modules
  (id,label,purpose,project_ref,function_name,source_version,model_source,default_models,enabled)
values ('customer-agent','Admin Pelanggan','Fahami chat dan sediakan jawapan berdasarkan rujukan kedai.',
        'buivecgahhmrhlmfujgt','customer-agent',1,'ICETAK_CUSTOMER_MODEL','["gpt-4.1-mini"]',true)
on conflict(id) do nothing;
