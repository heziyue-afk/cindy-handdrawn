import { useEffect, useState } from 'react';
import type { DownloadProgress } from '../../shared/downloadProgress';

export function useUpdateStatus() {
  const [status, setStatus] = useState<UpdateStatusPayload['status']>('idle');
  const [version, setVersion] = useState<string | undefined>();
  const [handdrawnNotice, setHanddrawnNotice] = useState<UpdateStatusPayload['handdrawnNotice']>();
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [progress, setProgress] = useState<number | undefined>();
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
