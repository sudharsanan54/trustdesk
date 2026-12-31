import { Link } from 'react-router';
import type { Route } from './+types/company';
import { privatePage, useApi, Waiting } from '../account.tsx';
import { Board } from '../board.tsx';
import { type Company, roleNames } from '../roles.ts';

export const meta = () => privatePage('Company');

export default function CompanyHome({ params }: Route.ComponentProps) {
  const company = useApi<Company>(`/api/v1/companies/${encodeURIComponent(params.id)}`);
  if (company.state === 'failed' && company.status === 404) {
    return (
      <main id="main">
        <Board title="We can’t find that company." text="It may belong to another account.">
          <Link className="btn light" to="/companies">
            See your companies
          </Link>
        </Board>
      </main>
    );
  }
  if (company.state !== 'ready') {
    return (
      <main id="main">
        <Waiting result={company} />
      </main>
    );
  }
  return (
    <main id="main">
      <Board
        title={company.data.name}
        text={`You are ${company.data.role === 'employee' || company.data.role === 'auditor' ? 'an' : 'a'} ${roleNames[company.data.role].toLowerCase()} here.`}
      />
      <div className="wrap action">
        <h2>The board is empty</h2>
        <p>
          Jobs such as breaches, data requests and supplier checks will hang here. They are still
          being built.
        </p>
        <p>
          <Link to="/companies">See all your companies</Link>
        </p>
      </div>
    </main>
  );
}
