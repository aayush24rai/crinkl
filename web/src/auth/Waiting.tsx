import { Page } from '../ui';
import { SignOutLink } from './common';
import { useSession } from './session';

export function Waiting() {
  const { refresh } = useSession();
  return (
    <Page title="Almost ready">
      <p>Your sign-in works. Ask the owner to finish setting up your account, then tap the button below.</p>
      <button type="button" className="primary" onClick={() => void refresh()}>
        Check again
      </button>
      <SignOutLink />
    </Page>
  );
}
