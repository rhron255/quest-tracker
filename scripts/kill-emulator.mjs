// Runs before `npm run test:rules`. On Windows the Firestore emulator's Java process
// can outlive `firebase emulators:exec` and keep port 8080, which makes the next run fail
// with "port taken". Stop it if (and only if) it is the Firestore emulator.
import { execSync } from 'node:child_process';

const PORT = 8080;
try {
  if (process.platform === 'win32') {
    const ps = [
      `Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | ForEach-Object {`,
      `  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)";`,
      `  if ($p.CommandLine -like '*cloud-firestore-emulator*') { Stop-Process -Id $p.ProcessId -Force; "stopped stale Firestore emulator (pid $($p.ProcessId))" }`,
      `}`,
    ].join(' ');
    const out = execSync(`powershell -NoProfile -Command "${ps.replace(/"/g, '\\"')}"`, { encoding: 'utf8' }).trim();
    if (out) console.log(out);
  } else {
    const pids = execSync(`lsof -ti tcp:${PORT} -sTCP:LISTEN || true`, { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    for (const pid of pids) {
      const cmd = execSync(`ps -o args= -p ${pid} || true`, { encoding: 'utf8' });
      if (cmd.includes('cloud-firestore-emulator')) {
        process.kill(Number(pid));
        console.log(`stopped stale Firestore emulator (pid ${pid})`);
      }
    }
  }
} catch {
  // nothing to clean up, or no permission to look: let the emulator report the problem
}
