import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { privatePage, SignOut, useAccount, Waiting } from '../account.tsx';
import { askWorker, Problem } from '../api.ts';
import { Board } from '../board.tsx';
import { safePath } from '../paths.ts';

export const meta = () => privatePage('Two-step verification');

export default function TwoStep() {
  const [search] = useSearchParams();
  const account = useAccount();
  const navigate = useNavigate();
  const next = safePath(search.get('next'));
  // The API refused a sign-in that looks finished. Going back would only loop.
  const refused = search.has('refused');
  const step = account.state === 'ready' ? account.data.step : undefined;

  useEffect(() => {
    if (step === 'done' && !refused) navigate(next, { replace: true });
    if (step === 'sign-in')
      navigate(`/sign-in?next=${encodeURIComponent(next)}`, { replace: true });
  }, [step, refused, navigate, next]);

  if (account.state !== 'ready') {
    return (
      <main id="main">
        <Waiting result={account} />
      </main>
    );
  }
  return (
    <main id="main">
      {step === 'done' && refused && (
        <Board
          title="Your sign-in needs to start again."
          text="Something about it could not be checked. Sign out, then sign in once more."
        >
          <SignOut className="btn light" />
        </Board>
      )}
      {step === 'set-up' && (
        <>
          <Board
            title="Set up two-step verification"
            text="A stolen Google password alone must not open a company’s records, so everyone uses a second step."
          />
          <SetUp onDone={() => navigate(next, { replace: true })} />
        </>
      )}
      {step === 'code' && (
        <>
          <Board title="Enter your code" text={`Signed in as ${account.data.email}.`} />
          <div className="wrap action">
            <CodeForm onDone={() => navigate(next, { replace: true })} />
          </div>
        </>
      )}
    </main>
  );
}

function SetUp({ onDone }: { onDone: () => void }) {
  const [app, setApp] = useState<{ picture: string; key: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setError('');
    try {
      setApp(await askWorker('/auth/two-step/set-up', {}));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!app) {
    return (
      <div className="wrap action">
        <p>
          You need an authenticator app on your phone, such as Google Authenticator, Microsoft
          Authenticator or 2FAS.
        </p>
        <p className="error" role="alert">
          {error}
        </p>
        <button className="btn" type="button" onClick={start} disabled={busy}>
          {busy ? 'Preparing…' : 'I have an app, continue'}
        </button>
      </div>
    );
  }
  return (
    <ol className="wrap action steps">
      <li>
        <h2>Scan this picture with your app</h2>
        <img
          className="qr"
          src={`data:image/svg+xml,${encodeURIComponent(app.picture)}`}
          alt="Set-up picture for your authenticator app. You can type the key below instead."
          width={200}
          height={200}
        />
        <p>
          Can’t scan it? Type this key into the app:{' '}
          <code>{app.key.replace(/(.{4})(?=.)/g, '$1 ')}</code>
        </p>
      </li>
      <li>
        <h2>Enter the code it shows</h2>
        <CodeForm onDone={onDone} />
      </li>
    </ol>
  );
}

function CodeForm({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await askWorker('/auth/two-step/check', { code: field.current!.value });
      onDone();
    } catch (problem) {
      setError(problem instanceof Problem ? problem.message : 'Something went wrong. Try again.');
      setBusy(false);
      field.current?.select();
      field.current?.focus();
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <label htmlFor="code">6-number code</label>
      <input
        ref={field}
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        aria-invalid={!!error}
        aria-describedby="code-error"
      />
      <p id="code-error" className="error" role="alert">
        {error}
      </p>
      <button className="btn" disabled={busy}>
        {busy ? 'Checking…' : 'Check code'}
      </button>
    </form>
  );
}
