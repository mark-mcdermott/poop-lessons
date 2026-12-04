import type { GuestDay, GuestLimits } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';

interface Kept {
  limits: GuestLimits;
  today: GuestDay;
  /** How many guests there have been, and how many went on to an account and to Pro. */
  conversion: { guests: number; registered: number; pro: number; registeredRate: number | null; proRate: number | null };
}

const percent = (rate: number | null) => (rate === null ? 'none yet' : `${(rate * 100).toFixed(1)}%`);

/** Each number that can be set, in the order it is shown, with what it means. */
const FIELDS: { name: Exclude<keyof GuestLimits, 'open'>; label: string; step?: string }[] = [
  { name: 'activeCourses', label: 'Courses a guest may have under way' },
  { name: 'coursesPerDay', label: 'Courses one guest may start in a day' },
  { name: 'lessonsPerDay', label: 'Lessons written for one guest in a day' },
  { name: 'identitiesPerIpPerDay', label: 'Guests that may begin from one network address in a day' },
  { name: 'coursesPerIpPerDay', label: 'Courses started from one network address in a day' },
  { name: 'siteCoursesPerDay', label: 'Courses for all guests together in a day' },
  { name: 'siteLessonsPerDay', label: 'Lessons for all guests together in a day' },
  { name: 'siteDailyBudgetCents', label: 'Daily budget for all guests, in cents' },
  { name: 'courseCostCents', label: 'Reckoned cost of planning a course, in cents', step: '0.01' },
  { name: 'lessonCostCents', label: 'Reckoned cost of writing a lesson, in cents', step: '0.01' },
  { name: 'idleDays', label: 'Days away before a guest who bought nothing is cleared out' },
];

const dollars = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * What a guest may do, for whoever runs the site to see and set. A change is
 * kept in the database and takes effect within half a minute, with no
 * deployment.
 */
export function GuestLimitsForm() {
  const [kept, setKept] = useState<Kept | null>(null);
  const [draft, setDraft] = useState<GuestLimits | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  useEffect(() => {
    api
      .get<Kept>('/api/admin/guests')
      .then((found) => {
        setKept(found);
        setDraft(found.limits);
      })
      .catch((error: unknown) => setNote({ tone: 'bad', text: said(error) }));
  }, []);

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setNote(null);
    try {
      const found = await api.put<Kept>('/api/admin/guests', draft);
      setKept(found);
      setDraft(found.limits);
      setNote({ tone: 'good', text: 'Kept. It takes effect within half a minute.' });
    } catch (error) {
      setNote({ tone: 'bad', text: said(error) });
    } finally {
      setBusy(false);
    }
  }

  if (!kept || !draft) return note ? <p className="said" data-tone="bad">{note.text}</p> : null;
  const { today, conversion } = kept;

  return (
    <form className="stack" onSubmit={save}>
      <p className="note">
        Today so far, for all guests: {today.identities.toLocaleString('en-US')} began, {today.courses.toLocaleString('en-US')} courses and{' '}
        {today.lessons.toLocaleString('en-US')} lessons written, reckoned at {dollars(today.spentCentiCents / 100)} of a {dollars(kept.limits.siteDailyBudgetCents)} budget.
        The cost is an estimate from the two figures below: the model's own bill is the truth.
      </p>
      <p className="note">
        Of {conversion.guests.toLocaleString('en-US')} guests so far, {conversion.registered.toLocaleString('en-US')} made an account ({percent(conversion.registeredRate)}) and{' '}
        {conversion.pro.toLocaleString('en-US')} went Pro ({percent(conversion.proRate)}).
      </p>
      <label className="check">
        <input type="checkbox" checked={draft.open} onChange={(event) => setDraft({ ...draft, open: event.target.checked })} />
        <span>Let people learn without an account</span>
      </label>
      {FIELDS.map(({ name, label, step }) => (
        <label key={name} className="field">
          <span>{label}</span>
          <input
            type="number"
            min={0}
            step={step ?? '1'}
            value={draft[name]}
            onChange={(event) => setDraft({ ...draft, [name]: event.target.value === '' ? 0 : Number(event.target.value) })}
          />
        </label>
      ))}
      {note && (
        <p className="said" data-tone={note.tone} role="status">
          {note.text}
        </p>
      )}
      <div>
        <button className="button" type="submit" disabled={busy}>
          Keep these limits
        </button>
      </div>
    </form>
  );
}
