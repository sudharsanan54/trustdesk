import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { askApi, askWorker, Problem } from './api.ts';
import { Board } from './board.tsx';

export type Step = 'sign-in' | 'set-up' | 'code' | 'done';

export interface Account {
  step: Step;
  name?: string;
  email?: string;
}

export type Loaded<T> =
  | { state: 'loading'; waking: boolean }
  | { state: 'failed'; message: string; status: number; again: () => void }
  | { state: 'ready'; data: T };

function useLoad<T>(
  load: (signal: AbortSignal, onWaking: (waking: boolean) => void) => Promise<T>,
  key: string,
): Loaded<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Loaded<T>>({ state: 'loading', waking: false });
  useEffect(() => {
    const controller = new AbortController();
    const show = (next: Loaded<T>) => controller.signal.aborted || setResult(next);
    show({ state: 'loading', waking: false });
    load(controller.signal, (waking) => show({ state: 'loading', waking })).then(
      (data) => show({ state: 'ready', data }),
      (error) => {
        const known = error instanceof Problem;
        show({
          state: 'failed',
          message: known ? error.message : 'Something went wrong. Try again.',
          status: known ? error.status : 0,
          again: () => setAttempt((count) => count + 1),
        });
      },
    );
    return () => controller.abort();
    // "load" is written inline by each page, so "key" says when it really changes.
  }, [key, attempt]);
  return result;
}

/** Which sign-in step this person is on. */
export const useAccount = () => useLoad<Account>(() => askWorker('/auth/session'), 'account');

/** Loads from the API, and sends the person to sign in when they need to. */
export function useApi<T>(path: string): Loaded<T> {
  const result = useLoad<T>((signal, onWaking) => askApi(path, signal, onWaking), path);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const signedOut = result.state === 'failed' && result.status === 401;
  useEffect(() => {
    if (signedOut) {
      navigate(`/two-step?refused&next=${encodeURIComponent(pathname + search)}`, {
        replace: true,
      });
    }
  }, [signedOut, navigate, pathname, search]);
  return signedOut ? { state: 'loading', waking: false } : result;
}

/** What to show until the data is ready. */
export function Waiting({ result }: { result: Exclude<Loaded<unknown>, { state: 'ready' }> }) {
  if (result.state === 'failed') {
    return (
      <Board title="We couldn’t load this page." text={result.message}>
        <button className="btn light" type="button" onClick={result.again}>
          Try again
        </button>
      </Board>
    );
  }
  return (
    <div role="status">
      {result.waking ? (
        <Board
          title="The server is waking up."
          text="It sleeps after 15 quiet minutes and takes about a minute to wake. This page will load by itself."
        />
      ) : (
        <Board title="Loading…" text="This takes a moment." />
      )}
    </div>
  );
}

export function SignOut({ className }: { className?: string }) {
  const [failed, setFailed] = useState(false);
  async function signOut() {
    try {
      await askWorker('/auth/sign-out', {});
      window.location.assign('/'); // A full load, so nothing private stays on the page.
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <button className={className} type="button" onClick={signOut}>
        Sign out
      </button>
      <span role="alert">{failed && 'Sign-out failed. Try again.'}</span>
    </>
  );
}

export function privatePage(title: string) {
  return [{ title: `${title} | TrustDesk` }, { name: 'robots', content: 'noindex' }];
}
