import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { privatePage, useApi, Waiting } from '../account.tsx';
import { askApi, Problem } from '../api.ts';
import { Board } from '../board.tsx';
import { roleNames, type Company } from '../roles.ts';

export const meta = () => privatePage('Your companies');

interface Me {
  name: string;
  email: string;
  companies: Company[];
}

export default function Companies() {
  const me = useApi<Me>('/api/v1/me');
  if (me.state !== 'ready') {
    return (
      <main id="main">
        <Waiting result={me} />
      </main>
    );
  }
  const { name, email, companies } = me.data;
  return (
    <main id="main">
      <Board
        title={companies.length ? 'Your companies' : `Welcome, ${name}.`}
        text={
          companies.length
            ? `Signed in as ${email}.`
            : 'Create a company to begin. You will be its first privacy lead.'
        }
      />
      <div className="wrap columns">
        {companies.length > 0 && (
          <ul className="list">
            {companies.map((company) => (
              <li key={company.id}>
                <Link to={`/companies/${company.id}`}>{company.name}</Link>
                <span>{roleNames[company.role]}</span>
              </li>
            ))}
          </ul>
        )}
        <CreateCompany />
      </div>
    </main>
  );
}

function CreateCompany() {
  const [error, setError] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'waking'>('idle');
  const field = useRef<HTMLInputElement>(null);
  const request = useRef<{ name: string; key: string }>(undefined);
  const leaving = useRef<AbortController>(undefined);
  const navigate = useNavigate();
  useEffect(() => () => leaving.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const name = field.current!.value;
    // The same name keeps the same key, so trying again can't make a second company.
    if (request.current?.name !== name) request.current = { name, key: crypto.randomUUID() };
    const controller = (leaving.current = new AbortController());
    setError('');
    setState('saving');
    try {
      const company = await askApi<Company>(
        '/api/v1/companies',
        controller.signal,
        (waking) => controller.signal.aborted || setState(waking ? 'waking' : 'saving'),
        { body: { name }, key: request.current.key },
      );
      navigate(`/companies/${company.id}`);
    } catch (problem) {
      if (controller.signal.aborted) return;
      const known = problem instanceof Problem ? problem : undefined;
      setError(known?.fields.name ?? known?.message ?? 'Something went wrong. Try again.');
      setState('idle');
      field.current?.focus();
    }
  }

  return (
    <section>
      <h2>Create a company</h2>
      <form className="form" onSubmit={submit} noValidate>
        <label htmlFor="name">Company name</label>
        <input
          ref={field}
          id="name"
          name="name"
          autoComplete="off"
          maxLength={120}
          aria-invalid={!!error}
          aria-describedby="name-hint name-error"
        />
        <p id="name-hint">Use an invented name.</p>
        <p id="name-error" className="error" role="alert">
          {error}
        </p>
        <button className="btn" disabled={state !== 'idle'}>
          {state === 'idle' ? 'Create company' : 'Creating…'}
        </button>
        <p role="status">
          {state === 'waking' &&
            'The server is waking up. Your company will be created in about a minute.'}
        </p>
      </form>
    </section>
  );
}
