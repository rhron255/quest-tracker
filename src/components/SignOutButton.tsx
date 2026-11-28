import { useStore } from '../data/store';
import { Icon } from './Icon';

export function SignOutButton() {
  const { backend, state } = useStore();
  const name = state.auth.status === 'ready' ? state.auth.me.name : '';
  return (
    <button className="btn btn-ghost btn-block" style={{ color: 'var(--text-2)', marginTop: 8 }} onClick={() => backend.signOut()}>
      <Icon name="logout" />
      Sign out{name ? ` (${name})` : ''}
    </button>
  );
}
