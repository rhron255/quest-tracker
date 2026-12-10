import { verify } from './passwords.js';
import { audit } from './audit.js';

export function createApp({ users, clock = () => Date.now() }) {
  return {
    login(req) {
      const user = users.get(req.username);
      const ok = !!user && verify(req.password, user.hash);
      audit('login', { username: req.username, ip: req.ip, ok, at: clock() });
      if (!ok) return { status: 401, body: { error: 'invalid credentials' } };
      return { status: 200, body: { token: `t_${req.username}_${clock()}` } };
    },
  };
}
