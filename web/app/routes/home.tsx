import type { Route } from './+types/home';
import { Board } from '../board.tsx';

export const meta: Route.MetaFunction = () => [
  { title: 'TrustDesk: privacy and security records in one place' },
  {
    name: 'description',
    content:
      'One place for a small company’s data breaches, consent records, data requests, supplier security checks and AI tools.',
  },
];

const tags = [
  ['breach', 'Breach', 'What must we do, and by when?', 'Each notice gets its own clock.'],
  [
    'request',
    'Data request',
    'Someone asks to see or erase their data',
    'Check who is asking, then reply.',
  ],
  [
    'supplier',
    'Supplier',
    'Is this company safe to share data with?',
    'Every approval has an end date.',
  ],
  ['consent', 'Consent', 'Who agreed to what, and when?', 'Withdrawing is as easy as agreeing.'],
  [
    'tool',
    'AI tool',
    'Which AI tools do we use, and what do they see?',
    'One owner and one review date each.',
  ],
];

export default function Home() {
  return (
    <main id="main">
      <Board
        title="Every privacy job on one board, with a name beside it."
        text="TrustDesk is for small companies in India where one or two people look after privacy and security."
      >
        <ul className="rack">
          {tags.map(([kind, name, question, note]) => (
            <li className="key" key={kind}>
              <div className={`tag ${kind}`}>
                <span>{name}</span>
                <b>{question}</b>
                <span>{note}</span>
              </div>
            </li>
          ))}
        </ul>
      </Board>
      <div className="wrap columns">
        <section>
          <h2>It keeps the proof</h2>
          <p>
            Each action will go into a sealed log. If someone changes an old entry, the seals stop
            matching and the log shows where.
          </p>
        </section>
        <section>
          <h2>Still being built</h2>
          <p>
            You can sign in and create a company, but it can’t hold records yet. Use invented data
            only: this is a demonstration, not a place for real records.
          </p>
        </section>
      </div>
    </main>
  );
}
