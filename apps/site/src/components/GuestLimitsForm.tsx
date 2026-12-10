import type { GuestDay, GuestLimits } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';

interface Kept {
  limits: GuestLimits;
  today: GuestDay;
  /** How many guests there have been, and how many went on to an account and to Pro. */
  conversion: { guests: number; registered: number; pro: number; registeredRate: number | null; proRate: number | null };
}

/** A number with what it counts: 1 course, 2 courses, 1,200 courses. */
const count = (n: number, thing: string) => `${n.toLocaleString('en-US')} ${thing}${n === 1 ? '' : 's'}`;

const percent = (rate: number | null) => (rate === null ? 'none yet' : `${(rate * 100).toFixed(1)}%`);

/** Each number that can be set, in the order it is shown, with what it means. */
const FIELDS: { name: Exclude<keyof GuestLimits, 'open' | 'proOpen'>; label: string; step?: string }[] = [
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
  { name: 'freeTutorPerDay', label: 'Tutor questions a free account may ask in a day (0 keeps the tutor for Pro)' },
  { name: 'guestTutorPerDay', label: 'Tutor questions a guest may ask in a day' },
  { name: 'freeDefinesPerDay', label: 'Words a free account may look up in a lesson in a day' },
  { name: 'guestDefinesPerDay', label: 'Words a guest may look up in a lesson in a day' },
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
      setNote({ tone: 'good', text: 'Saved. It takes effect within half a minute.' });
    } catch (error) {
      setNote({ tone: 'bad', text: said(error) });
    } finally {
      setBusy(false);
    }
  }

  if (!kept || !draft) return note ? <p className="said" data-tone="bad">{note.text}</p> : null;
  const { today, conversion } = kept;
  // Whether anything here differs from what is kept. Until something does, there is nothing to save.
  const changed = (Object.keys(draft) as (keyof GuestLimits)[]).some((name) => draft[name] !== kept.limits[name]);

  return (
    <form className="stack" onSubmit={save}>
      <p className="note">
        Today so far, for all guests: {today.identities.toLocaleString('en-US')} began, {count(today.courses, 'course')} and{' '}
        {count(today.lessons, 'lesson')} written, reckoned at {dollars(today.spentCentiCents / 100)} of a {dollars(kept.limits.siteDailyBudgetCents)} budget.
        The cost is an estimate from the two figures below: the model's own bill is the truth.
      </p>
      <p className="note">
        Of {count(conversion.guests, 'guest')} so far, {conversion.registered.toLocaleString('en-US')} made an account ({percent(conversion.registeredRate)}) and{' '}
        {conversion.pro.toLocaleString('en-US')} went Pro ({percent(conversion.proRate)}).
      </p>
      <label className="check">
        <input type="checkbox" checked={draft.open} onChange={(event) => setDraft({ ...draft, open: event.target.checked })} />
        <span>Let people learn without an account</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={draft.proOpen} onChange={(event) => setDraft({ ...draft, proOpen: event.target.checked })} />
        <span>Let people buy Pro without an account</span>
      </label>
      <p className="note">The two are apart. Switching either off stops new guests doing it, and changes nothing for anybody who has paid.</p>
      {FIELDS.map(({ name, label, step }) => (
        <label key={name} className="field">
          <span>{label}</span>
          <input
            type="number"
            min={0}
            step={step ?? '1'}
            value={draft[name]}
            onChange={(event) => {
              setNote(null);
              setDraft({ ...draft, [name]: event.target.value === '' ? 0 : Number(event.target.value) });
            }}
          />
        </label>
      ))}
      {note && (
        <p className="said" data-tone={note.tone} role="status">
          {note.text}
        </p>
      )}
      <div>
        <button className="button" type="submit" disabled={busy || !changed}>
          Save changes
        </button>
      </div>
    </form>
  );
}

/**
 * For a buyer who wrote in: moves a Pro bought with no account to their
 * account. It is the way back for somebody who lost the browser they bought
 * in, once they have shown the purchase is theirs (the invoice number from
 * Stripe's receipt and the card's last four, checked in Stripe, do that).
 */
export function MovePurchaseForm() {
  const [purchaseEmail, setPurchaseEmail] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  async function move(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      await api.post('/api/admin/purchase', { purchaseEmail, accountEmail });
      setNote({ tone: 'good', text: 'Moved. The account has the plan now.' });
    } catch (thrown) {
      setNote({ tone: 'bad', text: said(thrown) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={move}>
      <h3>Move a guest's purchase to an account</h3>
      <p className="note">Only after the buyer has shown it is theirs. The account must exist, with its address confirmed.</p>
      <label className="field">
        <span>Address given at the checkout</span>
        <input type="email" required value={purchaseEmail} onChange={(event) => setPurchaseEmail(event.target.value)} />
      </label>
      <label className="field">
        <span>Address of the account to move it to</span>
        <input type="email" required value={accountEmail} onChange={(event) => setAccountEmail(event.target.value)} />
      </label>
      {note && (
        <p className="said" data-tone={note.tone} role="status">
          {note.text}
        </p>
      )}
      <div>
        <button className="button quiet" type="submit" disabled={busy}>
          Move the purchase
        </button>
      </div>
    </form>
  );
}
