import { useEffect, useState } from 'react';
import type { Route } from './+types/status';
import { Board } from '../board.tsx';
import { type ServerState, waitForServer } from '../wait-for-server.ts';

export const meta: Route.MetaFunction = () => [
  { title: 'Server status | TrustDesk' },
  { name: 'description', content: 'See whether the TrustDesk server is awake.' },
  { name: 'robots', content: 'noindex' },
];

const words: Record<ServerState, [title: string, text: string]> = {
  checking: ['Checking the server.', 'This takes a moment.'],
  waking: [
    'The server is waking up.',
    'It sleeps after 15 quiet minutes and takes about a minute to wake. This page will update by itself.',
  ],
  ready: ['The server is ready.', 'The site, the server and its database are all answering.'],
  unavailable: [
    'The server is not answering.',
    'We tried for two minutes. Wait a little, then try again.',
  ],
};

export default function Status() {
  const [state, setState] = useState<ServerState>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void waitForServer(setState, controller.signal);
    return () => controller.abort();
  }, [attempt]);

  const [title, text] = words[state];
  return (
    <main id="main" className="fill">
      <div role="status" data-state={state}>
        <Board title={title} text={text} />
      </div>
      {state === 'unavailable' && (
        <div className="wrap action">
          <button className="btn" type="button" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </div>
      )}
      <noscript>
        <p className="wrap action">This page needs JavaScript to check the server.</p>
      </noscript>
    </main>
  );
}
