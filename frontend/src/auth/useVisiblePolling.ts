import { useEffect, useEffectEvent } from "react";

export function useVisiblePolling(run: (signal: AbortSignal) => Promise<boolean | void>, interval: number, revision: number) {
  const poll = useEffectEvent(run);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | undefined;

    async function tick() {
      if (document.hidden || active) return;
      const controller = new AbortController();
      active = controller;
      const continuePolling = await poll(controller.signal);
      if (active === controller) {
        active = undefined;
        if (!document.hidden && continuePolling !== false) timer = setTimeout(() => void tick(), interval);
      }
    }

    function stop() {
      clearTimeout(timer);
      active?.abort();
      active = undefined;
    }

    function visibilityChanged() {
      stop();
      void tick();
    }

    document.addEventListener("visibilitychange", visibilityChanged);
    void tick();
    return () => {
      document.removeEventListener("visibilitychange", visibilityChanged);
      stop();
    };
  }, [interval, revision]);
}
