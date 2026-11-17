import { useEffect, useRef, useState } from "react";

interface Props {
  stream: MediaStream | null;
  result: { present: boolean; at: number } | null;
}

export function CameraPreview({ stream, result }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const age = result ? Math.round((now - result.at) / 1000) : null;
  const state = !result ? "checking" : result.present ? "present" : "away";
  const label = { checking: "Checking...", present: "Face detected", away: "No face detected" }[state];

  return (
    <div className="camera-preview">
      <video ref={videoRef} muted playsInline autoPlay aria-label="Camera preview" />
      <span className={`camera-badge camera-${state}`}>
        <span className="dot" /> {label}
      </span>
      {age !== null && <span className="camera-age">checked {age}s ago</span>}
    </div>
  );
}
