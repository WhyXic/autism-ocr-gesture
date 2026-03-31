import { useCallback, useEffect, useRef, useState } from "react";
import { createWorker } from "tesseract.js";
import GestureCard from "./components/GestureCard";
import {
  cameraPoseHints,
  gestureByPoseId,
  gestureLibrary,
} from "./data/gestureLibrary";
import { classifyHandGesture } from "./handGestureClassifier";
import {
  buildFeedback,
  buildSessionEvent,
  inferUrgencyFromOcrText,
} from "./utils/communication";
import "./App.css";

function App() {
  const [selectedGesture, setSelectedGesture] = useState(gestureLibrary[0]);
  const [sessionLog, setSessionLog] = useState([]);
  const [cameraState, setCameraState] = useState("Requesting camera access...");
  const [isMuted, setIsMuted] = useState(false);
  const [customNeed, setCustomNeed] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [liveTranscript, setLiveTranscript] = useState(
    "No gesture translated yet."
  );
  const [ocrStatus, setOcrStatus] = useState("");
  const [ocrBusy, setOcrBusy] = useState(false);
  const [gestureCamOn, setGestureCamOn] = useState(false);
  const [handTrackerReady, setHandTrackerReady] = useState(false);
  const [handTrackerStatus, setHandTrackerStatus] = useState("");
  const [livePoseKey, setLivePoseKey] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const workerRef = useRef(null);
  const handLandmarkerRef = useRef(null);
  const handRafRef = useRef(0);
  const gestureStableRef = useRef({ id: null, count: 0 });
  const gestureCooldownUntilRef = useRef(0);
  const lastPreviewPoseRef = useRef(null);
  const handleGestureTriggerRef = useRef(null);

  const ensureWorker = useCallback(async () => {
    if (!workerRef.current) {
      workerRef.current = await createWorker("eng");
    }
    return workerRef.current;
  }, []);

  useEffect(() => {
    return () => {
      const w = workerRef.current;
      workerRef.current = null;
      if (w) {
        w.terminate().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!gestureCamOn) {
      setLivePoseKey(null);
      setHandTrackerStatus("");
      setHandTrackerReady(false);
      gestureStableRef.current = { id: null, count: 0 };
      return;
    }

    let cancelled = false;

    async function loadHandLandmarker() {
      setHandTrackerReady(false);
      setHandTrackerStatus("Loading hand model (one-time)…");

      try {
        const { HandLandmarker, FilesetResolver } = await import(
          "@mediapipe/tasks-vision"
        );
        const fileset = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );
        const baseModel = {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        };

        let landmarker = null;
        try {
          landmarker = await HandLandmarker.createFromOptions(fileset, {
            baseOptions: { ...baseModel, delegate: "GPU" },
            runningMode: "VIDEO",
            numHands: 1,
          });
        } catch {
          landmarker = await HandLandmarker.createFromOptions(fileset, {
            baseOptions: { ...baseModel, delegate: "CPU" },
            runningMode: "VIDEO",
            numHands: 1,
          });
        }

        if (cancelled) {
          landmarker?.close();
          return;
        }

        handLandmarkerRef.current = landmarker;
        setHandTrackerReady(true);
        setHandTrackerStatus(
          "Hand tracking on. Hold a pose steady until the message speaks."
        );
      } catch {
        if (!cancelled) {
          setHandTrackerStatus(
            "Could not start hand tracking. Try Chrome or Edge with HTTPS or localhost."
          );
        }
      }
    }

    loadHandLandmarker();

    return () => {
      cancelled = true;
      const lm = handLandmarkerRef.current;
      handLandmarkerRef.current = null;
      lm?.close();
      setHandTrackerReady(false);
    };
  }, [gestureCamOn]);

  useEffect(() => {
    if (!gestureCamOn || !handTrackerReady) {
      return;
    }

    const landmarker = handLandmarkerRef.current;
    if (!landmarker) {
      return;
    }

    function tick() {
      const video = videoRef.current;
      if (!video || video.readyState < 2) {
        handRafRef.current = requestAnimationFrame(tick);
        return;
      }

      const result = landmarker.detectForVideo(video, performance.now());
      let label = null;
      if (result.landmarks?.[0]) {
        label = classifyHandGesture(result.landmarks[0]);
      }

      if (label !== lastPreviewPoseRef.current) {
        lastPreviewPoseRef.current = label;
        setLivePoseKey(label);
      }

      const now = Date.now();
      const cd = gestureCooldownUntilRef.current;

      if (label && now >= cd) {
        const st = gestureStableRef.current;
        if (label === st.id) {
          st.count += 1;
        } else {
          st.id = label;
          st.count = 1;
        }

        if (st.count >= 14) {
          const mapped = gestureByPoseId[label];
          if (mapped && handleGestureTriggerRef.current) {
            handleGestureTriggerRef.current({
              ...mapped,
              source: "camera",
              cue: `${mapped.cue} (recognized from your hand on camera).`,
            });
            gestureCooldownUntilRef.current = now + 2200;
          }
          st.id = null;
          st.count = 0;
        }
      } else if (!label) {
        gestureStableRef.current = { id: null, count: 0 };
      }

      handRafRef.current = requestAnimationFrame(tick);
    }

    handRafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handRafRef.current);
  }, [gestureCamOn, handTrackerReady]);

  useEffect(() => {
    let activeStream;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState("Camera preview is not supported in this browser.");
        return;
      }

      try {
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });

        if (videoRef.current) {
          videoRef.current.srcObject = activeStream;
        }

        setCameraState("Camera is live for gesture framing.");
      } catch {
        setCameraState("Camera access is off. You can still use the gesture board.");
      }
    }

    startCamera();

    return () => {
      activeStream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function speakMessage(message) {
    if (isMuted || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.rate = 0.95;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  }

  function applyOcrPhrase(cleaned) {
    const ocrGesture = {
      id: `ocr-${Date.now()}`,
      label: "Written text (OCR)",
      phrase: cleaned,
      category: "OCR",
      urgency: inferUrgencyFromOcrText(cleaned),
      source: "ocr",
      cue: "Hold signs, notes, or AAC boards steady inside the dashed frame.",
    };
    handleGestureTrigger(ocrGesture);
  }

  async function recognizeFromVideoFrame() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) {
      setOcrStatus("Camera is not ready.");
      return;
    }
    if (video.readyState < 2) {
      setOcrStatus("Wait for the preview to load, then try again.");
      return;
    }
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) {
      setOcrStatus("No video frame yet. Allow camera access or use photo upload.");
      return;
    }

    setOcrBusy(true);
    setOcrStatus("Reading text from camera…");

    try {
      const worker = await ensureWorker();
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setOcrStatus("Could not capture frame.");
        return;
      }
      ctx.drawImage(video, 0, 0, w, h);
      const {
        data: { text },
      } = await worker.recognize(canvas);
      const cleaned = text.replace(/\s+/g, " ").trim();
      if (!cleaned) {
        setOcrStatus("No clear text found. Move closer, add light, or upload a photo.");
        return;
      }
      applyOcrPhrase(cleaned);
      setOcrStatus("Text captured from camera.");
    } catch {
      setOcrStatus("OCR failed. Try again or upload an image.");
    } finally {
      setOcrBusy(false);
    }
  }

  async function handleOcrFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) {
      return;
    }

    setOcrBusy(true);
    setOcrStatus("Reading text from image…");

    try {
      const worker = await ensureWorker();
      const {
        data: { text },
      } = await worker.recognize(file);
      const cleaned = text.replace(/\s+/g, " ").trim();
      if (!cleaned) {
        setOcrStatus("No text found in that image. Try a clearer photo.");
        return;
      }
      applyOcrPhrase(cleaned);
      setOcrStatus("Text captured from photo.");
    } catch {
      setOcrStatus("Could not read that image.");
    } finally {
      setOcrBusy(false);
    }
  }

  function handleGestureTrigger(gesture) {
    const event = buildSessionEvent(gesture);

    setSelectedGesture(gesture);
    setLiveTranscript(gesture.phrase);
    setSessionLog((current) => [event, ...current].slice(0, 6));
    speakMessage(gesture.phrase);
  }

  handleGestureTriggerRef.current = handleGestureTrigger;

  function handleCustomSubmit(event) {
    event.preventDefault();

    if (!customNeed.trim() || !customMessage.trim()) {
      return;
    }

    const customGesture = {
      id: `custom-${Date.now()}`,
      label: customNeed.trim(),
      phrase: customMessage.trim(),
      category: "Custom",
      urgency: "medium",
      cue: "Custom caregiver-defined gesture.",
    };

    handleGestureTrigger(customGesture);
    setCustomNeed("");
    setCustomMessage("");
  }

  const feedback = buildFeedback(sessionLog, selectedGesture);

  return (
    <main className="app-shell">
      <section className="hero-panel">
        <div className="hero-copy">
          <span className="eyebrow">Playful AAC Gesture Board</span>
          <h1>Bright, expressive cards that help autistic kids communicate fast.</h1>
          <p className="hero-text">
            The board now uses large visual anchors, softer sensory-safe color
            themes, and clearer cues so each need feels easier to spot than a
            plain text list. Camera gestures and OCR stay available as backups.
          </p>
          <div className="hero-badges" aria-label="Highlights">
            <span className="hero-badge">Big visuals</span>
            <span className="hero-badge">Clear phrases</span>
            <span className="hero-badge">Calm motion</span>
          </div>
          <div className="hero-actions">
            <button
              className="primary-action"
              onClick={() => handleGestureTrigger(gestureLibrary[1])}
            >
              Test emergency help
            </button>
            <button
              className="secondary-action"
              onClick={() => setIsMuted((current) => !current)}
            >
              {isMuted ? "Enable voice output" : "Mute voice output"}
            </button>
          </div>
        </div>

        <div className="camera-card">
          <div className="camera-head">
            <span>Live framing</span>
            <span className="status-pill">{cameraState}</span>
          </div>
          <div className="camera-frame">
            <video ref={videoRef} autoPlay muted playsInline />
            <canvas ref={canvasRef} className="ocr-canvas" aria-hidden />
          </div>
          <div className="hand-tracker-block">
            <button
              type="button"
              className={`primary-action hand-track-toggle ${
                gestureCamOn ? "is-on" : ""
              }`}
              onClick={() => setGestureCamOn((v) => !v)}
            >
              {gestureCamOn ? "Turn off camera hand gestures" : "Turn on camera hand gestures"}
            </button>
            {gestureCamOn ? (
              <>
                <p className="hand-tracker-status" role="status">
                  {handTrackerStatus}
                </p>
                <p
                  className={`live-pose ${
                    livePoseKey ? "live-pose--active" : ""
                  }`}
                  aria-live="polite"
                >
                  <span className="live-pose-label">Live pose</span>
                  {livePoseKey
                    ? cameraPoseHints[livePoseKey]
                    : "No clear pose yet - one hand in frame, good light."}
                </p>
                <ul className="pose-legend">
                  {Object.entries(cameraPoseHints).map(([key, text]) => (
                    <li key={key}>
                      <span className={livePoseKey === key ? "is-matched" : ""}>
                        {text}
                      </span>
                    </li>
                  ))}
                  <li className="pose-legend-note">
                    <span>
                      "Pain" and other nuanced needs: use a board card or OCR so
                      the exact words stay accurate.
                    </span>
                  </li>
                </ul>
              </>
            ) : null}
          </div>
          <div className="ocr-actions">
            <button
              type="button"
              className="secondary-action ocr-button"
              disabled={ocrBusy}
              onClick={() => recognizeFromVideoFrame()}
            >
              {ocrBusy ? "Reading…" : "Read text from camera (OCR)"}
            </button>
            <button
              type="button"
              className="secondary-action ocr-button"
              disabled={ocrBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload photo with text
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="ocr-file-input"
              onChange={handleOcrFileChange}
            />
          </div>
          {ocrStatus ? (
            <p className="ocr-status" role="status">
              {ocrStatus}
            </p>
          ) : null}
          <p className="camera-tip">
            One hand works best; hold each pose about half a second until you hear
            speech. OCR is optional for printed words only.
          </p>
        </div>
      </section>

      <section className="dashboard-grid">
        <article className="panel gesture-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Gesture board</p>
              <h2>Tap a card with color, symbol, and speech</h2>
            </div>
            <p className="panel-note">
              Cards always work. Turn on camera gestures above, or use OCR for
              text.
            </p>
          </div>

          <div className="gesture-grid">
            {gestureLibrary.map((gesture) => (
              <GestureCard
                key={gesture.id}
                gesture={gesture}
                isActive={selectedGesture.id === gesture.id}
                onSelect={handleGestureTrigger}
              />
            ))}
          </div>
        </article>

        <article className="panel transcript-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Translated output</p>
              <h2>Current message</h2>
            </div>
          </div>

          <div className="message-card">
            <p className="message-label">Speech output</p>
            <h3>{liveTranscript}</h3>
            <p className="message-meta">
              Cue: <span>{selectedGesture.cue}</span>
            </p>
            <div className="message-spotlight">
              <span className="message-spotlight-icon" aria-hidden="true">
                {selectedGesture.icon}
              </span>
              <div>
                <strong>{selectedGesture.label}</strong>
                <p>{selectedGesture.sensoryHint}</p>
              </div>
            </div>
          </div>

          <form className="custom-form" onSubmit={handleCustomSubmit}>
            <label>
              Custom need
              <input
                value={customNeed}
                onChange={(event) => setCustomNeed(event.target.value)}
                placeholder="Example: Blanket"
              />
            </label>
            <label>
              Spoken phrase
              <input
                value={customMessage}
                onChange={(event) => setCustomMessage(event.target.value)}
                placeholder="Example: I need my blanket."
              />
            </label>
            <button className="primary-action" type="submit">
              Add and speak custom phrase
            </button>
          </form>
        </article>

        <article className={`panel feedback-panel tone-${feedback.tone}`}>
          <div className="panel-head">
            <div>
              <p className="panel-kicker">AI integrated feedback</p>
              <h2>{feedback.title}</h2>
            </div>
          </div>
          <p className="feedback-summary">{feedback.summary}</p>
          <ul className="feedback-list">
            {feedback.actions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ul>
        </article>

        <article className="panel log-panel">
          <div className="panel-head">
            <div>
              <p className="panel-kicker">Caregiver history</p>
              <h2>Recent communication log</h2>
            </div>
          </div>

          <div className="log-list">
            {sessionLog.length === 0 ? (
              <p className="empty-state">
                No requests yet. Trigger a gesture card to begin the session.
              </p>
            ) : (
              sessionLog.map((entry) => (
                <div key={`${entry.id}-${entry.timestamp}`} className="log-item">
                  <div>
                    <div className="log-item-head">
                      <strong>{entry.label}</strong>
                      {entry.source === "ocr" ? (
                        <span className="log-tag">OCR</span>
                      ) : null}
                      {entry.source === "camera" ? (
                        <span className="log-tag log-tag--camera">Camera</span>
                      ) : null}
                    </div>
                    <p>{entry.phrase}</p>
                  </div>
                  <span>{entry.timestamp}</span>
                </div>
              ))
            )}
          </div>
        </article>
      </section>
    </main>
  );
}

export default App;
