'use client';

import { useEffect } from 'react';

export function useAutoClearFlash(active: boolean, clear: () => void) {
  useEffect(() => {
    if (!active) {
      return;
    }
    const id = window.setTimeout(clear, 4000);
    return () => window.clearTimeout(id);
  }, [active, clear]);
}
