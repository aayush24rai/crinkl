import { Link } from 'react-router-dom';
import { Page } from '../ui';
import { SignOutLink } from './common';
import { useSession } from './session';

export function Waiting() {
  const { refresh } = useSession();
  return (
    <Page title="Almost ready">
      <p>
        Your sign-in works. Ask the person who set up your Crinkl account to finish setting it up, then tap the
        button below.
      </p>
      <button type="button" className="primary" onClick={() => void refresh()}>
        Check again
      </button>
      <p className="hint">
        <Link to="/help">Help</Link>
      </p>
      <SignOutLink />
    </Page>
  );
}
