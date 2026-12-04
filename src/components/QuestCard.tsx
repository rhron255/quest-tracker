import { Icon } from './Icon';
import { Coin } from './ui';
import { useFresh } from './LiveNotices';
import { formatCents } from '../lib/money';
import { questIcon, questRepeat, type QuestCardState } from '../lib/questState';
import type { Quest } from '../types';

export function QuestCard({ quest, state, onDone }: { quest: Quest; state: QuestCardState; onDone: () => void }) {
  const fresh = useFresh().has(quest.id);
  const canDo = state === 'avail' || state === 'rejected';
  return (
    <article className={`quest ${state === 'avail' ? '' : state} ${fresh ? 'fresh' : ''}`}>
      <div className="q-icon"><Icon name={questIcon(quest)} /></div>
      <div className="q-body">
        <h3 className="q-title">{quest.title}</h3>
        {state === 'avail' && quest.description && <p className="q-desc">{quest.description}</p>}
        {state === 'pending' && (
          <span className="chip chip-pending" style={{ alignSelf: 'flex-start', marginTop: 2 }}><Icon name="clock" />Waiting for approval</span>
        )}
        {state === 'locked' && (
          <span className="chip chip-neutral" style={{ alignSelf: 'flex-start', marginTop: 2 }}><Icon name="lock" />{questRepeat(quest) === 'weekly' ? 'Done for this week · back Sunday' : 'Done for today · back tomorrow'}</span>
        )}
        {state === 'rejected' && (
          <span className="chip chip-danger" style={{ alignSelf: 'flex-start', marginTop: 2 }}><Icon name="retry" />Not quite — try again!</span>
        )}
        <span className="q-reward"><Coin size="sm" />{formatCents(quest.rewardCents)}</span>
      </div>
      <div className="q-action">
        {canDo && <button className="done-btn" onClick={onDone} aria-label={`Done: ${quest.title}`}>Done!</button>}
      </div>
    </article>
  );
}
