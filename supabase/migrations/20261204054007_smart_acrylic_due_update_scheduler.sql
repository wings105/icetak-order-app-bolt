select cron.schedule('icetak-smart-acrylic-due-update','*/2 * * * *','select public.icetak_smart_dispatch_due_updates();');
