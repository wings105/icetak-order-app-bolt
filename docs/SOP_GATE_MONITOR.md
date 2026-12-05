# SOP Gate MONITOR

Source review on 2026-12-05 at 22:52:36 MYT under KB-GOV-001: iCetak Master SOP v1.1, 04 • Sistem, Scheduler & Audit Automasi v1.1 and 03 • Cetakan, AWB, Packing & Penghantaran v1.0, section 02 “Reference packing ialah gate sebelum Print Alamat”. Module-specific rule ID: belum didaftarkan.

Admin V2 → Task → status Print Alamat accepts an optional self-acknowledgement scoped to the authenticated staff member, task, order mapping, action, SOP version and ClickUp task revision. The acknowledgement expires with the issuing authenticated session's token. Acknowledgement does not verify understanding, inspect the image or establish physical packing. The normal status update can succeed without acknowledgement.

Settings → Compliance Dashboard shows audit rows for successful transitions through authenticated task-clickup. The denominator excludes unrecorded actions, including audit write failures, and external ClickUp, office AWB RPCs, public AWB preview, station and Inbox bridge actions. A generic server warning indicates audit write failure. Production smoke checks must be read-only.

Rollback: revert the frontend commit via production review and redeploy the previous task-clickup sources with the previous JWT setting. From the Order System migration route revoke EXECUTE on sop_gate_ack(text,text,text) and sop_gate_report(integer,text) from authenticated and on sop_gate_observe(uuid,text) from service_role. Preserve both tables and all historical rows. No business trigger, backfill, runtime mode flag or scheduler exists.
