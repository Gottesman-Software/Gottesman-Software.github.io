import React from "react";
import { CIRCUIT_COUNT, PER_DIVISION, circuitSummary } from "./circuits.js";
import { GLOSSARY } from "./glossary.js";
import { LEADERBOARD_URL, fetchTop, forgetPlayer, postScore } from "./leaderboard.js";
import { createSound } from "./sound.js";
import { DIVISIONS, LAND, LINKS, MAP_HEIGHT, MAP_WIDTH, STOPS } from "./worldMap.js";

const INITIAL_STATUS = {
  level: 1,
  target: "",
  mode: "",
  brightness: 100,
  score: 0,
  lost: 0,
  phase: "idle",
  message: "",
  completed: false,
  kind: "route",
  chance: 0,
  paused: false,
};

// Progress is kept in this browser only, one record per player name:
// { current: "Photon", players: { Photon: { scores: { "0": 212, "1": 240 }, id, posted } } }
// id is a random token used only if the player posts to the world board.
const SAVE_KEY = "quantum-devil-save";
const DEFAULT_PLAYER = "Photon";
const NAME_LENGTH = 14;

function loadSave() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(SAVE_KEY));
    if (stored && typeof stored.current === "string" && stored.players && typeof stored.players === "object") {
      return stored;
    }
  } catch {
    // Missing, blocked or damaged storage: start fresh.
  }
  return { current: DEFAULT_PLAYER, players: {} };
}

function storeSave(save) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Progress then lasts for this visit only.
  }
}

const scoresOf = (save, name = save.current) => save.players[name]?.scores ?? {};
const totalOf = (scores) => Object.values(scores).reduce((sum, value) => sum + value, 0);
const clearedOf = (scores) => Object.keys(scores).length;

function IconButton({ label, symbol, onClick, className = "" }) {
  return (
    <button
      className={`qd-icon-button ${className}`}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <span aria-hidden="true">{symbol}</span>
    </button>
  );
}

function WorldMap({ scores, selected, onSelect }) {
  const boardRef = React.useRef(null);
  const isOpen = (index) => index === 0 || scores[index - 1] !== undefined;
  const next = STOPS.find((stop) => scores[stop.index] === undefined)?.index ?? -1;

  // On narrow screens the board is wider than the window: keep the selected stop in view.
  React.useEffect(() => {
    boardRef.current
      ?.querySelector(".qd-stop.is-selected")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [selected]);

  return (
    <div className="qd-map-scroll">
      <div className="qd-map-board" ref={boardRef}>
        <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-hidden="true">
          <defs>
            <pattern id="qd-land-dots" width="6" height="6" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.15" />
            </pattern>
          </defs>
          {LAND.map((points) => (
            <polygon key={points} className="qd-land" points={points} />
          ))}
          {LINKS.map((link) =>
            link.parts.map(([x1, y1, x2, y2], part) => (
              <line
                key={`${link.to}-${part}`}
                className={isOpen(link.to) ? "qd-link is-open" : "qd-link"}
                style={{ "--qd-division": DIVISIONS[STOPS[link.to].division].color }}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
              />
            )),
          )}
        </svg>
        {STOPS.map((stop) => {
          const done = scores[stop.index] !== undefined;
          const open = isOpen(stop.index);
          const state = done ? "is-done" : stop.index === next ? "is-next" : open ? "" : "is-locked";
          return (
            <button
              key={stop.index}
              type="button"
              className={`qd-stop ${state} ${stop.index === selected ? "is-selected" : ""}`}
              style={{
                left: `${(stop.x / MAP_WIDTH) * 100}%`,
                top: `${(stop.y / MAP_HEIGHT) * 100}%`,
                "--qd-division": DIVISIONS[stop.division].color,
              }}
              aria-label={`${stop.index + 1}. ${stop.name}, ${DIVISIONS[stop.division].name}${
                done ? `, cleared with ${scores[stop.index]} points` : open ? ", open" : ", locked"
              }`}
              aria-pressed={stop.index === selected}
              onClick={() => onSelect(stop.index)}
            >
              {stop.index === selected && <span className="qd-stop-name">{stop.name}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function QuantumDevilDialog({ open, onClose }) {
  const dialogRef = React.useRef(null);
  const gameHostRef = React.useRef(null);
  const shellRef = React.useRef(null);
  const runtimeRef = React.useRef(null);
  const soundRef = React.useRef(null);
  const onStateRef = React.useRef(null);
  const [status, setStatus] = React.useState(INITIAL_STATUS);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [fullscreen, setFullscreen] = React.useState(false);
  const [view, setView] = React.useState("map"); // map | play | scores | glossary
  const [save, setSave] = React.useState(loadSave);
  const [selected, setSelected] = React.useState(0);
  const [result, setResult] = React.useState(null);
  const [muted, setMuted] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState("");
  const [world, setWorld] = React.useState({ state: "idle", players: [] });
  const [worldNote, setWorldNote] = React.useState("");
  const [worldBusy, setWorldBusy] = React.useState(false);

  const scores = scoresOf(save);
  const cleared = clearedOf(scores);
  const firstOpen = STOPS.find((stop) => scores[stop.index] === undefined)?.index ?? CIRCUIT_COUNT - 1;

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // The game reports every state change; a cleared circuit is recorded and sends the player
  // back to the map.
  onStateRef.current = (nextStatus) => {
    setStatus(nextStatus);
    if (!nextStatus.completed) {
      return;
    }
    const index = nextStatus.level - 1;
    const points = nextStatus.score;
    runtimeRef.current?.stop();
    setSave((current) => {
      const mine = scoresOf(current);
      const best = Math.max(points, mine[index] ?? 0);
      const updated = {
        ...current,
        players: {
          ...current.players,
          [current.current]: { ...current.players[current.current], scores: { ...mine, [index]: best } },
        },
      };
      storeSave(updated);
      return updated;
    });
    setResult({ index, points, first: scores[index] === undefined, best: points > (scores[index] ?? -1) });
    setSelected(Math.min(index + 1, CIRCUIT_COUNT - 1));
    setView("map");
  };

  React.useEffect(() => {
    if (!open || !gameHostRef.current) {
      return undefined;
    }

    let cancelled = false;
    const fresh = loadSave();
    const sound = createSound();
    soundRef.current = sound;
    setMuted(sound.muted);
    setLoading(true);
    setError("");
    setStatus(INITIAL_STATUS);
    setSave(fresh);
    setView("map");
    setResult(null);
    setSelected(STOPS.find((stop) => scoresOf(fresh)[stop.index] === undefined)?.index ?? 0);

    import("./createQuantumDevilGame.js")
      .then(({ createQuantumDevilGame }) => {
        if (cancelled || !gameHostRef.current) {
          return;
        }
        gameHostRef.current.quantumDevilRuntime = runtimeRef.current = createQuantumDevilGame(gameHostRef.current, {
          sound,
          onState: (nextStatus) => onStateRef.current?.(nextStatus),
          onReady: () => setLoading(false),
          onError: (message) => {
            setError(message);
            setLoading(false);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setError("The game runtime could not be loaded.");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      runtimeRef.current?.destroy();
      runtimeRef.current = null;
      sound.dispose();
      soundRef.current = null;
    };
  }, [open]);

  React.useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  // The map has its own tune; the game takes over while a circuit is running.
  React.useEffect(() => {
    if (open && view !== "play") soundRef.current?.music(0, "map");
  }, [open, view]);

  const send = React.useCallback((action, pressed = true) => {
    runtimeRef.current?.input(action, pressed);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await shellRef.current?.requestFullscreen();
      }
    } catch {
      // Fullscreen is optional; the game remains playable in the dialog.
    }
  };

  const handleCancel = (event) => {
    event.preventDefault();
    onClose();
  };

  const handleBackdropClick = (event) => {
    if (event.target === dialogRef.current) {
      onClose();
    }
  };

  const showMap = (nextView = "map") => {
    runtimeRef.current?.stop();
    setView(nextView);
  };

  const playStop = (index) => {
    if (!runtimeRef.current?.play) {
      return;
    }
    soundRef.current?.unlock();
    setResult(null);
    setStatus({ ...INITIAL_STATUS, level: index + 1 });
    setView("play");
    runtimeRef.current.play(index, STOPS[index].name);
  };

  const toggleSound = () => {
    const next = !muted;
    soundRef.current?.setMuted(next);
    if (!next) soundRef.current?.unlock();
    setMuted(next);
  };

  const switchPlayer = (event) => {
    event.preventDefault();
    const name = nameDraft.trim().replace(/\s+/g, " ").slice(0, NAME_LENGTH);
    if (!name) {
      return;
    }
    const updated = { ...save, current: name };
    storeSave(updated);
    setSave(updated);
    setNameDraft("");
    setResult(null);
    setSelected(STOPS.find((stop) => scoresOf(updated)[stop.index] === undefined)?.index ?? 0);
  };

  const loadWorld = React.useCallback(() => {
    if (!LEADERBOARD_URL) return;
    setWorld((current) => ({ ...current, state: "loading" }));
    fetchTop()
      .then((players) => setWorld({ state: "ready", players }))
      .catch(() => setWorld({ state: "error", players: [] }));
  }, []);

  React.useEffect(() => {
    if (open && view === "scores") {
      setWorldNote("");
      loadWorld();
    }
  }, [open, view, loadWorld]);

  const updateProfile = (changes) => {
    setSave((current) => {
      const updated = {
        ...current,
        players: { ...current.players, [current.current]: { scores: {}, ...current.players[current.current], ...changes } },
      };
      storeSave(updated);
      return updated;
    });
  };

  // Posting is the only moment anything leaves the browser, and only when the player asks.
  const postToWorld = async () => {
    const profile = save.players[save.current] ?? {};
    const list = [];
    while (scores[list.length] !== undefined) list.push(scores[list.length]);
    if (!list.length) return;
    const id = profile.id ?? window.crypto.randomUUID();
    setWorldBusy(true);
    setWorldNote("");
    try {
      const posted = await postScore(id, save.current, list);
      updateProfile({ id, posted: true });
      setWorldNote(`Posted. ${posted.name} is number ${posted.rank} in the world.`);
      loadWorld();
    } catch (failure) {
      setWorldNote(failure.message);
    } finally {
      setWorldBusy(false);
    }
  };

  const removeFromWorld = async () => {
    const profile = save.players[save.current] ?? {};
    if (!profile.id) return;
    setWorldBusy(true);
    setWorldNote("");
    try {
      await forgetPlayer(profile.id);
      updateProfile({ posted: false });
      setWorldNote("Your entry has been removed from the world board.");
      loadWorld();
    } catch (failure) {
      setWorldNote(failure.message);
    } finally {
      setWorldBusy(false);
    }
  };

  const selectStop = (index) => {
    setResult(null);
    setSelected(index);
  };

  const interfere = status.kind === "interfere";
  const playing = view === "play";
  const stop = STOPS[Math.min(selected, CIRCUIT_COUNT - 1)];
  const division = DIVISIONS[stop.division];
  const stopOpen = stop.index === 0 || scores[stop.index - 1] !== undefined;
  const stopBest = scores[stop.index];
  const playingStop = STOPS[Math.max(0, status.level - 1)];
  const target = interfere ? `Target ${status.target} · ${status.chance}% of the light` : `Target ${status.target}`;
  const board = Object.keys({ ...save.players, [save.current]: true })
    .map((name) => {
      const mine = scoresOf(save, name);
      return { name, total: totalOf(mine), cleared: clearedOf(mine) };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  return (
    <dialog
      className="qd-dialog"
      ref={dialogRef}
      aria-labelledby="quantum-devil-title"
      onCancel={handleCancel}
      onClick={handleBackdropClick}
    >
      <div className="qd-game-shell" ref={shellRef}>
        <header className="qd-header">
          <div>
            <span className="qd-experiment-label">Experimental game · world tour</span>
            <h2 id="quantum-devil-title">Quantum Devil</h2>
          </div>
          <div className="qd-header-tools" aria-label="Game controls">
            {playing && <IconButton label="Back to the map" symbol="◁" onClick={() => showMap()} />}
            <IconButton
              label={muted ? "Turn sound on" : "Turn sound off"}
              symbol="♪"
              className={muted ? "is-off" : ""}
              onClick={toggleSound}
            />
            {playing && (
              <IconButton
                label={status.paused ? "Continue" : "Pause"}
                symbol={status.paused ? "▸" : "‖"}
                onClick={() => send("pause")}
              />
            )}
            {playing && <IconButton label="Restart circuit" symbol="↻" onClick={() => send("restart")} />}
            <IconButton
              label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              symbol={fullscreen ? "↙" : "↗"}
              className="qd-fullscreen-button"
              onClick={toggleFullscreen}
            />
            <IconButton label="Close game" symbol="×" onClick={onClose} />
          </div>
        </header>

        {!playing && (
          <nav className="qd-tabs" aria-label="Game sections">
            {[
              ["map", "Map"],
              ["scores", "Players"],
              ["glossary", "Glossary"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={view === id ? "is-active" : ""}
                aria-current={view === id ? "page" : undefined}
                onClick={() => setView(id)}
              >
                {label}
              </button>
            ))}
            <span className="qd-tabs-summary">
              {save.current} · {cleared}/{CIRCUIT_COUNT} circuits · {totalOf(scores)} points
            </span>
          </nav>
        )}

        {view === "map" && (
          <section className="qd-map" aria-label="World map of circuits">
            <WorldMap scores={scores} selected={stop.index} onSelect={selectStop} />
            <ul className="qd-legend">
              {DIVISIONS.map((item, d) => {
                const done = item.stops.filter((_, s) => scores[d * PER_DIVISION + s] !== undefined).length;
                return (
                  <li key={item.name} style={{ "--qd-division": item.color }}>
                    <i aria-hidden="true" />
                    {item.name} <b>{done}/{PER_DIVISION}</b>
                  </li>
                );
              })}
            </ul>
            <div className="qd-stop-card" style={{ "--qd-division": division.color }} aria-live="polite">
              <div className="qd-stop-step">
                <button
                  type="button"
                  aria-label="Previous stop"
                  disabled={stop.index === 0}
                  onClick={() => selectStop(stop.index - 1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Next stop"
                  disabled={stop.index === CIRCUIT_COUNT - 1}
                  onClick={() => selectStop(stop.index + 1)}
                >
                  →
                </button>
              </div>
              <div className="qd-stop-text">
                <span>
                  Stop {stop.index + 1} of {CIRCUIT_COUNT} · {division.name}
                </span>
                <strong>{stop.name}</strong>
                <span>
                  {circuitSummary(stop.index)}
                  {stopBest !== undefined ? ` · best ${stopBest}` : ""}
                </span>
                {result && (
                  <em>
                    {cleared === CIRCUIT_COUNT && result.first
                      ? `World tour complete. ${totalOf(scores)} points in all.`
                      : `${STOPS[result.index].name} cleared: ${result.points} points${
                          result.best && !result.first ? ", a new best" : ""
                        }.`}
                  </em>
                )}
              </div>
              {!stopOpen && (
                <button className="qd-jump-button" type="button" onClick={() => selectStop(firstOpen)}>
                  Go to {STOPS[firstOpen].name}
                </button>
              )}
              <button
                className="qd-play-button"
                type="button"
                disabled={!stopOpen || loading || Boolean(error)}
                onClick={() => playStop(stop.index)}
              >
                {error
                  ? "Unavailable"
                  : loading
                    ? "Loading"
                    : !stopOpen
                      ? "Locked"
                      : stopBest !== undefined
                        ? "Play again"
                        : "Play"}
              </button>
            </div>
            {error && <p className="qd-map-error">{error}</p>}
          </section>
        )}

        {view === "scores" && (
          <section className="qd-panel" aria-label="Players">
            {LEADERBOARD_URL && (
              <>
                <h3>World board</h3>
                <p>
                  The best {world.players.length || 50} players anywhere. Your score appears here
                  only if you post it. Posting sends your player name, your score for each
                  circuit and a random ID to our leaderboard service, hosted on Cloudflare. No
                  email or account is involved, and you can remove your entry at any time.
                </p>
                {world.state === "loading" && !world.players.length && <p>Loading the board...</p>}
                {world.state === "error" && <p>The world board could not be reached just now.</p>}
                {world.state === "ready" && !world.players.length && <p>Nobody has posted yet. Be the first.</p>}
                {world.players.length > 0 && (
                  <ol className="qd-board is-world">
                    {world.players.map((entry, rank) => (
                      <li key={`${rank}-${entry.name}`}>
                        <span>{rank + 1}</span>
                        <strong>{entry.name}</strong>
                        <span>
                          {entry.cleared}/{CIRCUIT_COUNT}
                        </span>
                        <b>{entry.score}</b>
                      </li>
                    ))}
                  </ol>
                )}
                <div className="qd-world-actions">
                  <button type="button" disabled={worldBusy || cleared === 0} onClick={postToWorld}>
                    {save.players[save.current]?.posted ? "Update my score" : "Post my score"} as {save.current}
                  </button>
                  {save.players[save.current]?.posted && (
                    <button type="button" disabled={worldBusy} onClick={removeFromWorld}>
                      Remove my entry
                    </button>
                  )}
                  {cleared === 0 && <span>Clear a circuit first.</span>}
                  <a href="/privacy#game" target="_blank" rel="noreferrer">
                    How scores are stored
                  </a>
                  {worldNote && <span role="status">{worldNote}</span>}
                </div>
              </>
            )}
            <h3>Players on this device</h3>
            <p>
              Names, progress and scores are saved in this browser.
              {LEADERBOARD_URL ? " They stay here unless you post them above." : " Nothing is sent anywhere."}
            </p>
            <ol className="qd-board">
              {board.map((entry, rank) => (
                <li key={entry.name} className={entry.name === save.current ? "is-current" : ""}>
                  <span>{rank + 1}</span>
                  <strong>{entry.name}</strong>
                  <span>
                    {entry.cleared}/{CIRCUIT_COUNT}
                  </span>
                  <b>{entry.total}</b>
                </li>
              ))}
            </ol>
            <form className="qd-name-form" onSubmit={switchPlayer}>
              <label htmlFor="qd-player-name">Play under another name</label>
              <input
                id="qd-player-name"
                type="text"
                maxLength={NAME_LENGTH}
                autoComplete="off"
                placeholder="Name or nickname"
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
              />
              <button type="submit" disabled={!nameDraft.trim()}>
                Switch
              </button>
            </form>
          </section>
        )}

        {view === "glossary" && (
          <section className="qd-panel" aria-label="Glossary">
            <h3>Glossary</h3>
            <dl className="qd-glossary">
              {GLOSSARY.map((entry) => (
                <div key={entry.term}>
                  <dt>{entry.term}</dt>
                  <dd>{entry.text}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <div className="qd-play" hidden={!playing}>
          <div className="qd-status" aria-live="polite">
            <span>
              {playingStop.index + 1}/{CIRCUIT_COUNT} {playingStop.name}
            </span>
            <strong>{target}</strong>
            <span>Brightness {status.brightness}%</span>
            <span>Score {String(status.score).padStart(4, "0")}</span>
            <span>Lost {status.lost}</span>
          </div>

          <div className="qd-viewport" aria-label="Quantum Devil game canvas">
            <div className="qd-game-host" ref={gameHostRef} />
            <div className="qd-brightness" aria-hidden="true">
              <i style={{ "--qd-brightness": `${status.brightness}%` }} />
            </div>
            {status.paused && (
              <div className="qd-banner">
                <strong>Paused</strong>
                <button type="button" onClick={() => send("pause")}>Continue (P)</button>
              </div>
            )}
            {!status.paused && (status.message || (interfere && status.phase === "intro")) && (
              <div className={`qd-banner is-${status.phase}`}>
                {status.message && <strong>{status.message}</strong>}
                {status.phase === "intro" && !interfere && <span>Press Enter or tap to launch the photon</span>}
                {status.phase === "intro" && interfere && (
                  <button type="button" onClick={() => send("start")}>Launch (Enter)</button>
                )}
              </div>
            )}
          </div>

          <div className="qd-touch-controls" aria-label="Touch game controls">
            <div className="qd-touch-direction">
              <button
                type="button"
                aria-label={interfere ? "Previous interferometer" : "Exit left"}
                onPointerDown={() => send("left")}
              >
                ←
              </button>
              <button
                type="button"
                aria-label={interfere ? "Next interferometer" : "Exit right"}
                onPointerDown={() => send("right")}
              >
                →
              </button>
            </div>
            <div className="qd-touch-actions">
              <button className="is-measure" type="button" onPointerDown={() => send("toggle")}>
                {interfere ? "Phase" : "Flip"}
              </button>
            </div>
          </div>

          <p className="qd-instructions">
            {interfere
              ? "Interference circuit. The light is in several waveguides at once. Press ← or → to pick an interferometer (or click it) and Space to step its phase by π/2. Watch the light move and bring at least 70 of 100 photons to the gold detector, then press Enter to launch. Red waveguides absorb half the light. P pauses, R resets the circuit."
              : "You are the photon. Press ← or → to choose the arm you leave the lit interferometer on, or Space to flip it. Grey interferometers are locked, pink ones drift until you enter them. Avoid red waveguides, collect gold pump pulses, land on the gold detector. P pauses, R restarts the circuit."}
          </p>
        </div>
      </div>
    </dialog>
  );
}
