import { useEffect, useRef, useState } from "react";
import { handoffCodePattern } from "../api/purchaseExchanges";

type QrDetector = {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
};

type QrDetectorConstructor = {
  new (options: { formats: string[] }): QrDetector;
  getSupportedFormats(): Promise<string[]>;
};

const Detector = (globalThis as typeof globalThis & { BarcodeDetector?: QrDetectorConstructor }).BarcodeDetector;

export function HandoffQrScanner({ onCode, onClose }: {
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function stop() {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    }

    async function start() {
      if (!video) return;
      try {
        if (!Detector || !navigator.mediaDevices?.getUserMedia || !(await Detector.getSupportedFormats()).includes("qr_code")) {
          if (!stopped) setError("Camera scanning is unavailable here. Enter the code manually.");
          return;
        }
        if (stopped) return;
        const detector = new Detector({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) {
          stop();
          return;
        }
        video.srcObject = stream;
        await video.play();

        async function scan() {
          if (stopped || !video) return;
          try {
            const codes = await detector.detect(video);
            if (stopped) return;
            const match = codes.find(({ rawValue }) => handoffCodePattern.test(rawValue));
            if (match) {
              stop();
              onCode(match.rawValue);
              return;
            }
            timer = setTimeout(() => void scan(), 250);
          } catch {
            if (stopped) return;
            stop();
            setError("Couldn’t read the camera. Enter the code manually.");
          }
        }

        void scan();
      } catch {
        if (stopped) return;
        stop();
        setError("Couldn’t access the camera. Check permissions or enter the code manually.");
      }
    }

    void start();
    return stop;
  }, [onCode]);

  return (
    <div className="space-y-2">
      <video ref={videoRef} muted playsInline aria-label="QR camera preview" hidden={Boolean(error)} className="w-full max-w-xs rounded-lg" />
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <button type="button" onClick={onClose} className="font-semibold text-brand underline">Close camera</button>
    </div>
  );
}
