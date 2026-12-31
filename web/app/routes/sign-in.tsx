import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { privatePage, useAccount } from '../account.tsx';
import { Board } from '../board.tsx';

export const meta = () => privatePage('Sign in');

const problems: Record<string, string> = {
  cancelled: 'You left Google before finishing. Nothing was changed.',
  expired: 'That sign-in link has already been used or is too old. Start again.',
  busy: 'Too many sign-ins from your network. Wait a minute, then try again.',
  unavailable: 'The sign-in service is not answering. Try again in a minute.',
};

export default function SignIn() {
  const [search] = useSearchParams();
  const account = useAccount();
  const navigate = useNavigate();
  const next = search.get('next') ?? '/companies';
  const problem = problems[search.get('problem') ?? ''];
  const started = account.state === 'ready' && account.data.step !== 'sign-in';

  useEffect(() => {
    if (started) navigate(`/two-step?next=${encodeURIComponent(next)}`, { replace: true });
  }, [started, navigate, next]);

  return (
    <main id="main">
      <Board
        title="Sign in to TrustDesk"
        text="Use your Google account, then a code from an authenticator app. Google shares your name, email address and picture with us. We only use your name and address."
      >
        {problem && (
          <p className="notice" role="alert">
            {problem}
          </p>
        )}
        {/* A plain link: the whole page leaves for Google. */}
        <a className="btn light" href={`/auth/google?next=${encodeURIComponent(next)}`}>
          Continue with Google
        </a>
      </Board>
      <p className="wrap action">Use invented company data only. This is a demonstration.</p>
    </main>
  );
}
