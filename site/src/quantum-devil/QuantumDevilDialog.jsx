import React from "react";

const INITIAL_STATUS = {
  level: 1,
  levels: 8,
  target: "",
  mode: "",
  brightness: 100,
  speed: "1.0",
  score: 0,
  lost: 0,
  phase: "intro",
  message: "",
  completed: false,
};

function IconButton({ label, symbol, onClick }) {
  return (
    <button className="qd-icon-button" type="button" aria-label={label} title={label} onClick={onClick}>
      <span aria-hidden="true">{symbol}</span>
    </button>
  );
}

export default function QuantumDevilDialog({ open, onClose }) {
  const dialogRef = React.useRef(null);
  const gameHostRef = React.useRef(null);
  const shellRef = React.useRef(null);
  const runtimeRef = React.useRef(null);
  const [status, setStatus] = React.useState(INITIAL_STATUS);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [fullscreen, setFullscreen] = React.useState(false);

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

  React.useEffect(() => {
    if (!open || !gameHostRef.current) {
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError("");
    setStatus(INITIAL_STATUS);

    import("./createQuantumDevilGame.js")
      .then(({ createQuantumDevilGame }) => {
        if (cancelled || !gameHostRef.current) {
          return;
        }
        gameHostRef.current.quantumDevilRuntime = runtimeRef.current = createQuantumDevilGame(gameHostRef.current, {
          onState: (nextStatus) => setStatus(nextStatus),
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
    };
  }, [open]);

  React.useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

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

  const hold = (action) => ({
    onPointerDown: (event) => {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      send(action, true);
    },
    onPointerUp: () => send(action, false),
    onPointerCancel: () => send(action, false),
  });

  return (
    <dialog
      className="qd-dialog"
      ref={dialogRef}
      aria-labelledby="quantum-devil-title"
      aria-describedby="quantum-devil-description"
      onCancel={handleCancel}
      onClick={handleBackdropClick}
    >
      <div className="qd-game-shell" ref={shellRef}>
        <header className="qd-header">
          <div>
            <span className="qd-experiment-label">Experimental game · circuit edition</span>
            <h2 id="quantum-devil-title">Quantum Devil</h2>
          </div>
          <div className="qd-header-tools" aria-label="Game controls">
            <IconButton label="Restart chip" symbol="↻" onClick={() => send("restart")} />
            <IconButton
              label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              symbol={fullscreen ? "↙" : "↗"}
              onClick={toggleFullscreen}
            />
            <IconButton label="Close game" symbol="×" onClick={onClose} />
          </div>
        </header>

        <div className="qd-status" aria-live="polite">
          <span>Chip {status.level}/{status.levels}</span>
          <strong>{status.completed ? "All chips routed" : `Target ${status.target}`}</strong>
          <span>Brightness {status.brightness}%</span>
          <span>Score {String(status.score).padStart(4, "0")}</span>
          <span>Speed ×{status.speed}</span>
          <span>Lost {status.lost}</span>
        </div>

        <div className="qd-viewport" aria-label="Quantum Devil game canvas">
          <div className="qd-game-host" ref={gameHostRef} />
          <div className="qd-brightness" aria-hidden="true">
            <i style={{ "--qd-brightness": `${status.brightness}%` }} />
          </div>
          {!loading && !error && status.message && (
            <div className={`qd-banner is-${status.phase}`}>
              <strong>{status.message}</strong>
              {status.phase === "intro" && <span>Press Enter or tap to launch the photon</span>}
              {status.phase === "done" && <span>Press R to play again</span>}
            </div>
          )}
          {loading && <div className="qd-game-message">Preparing chip...</div>}
          {error && <div className="qd-game-message is-error">{error}</div>}
        </div>

        <div className="qd-touch-controls" aria-label="Touch game controls">
          <div className="qd-touch-direction">
            <button type="button" aria-label="Exit left" onPointerDown={() => send("left")}>←</button>
            <button type="button" aria-label="Exit right" onPointerDown={() => send("right")}>→</button>
          </div>
          <div className="qd-touch-actions">
            <button type="button" aria-label="Slow down" {...hold("slow")}>Slow</button>
            <button type="button" aria-label="Speed up" {...hold("fast")}>Fast</button>
            <button className="is-measure" type="button" onPointerDown={() => send("toggle")}>Flip</button>
          </div>
        </div>

        <p className="qd-instructions" id="quantum-devil-description">
          You are the photon. Press ← or → to choose the arm you leave the lit interferometer on,
          or Space to flip it. Hold ↑ to go faster for a speed bonus, ↓ to slow down. Grey
          interferometers are locked, pink ones drift on their own. Avoid red waveguides, collect
          gold pump pulses, land on the gold detector. R restarts the chip.
        </p>
      </div>
    </dialog>
  );
}
