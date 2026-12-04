import { useEffect, useState } from 'react';
import type { DownloadProgress } from '../../shared/downloadProgress';

/**
 * useUpdateStatus — listens to the main-process `update-status` IPC channel
 * and exposes the current update state to the renderer.
 *
 * On mount, queries the current status from main process to catch any status
 * set before this hook subscribed (e.g. update downloaded during splash).
 * Only the `ready` status (with a version string) triggers the UpdateBanner.
 */
export function useUpdateStatus() {
  const [status, setStatus] = useState<UpdateStatusPayload['status']>('idle');
  const [version, setVersion] = useState<string | undefined>();
  const [handdrawnNotice, setHanddrawnNotice] = useState<UpdateStatusPayload['handdrawnNotice']>();
  const [errorCode, setErrorCode] = useState<string | undefined>();
  // 下载进度（0-100）。只有 downloading/superseding 的推送带它；invoke 的初始
  // 快照不含 progress，错过的进度由下一条推送补上即可。
  const [progress, setProgress] = useState<number | undefined>();
  // Standard progress (retrying and why, verifying, speed, time left) from the
  // `app-update-progress` channel; cleared once the update stops downloading.
  const [download, setDownload] = useState<DownloadProgress | undefined>();

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.getUpdateStatus || !api.onUpdateStatus) return undefined;
    let disposed = false;
    let receivedEvent = false;
    function accept(payload: UpdateStatusPayload) {
      if (disposed || !payload || typeof payload.status !== 'string') return;
      setStatus(payload.status);
      setVersion(payload.version);
      setHanddrawnNotice(payload.handdrawnNotice);
      setErrorCode(payload.errorCode);
      setProgress(typeof payload.progress === 'number' ? payload.progress : undefined);
      if (payload.status !== 'downloading' && payload.status !== 'superseding') setDownload(undefined);
    }
    const unsubscribe = api.onUpdateStatus(payload => { receivedEvent = true; accept(payload); });
    void api.getUpdateStatus().then(initial => {
      if (!receivedEvent) accept(initial);
    }).catch(() => {});
    const unsubscribeProgress = api.onAppUpdateProgress?.((payload) => {
      if (payload?.download) setDownload(payload.download);
    });

    return () => {
      disposed = true;
      unsubscribe();
      unsubscribeProgress?.();
    };
  }, []);

  return { status, version, errorCode, progress, download, handdrawnNotice };
}
