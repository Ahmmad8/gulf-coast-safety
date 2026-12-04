-- FALL001 = the Fall Protection CATEGORY (one QR and one Knowledge Check for every fall protection video). Version 1. Approved by the owner on Dec 4, 2026.
-- Source: Scene 3, Mike teaches the harness. Easy common sense questions by owner request.
insert into public.portal_briefings (id, title, category)
values ('FALL001', 'Fall Protection', 'Fall Protection')
on conflict (id) do nothing;

insert into public.portal_briefing_versions (briefing_id, version, script, questions, status, published_by)
values ('FALL001', 1, 'Scene 3, Mike teaches the harness (approved final script).', '[{"q": "If your harness is cut or damaged, what should you do?", "choices": ["Don''t use it", "Use it anyway", "Tape it up and go"], "answer": 0}, {"q": "How should your harness fit?", "choices": ["Loose and twisted", "Snug, with every buckle secured", "Only the chest strap on"], "answer": 1}, {"q": "Is a vent pipe or a gutter a safe place to tie off?", "choices": ["Yes, if it looks strong", "Yes, if it''s close", "No, use an approved anchor"], "answer": 2}, {"q": "After you clip your lanyard in, what do you check?", "choices": ["That the snap hook is locked", "Nothing, just climb", "That your phone is charged"], "answer": 0}, {"q": "What does Mike say if you can''t tie off?", "choices": ["Go up anyway", "Don''t go up", "Go up but be careful"], "answer": 1}]'::jsonb, 'published', 'owner approval Dec 4, 2026')
on conflict (briefing_id, version) do nothing;

insert into public.portal_category_videos (briefing_id, title)
values ('FALL001', 'Tie Off or Don''t Go Up')
on conflict (briefing_id, title) do nothing;
