-- USD per million text tokens. Estimates only. Preserve any owner-entered rate.
insert into openai_control.rates(model,input_per_million,cached_per_million,output_per_million,source) values
 ('gpt-4.1-mini',0.40,0.10,1.60,'https://developers.openai.com/api/docs/models/gpt-4.1-mini'),
 ('gpt-4.1-mini-2025-04-14',0.40,0.10,1.60,'https://developers.openai.com/api/docs/models/gpt-4.1-mini'),
 ('gpt-6-luna',0.10,0.01,0.50,'https://developers.openai.com/api/docs/models/gpt-6-luna')
on conflict(model) do nothing;
