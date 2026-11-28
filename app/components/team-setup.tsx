"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";

type Team = { id: string; name: string; accessToken: string };
type Game = { teams: [Team, Team]; taskCount: number };

function isGame(value: unknown): value is Game {
  if (!value || typeof value !== "object") return false;
  const game = value as Partial<Game>;
  return (
    typeof game.taskCount === "number" &&
    Array.isArray(game.teams) &&
    game.teams.length === 2 &&
    game.teams.every(
      (team) => team && typeof team.id === "string" &&
        typeof team.name === "string" && typeof team.accessToken === "string",
    )
  );
}

async function readGame(response: Response): Promise<Game> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "error" in payload
      && typeof payload.error === "string" ? payload.error : "Something went wrong. Please try again.";
    const code = payload && typeof payload === "object" && "code" in payload
      && typeof payload.code === "string" ? payload.code : undefined;
    throw Object.assign(new Error(message), { code });
  }
  if (!isGame(payload)) throw new Error("We couldn't load your team cards. Please try again.");
  return payload;
}

function CityMark() {
  return (
    <svg viewBox="0 0 60 60" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="23" height="23" rx="5" fill="currentColor" />
      <rect x="34" y="3" width="23" height="23" rx="5" stroke="currentColor" strokeWidth="5" />
      <rect x="3" y="34" width="23" height="23" rx="5" stroke="currentColor" strokeWidth="5" />
      <path d="m36 45 7 7 13-15" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function TeamSetup() {
  const [game, setGame] = useState<Game | null>(null);
  const [names, setNames] = useState<[string, string]>(["", ""]);
  const [origin, setOrigin] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");
  const resetDialog = useRef<HTMLDialogElement>(null);
  const resetController = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copyNotice, setCopyNotice] = useState<{ id: string; text: string } | null>(null);

  const loadTeams = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const result = await readGame(await fetch("/api/teams", { cache: "no-store", signal }));
      if (signal?.aborted) return;
      setGame(result);
      setNames([result.teams[0].name, result.teams[1].name]);
    } catch (cause) {
      if (signal?.aborted) return;
      setError(cause instanceof Error ? cause.message : "We couldn't load the teams. Please try again.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    const controller = new AbortController();
    void loadTeams(controller.signal);
    return () => { controller.abort(); resetController.current?.abort(); };
  }, [loadTeams]);

  async function saveNames(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (resetting || saving) return;
    const trimmed: [string, string] = [names[0].trim(), names[1].trim()];
    setNotice("");
    setError("");
    if (trimmed.some((name) => !name || name.length > 40)) {
      setError("Give both teams a name between 1 and 40 characters.");
      return;
    }
    if (trimmed[0] === trimmed[1]) {
      setError("Give each team a different name. Rivalries need a little distinction.");
      return;
    }
    setSaving(true);
    try {
      const result = await readGame(await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names: trimmed }),
        cache: "no-store",
      }));
      setGame(result);
      setNames([result.teams[0].name, result.teams[1].name]);
      setNotice("Team names saved. Your invites are ready.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't save the names. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function copyInvite(team: Team) {
    setCopyNotice(null);
    try {
      await navigator.clipboard.writeText(`${origin}/team/${team.accessToken}`);
      setCopyNotice({ id: team.id, text: "Invite copied. Send it to your crew." });
    } catch {
      setCopyNotice({ id: team.id, text: "Couldn't copy. Open the team page and copy its address instead." });
    }
  }

  async function startFreshGame() {
    if (saving || resetting) return;
    setResetError("");
    setResetting(true);
    const controller = new AbortController();
    resetController.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const result = await readGame(await fetch("/api/game/reset", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }), cache: "no-store", signal: controller.signal,
      }));
      setGame(result);
      setNames([result.teams[0].name, result.teams[1].name]);
      setCopyNotice(null);
      setError("");
      setNotice("Fresh game ready. Both teams are back to zero with their default names.");
      resetDialog.current?.close();
    } catch (cause) {
      setResetError(cause instanceof Error && "code" in cause
        && (cause.code === "RESET_UNAVAILABLE" || cause.code === "RESET_UPDATE_REQUIRED")
        ? cause.message
        : "Couldn’t confirm the reset. Refresh the page to check the game before trying again.");
    } finally {
      window.clearTimeout(timeout);
      if (resetController.current === controller) resetController.current = null;
      setResetting(false);
    }
  }

  const hasEdits = game?.teams.some((team, index) => team.name !== names[index].trim());

  return (
    <div className="setup-shell">
      <header className="site-header">
        <a className="wordmark" href="/" aria-label="City bingo home"><CityMark /><span>CITY BINGO<span className="wordmark-sub">A LITTLE FRIENDLY COMPETITION</span></span></a>
        <span className="edition-tag">TORONTO EDITION</span>
      </header>

      <main>
        <section className="setup-hero" aria-labelledby="setup-title">
          <div className="hero-copy">
            <p className="eyebrow">YOUR AFTERNOON, UPGRADED</p>
            <h1 id="setup-title">Name your<br /><span>competition.</span></h1>
            <p className="hero-description">Good friends. Questionable team names.<br />A whole city to play with.</p>
          </div>
          <div className="game-ticket" aria-label="Two teams, six friends, thirty-one challenges">
            <div className="ticket-top"><span>THE GAME PLAN</span><span className="ticket-spark" aria-hidden="true">✳</span></div>
            <dl><div><dt>Teams</dt><dd>02</dd></div><div><dt>Friends</dt><dd>06</dd></div><div><dt>Challenges</dt><dd>{String(game?.taskCount ?? 31).padStart(2, "0")}</dd></div></dl>
            <p>Bragging rights included.</p>
          </div>
        </section>

        <section className="setup-panel" aria-labelledby="names-title" aria-busy={loading}>
          <div className="section-heading"><div><p className="eyebrow">FIRST, THE IMPORTANT PART</p><h2 id="names-title">What are we calling you?</h2></div><p>Pick your names, save them,<br className="desktop-break" /> then share a code with each crew.</p></div>
          {loading ? <div className="loading-state" role="status"><span className="loading-spinner" aria-hidden="true" />Getting the teams together…</div> : !game ? (
            <div className="load-error" role="alert"><p>{error}</p><button className="button" type="button" onClick={() => void loadTeams()}>Try again</button></div>
          ) : (
            <form onSubmit={saveNames}>
              <div className="name-fields">
                {names.map((name, index) => <div className={`name-field name-field-${index}`} key={index}>
                  <label htmlFor={`team-name-${index}`}>Team {index === 0 ? "one" : "two"}</label>
                  <input id={`team-name-${index}`} name={`team-name-${index}`} value={name} placeholder={index === 0 ? "The Raccoon Cartel" : "Unsupervised Behaviour"} maxLength={40} required disabled={saving || resetting} autoComplete="off" onChange={(event) => { setNames((current) => index === 0 ? [event.target.value, current[1]] : [current[0], event.target.value]); setNotice(""); }} aria-describedby="name-hint" />
                </div>)}
              </div>
              <div className="form-bottom"><p id="name-hint">40 characters. Unlimited personality.</p><button className="button" type="submit" disabled={saving || resetting}>{saving ? "Saving names…" : "Save team names"}</button></div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <p className="form-status" role="status" aria-live="polite">{notice || (hasEdits ? "Save your names to update the team cards below." : "")}</p>
            </form>
          )}
        </section>

        {game && origin && <section className="invites-section" aria-labelledby="invites-title">
          <div className="section-heading"><div><p className="eyebrow">SAME CREW, SAME CODE</p><h2 id="invites-title">Your teams, assembled.</h2></div><p>All three teammates scan their team’s code.<br className="desktop-break" /> Keep the link handy for the day.</p></div>
          <div className="invite-grid">{game.teams.map((team, index) => {
            const invite = `${origin}/team/${team.accessToken}`;
            return <article className={`invite-card invite-card-${index}`} key={team.id}>
              <div className="invite-card-heading"><span className="team-label">TEAM {index === 0 ? "ONE" : "TWO"}</span><span className="team-size">3 teammates</span></div>
              <h3>{team.name}</h3>
              <div className="qr-frame"><QRCodeSVG value={invite} size={224} level="M" marginSize={4} title={`Scan to join ${team.name}`} /></div>
              <p className="scan-label">Scan in. Team up. Head out.</p>
              <div className="invite-actions"><button className="button" type="button" onClick={() => void copyInvite(team)}>Copy invite</button><a className="button button-secondary" href={invite} target="_blank" rel="noreferrer">Open team page</a></div>
              <p className="copy-status" role="status" aria-live="polite">{copyNotice?.id === team.id ? copyNotice.text : ""}</p>
            </article>;
          })}</div>
        </section>}
        <div className="game-reset-controls">
          <span>Another day, another questionable adventure.</span>
          <button className="game-reset-link" type="button" disabled={!game || loading || saving || resetting}
            onClick={() => { setResetError(""); resetDialog.current?.showModal(); }}>Reset game</button>
        </div>
        <dialog ref={resetDialog} className="game-reset-dialog" aria-labelledby="reset-title"
          aria-describedby="reset-description" onCancel={(event) => { if (resetting) event.preventDefault(); }}>
          <h2 id="reset-title">Fresh game?</h2>
          <p id="reset-description">This clears both teams’ checkmarks and restores The Raccoon Cartel and Unsupervised Behaviour as the team names. Your challenges and QR links stay the same.</p>
          <p>This can’t be undone.</p>
          {resetError && <p className="form-error" role="alert">{resetError}</p>}
          <div className="game-reset-actions">
            <button className="button button-secondary" type="button" autoFocus disabled={resetting}
              onClick={() => resetDialog.current?.close()}>Keep playing</button>
            <button className="button game-reset-confirm" type="button" disabled={resetting}
              onClick={() => void startFreshGame()}>{resetting ? "Resetting…" : "Reset both teams"}</button>
          </div>
          <p className="game-reset-status" role="status">{resetting ? "Getting your fresh game ready…" : ""}</p>
        </dialog>
      </main>
      <footer className="site-footer"><span>MADE FOR A DAY OUT, NOT A DAY IN.</span><span>Toronto looks good on you.</span></footer>
    </div>
  );
}
