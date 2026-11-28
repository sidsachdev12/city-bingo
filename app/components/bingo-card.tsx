'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { BingoClient } from '@/lib/bingo-client';
import type { BingoGame } from '@/lib/bingo-types';
import '../bingo.css';

type Filter = 'all' | 'todo' | 'done';

export default function BingoCard({ initialGame, token }: { initialGame: BingoGame; token: string }) {
  const [client, setClient] = useState<BingoClient | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    const connection = new BingoClient(initialGame, token);
    setClient(connection);
    const refreshVisible = () => {
      const visible = document.visibilityState !== 'hidden';
      connection.setActive(visible);
      if (visible) void connection.refresh();
    };
    refreshVisible();
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void connection.refresh();
    }, 5_000);
    document.addEventListener('visibilitychange', refreshVisible);
    window.addEventListener('focus', refreshVisible);
    window.addEventListener('online', refreshVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshVisible);
      window.removeEventListener('focus', refreshVisible);
      window.removeEventListener('online', refreshVisible);
      connection.dispose();
    };
  }, [initialGame, token]);

  return <BingoBoard initialGame={initialGame} client={client} filter={filter} onFilter={setFilter} />;
}

const noSubscribe = () => () => {};

function BingoBoard({ initialGame, client, filter, onFilter }: {
  initialGame: BingoGame;
  client: BingoClient | null;
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  const empty = { game: initialGame, pendingIds: [], syncing: false,
    syncError: '', saveError: '', invalidInvite: false };
  const [initialState] = useState(empty);
  const state = useSyncExternalStore(client?.subscribe ?? noSubscribe,
    client?.getSnapshot ?? (() => initialState), () => initialState);
  const { game, pendingIds, invalidInvite } = state;
  const completed = game.tasks.filter((task) => task.completed).length;
  const total = game.tasks.length;
  const tasks = game.tasks.filter((task) => filter === 'all'
    || (filter === 'done' ? task.completed : !task.completed));
  const finished = total > 0 && completed === total && pendingIds.length === 0;
  const error = state.saveError || state.syncError;

  return (
    <main className="bingo-shell">
      <header className="bingo-header"><span className="bingo-brand"><span aria-hidden="true">✳</span> CITY BINGO</span><span className="edition-tag">TORONTO EDITION</span></header>
      <section className="bingo-intro" aria-labelledby="team-title">
        <p className="eyebrow">THE CITY IS YOUR PLAYGROUND</p>
        <h1 id="team-title">{game.teamName}</h1>
        <p>Three teammates. A whole city. A few questionable decisions.</p>
      </section>

      <section className={`bingo-progress${finished ? ' bingo-progress-finished' : ''}`} aria-label="Team progress">
        <div className="bingo-progress-copy"><p>{finished ? 'Certified city legends.' : 'Collect moments. Claim bragging rights.'}</p><div><strong>{completed}<span> / {total}</span></strong><span className="bingo-completed-label">challenges complete</span></div></div>
        <div className="bingo-progress-track" role="progressbar" aria-label="Completed challenges" aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}><div style={{ width: `${total ? (completed / total) * 100 : 0}%` }} /></div>
        <p className="bingo-sync-note" role="status" aria-live="polite">{invalidInvite ? 'Invite unavailable' : pendingIds.length ? 'Saving your checkmarks…' : error ? 'Your progress needs a refresh' : 'Shared with your whole crew. Check off a challenge when you’ve done it.'}</p>
      </section>

      {error && <div className="bingo-error" role="alert"><p>{error}</p>{!invalidInvite && <button className="button button-secondary" type="button" onClick={() => void client?.retry()} disabled={state.syncing}>Refresh progress</button>}</div>}

      <section className="bingo-challenges" aria-labelledby="challenges-title">
        <div className="bingo-list-heading"><div><p className="eyebrow">MAKE A DAY OF IT</p><h2 id="challenges-title">Your city challenge card.</h2></div><div className="bingo-filters" role="group" aria-label="Filter challenges">{([
          ['all', 'All', total], ['todo', 'To do', total - completed], ['done', 'Done', completed],
        ] as const).map(([value, label, count]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => onFilter(value)}>{label}<span>{count}</span></button>)}</div></div>

        {tasks.length ? <ul className="bingo-task-grid">{tasks.map((task) => {
          const bonus = task.description.startsWith('Bonus:');
          const pending = pendingIds.includes(task.id);
          const description = bonus && task.sortOrder === 31 ? 'Find a celebrity with 100k+ followers.'
            : bonus ? task.description.replace(/^Bonus:\s*/, '') : task.description;
          return <li key={task.id} className={`bingo-task${task.completed ? ' bingo-task-done' : ''}${bonus ? ' bingo-task-bonus' : ''}${pending ? ' bingo-task-saving' : ''}`}>
            <label><span className="bingo-task-meta"><span>{bonus ? '✳ BONUS CHALLENGE' : `CHALLENGE ${String(task.sortOrder).padStart(2, '0')}`}</span><span>{pending ? 'Saving…' : task.completed ? 'Done' : 'Up for it?'}</span></span>
              <span className="bingo-task-content"><input type="checkbox" checked={task.completed} disabled={!client || pending || invalidInvite} onChange={(event) => void client?.setCompleted(task.id, event.target.checked)} aria-label={`${task.completed ? 'Uncheck' : 'Complete'}: ${description}`} /><span className="bingo-checkmark" aria-hidden="true">{task.completed ? '✓' : ''}</span><span className="bingo-task-description">{description}</span></span>
            </label>
          </li>;
        })}</ul> : <div className="bingo-empty"><span aria-hidden="true">✳</span><h3>{filter === 'done' ? 'The adventure starts with one.' : 'Look at you, overachievers.'}</h3><p>{filter === 'done' ? 'Your completed challenges will land here.' : 'You’ve checked off every challenge. Go enjoy those bragging rights.'}</p>{filter !== 'all' && <button className="button button-secondary" type="button" onClick={() => onFilter('all')}>See all challenges</button>}</div>}
      </section>
      <footer className="bingo-footer"><span>SAME CREW. SAME CARD.</span><p>Keep the photos on your phone. Keep the stories for later.</p></footer>
    </main>
  );
}
