-- STRK001 = the Struck By CATEGORY (one QR and one Knowledge Check for every struck by video: backing, work zones, falling loads). Version 1, English and Spanish.
-- Source: the backing truck video, catchphrase "No eyes. No move." Approved by the owner on Dec 9, 2026.
insert into public.portal_briefings (id, title, category)
values ('STRK001', 'Struck By', 'Struck By')
on conflict (id) do nothing;

insert into public.portal_briefing_versions (briefing_id, version, script, questions, status, published_by)
values ('STRK001', 1, 'Backing truck video, paving job flagger case, catchphrase No eyes. No move. (approved final video).', '[{"q": "When you hear a backup alarm, what should you do?", "q_es": "Cuando escuchas la alarma de reversa, ¿qué debes hacer?", "choices": ["Tune it out", "Turn around and look", "Keep working with your back to it"], "choices_es": ["Ignorarla", "Voltearte y mirar", "Seguir trabajando de espaldas"], "answer": 1}, {"q": "If you can''t see the driver''s face in his mirror, what does that mean?", "q_es": "Si no puedes ver la cara del chofer en su espejo, ¿qué significa?", "choices": ["He can''t see you. Get out of the lane", "He sees you fine", "Wave and keep working"], "choices_es": ["Él no te puede ver. Sal de ese carril", "Él te ve bien", "Saluda y sigue trabajando"], "answer": 0}, {"q": "What should every backing truck have?", "q_es": "¿Qué debe tener todo camión que va en reversa?", "choices": ["A second driver", "A spotter", "Nothing, the alarm is enough"], "choices_es": ["Un segundo chofer", "Un vigía (spotter)", "Nada, la alarma es suficiente"], "answer": 1}, {"q": "If the driver loses sight of his spotter, what does he do?", "q_es": "Si el chofer pierde de vista a su vigía, ¿qué hace?", "choices": ["Slows down", "Keeps backing", "Stops. No eyes. No move."], "choices_es": ["Va más despacio", "Sigue en reversa", "Se detiene. Sin ojos, no se mueve."], "answer": 2}, {"q": "You see a truck backing up with no spotter. What do you do?", "q_es": "Ves un camión en reversa sin vigía. ¿Qué haces?", "choices": ["Stop the job", "Keep working", "Wait and see"], "choices_es": ["Detener el trabajo", "Seguir trabajando", "Esperar a ver qué pasa"], "answer": 0}]'::jsonb, 'published', 'owner approval Dec 9, 2026')
on conflict (briefing_id, version) do nothing;

insert into public.portal_category_videos (briefing_id, title)
values ('STRK001', 'No Eyes. No Move.')
on conflict (briefing_id, title) do nothing;
