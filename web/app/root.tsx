import '@fontsource-variable/radio-canada-big';
import './app.css';
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
} from 'react-router';
import { useState } from 'react';
import type { Route } from './+types/root';
import { askWorker } from './api.ts';
import { Board } from './board.tsx';

export const links: Route.LinksFunction = () => [
  { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0E4B3F" />
        <Meta />
        <Links />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="board bar">
          <div className="wrap">
            <Link className="brand" to="/">
              TrustDesk
            </Link>
            <nav aria-label="Main">
              <NavLink to="/" end>
                Home
              </NavLink>
              <NavLink to="/status">Server status</NavLink>
              <AccountLinks />
            </nav>
          </div>
        </header>
        {children}
        <footer className="wrap">
          <p>
            TrustDesk keeps records. It is not a registered Consent Manager and does not give legal
            advice.
          </p>
        </footer>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

/** Decided by the page's address, so public pages don't have to ask who is visiting. */
function AccountLinks() {
  const { pathname } = useLocation();
  const [failed, setFailed] = useState(false);
  if (!pathname.startsWith('/companies')) return <NavLink to="/sign-in">Sign in</NavLink>;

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
      <NavLink to="/companies">Your companies</NavLink>
      <button type="button" onClick={signOut}>
        Sign out
      </button>
      <span role="alert">{failed && 'Sign-out failed. Try again.'}</span>
    </>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main id="main">
      <title>{missing ? 'Page not found | TrustDesk' : 'Something went wrong | TrustDesk'}</title>
      <Board
        title={missing ? 'There is no page here.' : 'Something went wrong on our side.'}
        text={
          missing
            ? 'The address may be mistyped, or the page has moved.'
            : 'Try loading the page again.'
        }
      >
        <Link className="btn light" to="/">
          Go to the home page
        </Link>
      </Board>
    </main>
  );
}
