-- migrate-v7: document attachments (PDF etc.) on messages
alter table sg_messages add column if not exists doc_file text;
alter table sg_messages add column if not exists doc_name text;
