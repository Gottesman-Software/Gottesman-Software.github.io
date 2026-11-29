import React from "react";

const INITIAL_STATUS = {
  zone: 1,
  zoneName: "Detector ascent",
  phase: "|0>",
  deaths: 0,
  altitude: 0,
  score: 0,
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
        runtimeRef.current = createQuantumDevilGame(gameHostRef.current, {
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

  const touchHold = (action) => ({
    onPointerDown: (event) => {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      send(action, true);
    },
    onPointerUp: () => send(action, false),
    onPointerCancel: () => send(action, false),
    onPointerLeave: () => send(action, false),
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
            <span className="qd-experiment-label">Experimental educational game</span>
            <h2 id="quantum-devil-title">Quantum Devil</h2>
          </div>
          <div className="qd-header-tools" aria-label="Game controls">
            <IconButton label="Restart level" symbol="↻" onClick={() => send("restart")} />
            <IconButton
              label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              symbol={fullscreen ? "↙" : "↗"}
              onClick={toggleFullscreen}
            />
            <IconButton label="Close game" symbol="×" onClick={onClose} />
          </div>
        </header>

        <div className="qd-status" aria-live="polite">
          <span>Zone {status.zone}/3</span>
          <strong>{status.completed ? "Summit reached" : status.zoneName}</strong>
          <span>Altitude {status.altitude}%</span>
          <span>Coherence {String(status.score).padStart(4, "0")}</span>
          <span>State {status.phase}</span>
          <span>Retries {status.deaths}</span>
        </div>

        <div className="qd-viewport" aria-label="Quantum Devil game canvas">
          <div className="qd-game-host" ref={gameHostRef} />
          <div className="qd-ascent-rail" aria-hidden="true">
            <span>Top</span>
            <i style={{ "--qd-altitude": `${status.altitude}%` }} />
          </div>
          {loading && <div className="qd-game-message">Preparing experiment...</div>}
          {error && <div className="qd-game-message is-error">{error}</div>}
        </div>

        <div className="qd-touch-controls" aria-label="Touch game controls">
          <div className="qd-touch-direction">
            <button type="button" aria-label="Move left" {...touchHold("left")}>←</button>
            <button type="button" aria-label="Move right" {...touchHold("right")}>→</button>
          </div>
          <div className="qd-touch-actions">
            <button type="button" aria-label="Jump" onPointerDown={() => send("jump")}>↑</button>
            <button className="is-measure" type="button" onPointerDown={() => send("measure")}>Measure</button>
          </div>
        </div>

        <p className="qd-instructions" id="quantum-devil-description">
          Move with arrows or A/D. Jump with Space, W, or ↑. Avoid falling photons. Press M to measure
          and R to restart.
        </p>
      </div>
    </dialog>
  );
}
