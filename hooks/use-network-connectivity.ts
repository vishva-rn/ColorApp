import NetInfo from '@react-native-community/netinfo';
import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { catalogUrl } from '@/lib/catalog-config';

const PROBE_TIMEOUT_MS = 4_000;
const ONLINE_CHECK_MS = 10_000;
const OFFLINE_CHECK_MS = 3_000;

// NetInfo reports interface changes, and our requests verify internet access.
NetInfo.configure({ reachabilityShouldRun: () => false });

async function probeInternet(controller: AbortController) {
  const options = { method: 'HEAD', cache: 'no-store', signal: controller.signal } as const;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<boolean>((resolve) => {
    timeout = setTimeout(() => {
      controller.abort();
      resolve(false);
    }, PROBE_TIMEOUT_MS);
  });
  try {
    const reachable = Promise.any([
      fetch(`${catalogUrl}/rest/v1/`, options).then((response) => {
        // An HTTP response from the catalog server confirms it can be reached.
        if (response.redirected) throw new Error('Catalog request was redirected');
      }),
      fetch('https://clients3.google.com/generate_204', options).then((response) => {
        if (response.status !== 204) throw new Error('Internet probe did not return 204');
      }),
    ]).then(() => true, () => false);
    return await Promise.race([reachable, deadline]);
  } finally {
    clearTimeout(timeout);
  }
}

export const InternetConnectionContext = createContext<boolean | null>(null);

export function useNetworkConnectivity() {
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const checkRef = useRef<(() => Promise<void>) | null>(null);
  const refreshConnectivity = useCallback(async () => {
    await checkRef.current?.();
  }, []);

  useEffect(() => {
    let active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    let timer: ReturnType<typeof setTimeout>;
    let request: { controller: AbortController; result: Promise<void> } | undefined;

    function scheduleCheck(delay: number) {
      clearTimeout(timer);
      timer = setTimeout(() => void check(), delay);
    }

    function cancelCheck() {
      clearTimeout(timer);
      request?.controller.abort();
      request = undefined;
    }

    async function check() {
      if (!active) return;
      if (request) return request.result;
      clearTimeout(timer);
      const controller = new AbortController();
      const result = probeInternet(controller).then((reachable) => {
        if (request?.controller !== controller) return;
        request = undefined;
        controller.abort();
        setIsConnected(reachable);
        scheduleCheck(reachable ? ONLINE_CHECK_MS : OFFLINE_CHECK_MS);
      });
      request = { controller, result };
      return result;
    }

    checkRef.current = check;
    const unsubscribe = NetInfo.addEventListener(({ isConnected }) => {
      if (!active) return;
      if (isConnected !== false) {
        void check();
        return;
      }
      cancelCheck();
      setIsConnected(false);
      scheduleCheck(OFFLINE_CHECK_MS);
    });
    void check();
    const foreground = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      if (active) {
        void check();
      } else {
        cancelCheck();
      }
    });

    return () => {
      active = false;
      cancelCheck();
      checkRef.current = null;
      unsubscribe();
      foreground.remove();
    };
  }, []);

  return {
    isConnected,
    refreshConnectivity,
  };
}
