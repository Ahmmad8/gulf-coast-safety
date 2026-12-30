-- The owner decided outreach comes from records@, not from the owner's own address. The old address stays on file, switched off.
insert into outreach.senders (email) values ('records@gcsafetygroup.com') on conflict (email) do update set active = true;
update outreach.senders set active = false where email = 'stacy@gcsafetygroup.com';
