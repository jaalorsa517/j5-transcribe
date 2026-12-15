import type {
  AiServerHealthReport,
  EnhancementMode,
  ExportFormat,
  TranscriptionJobDetail,
  TranscriptionJobSummary,
} from '@shared/types/transcription.type';

export type UploadJobParams = {
  file: File;
  languageHint: string;
  enhanceMode: EnhancementMode;
  onUploadProgress?: (percent: number) => void;
};

export async function fetchAiHealth(): Promise<AiServerHealthReport> {
  const res = await fetch('/api/health/ai');
  if (!res.ok) {
    throw new Error(`No se pudo consultar el estado de IA (HTTP ${res.status}).`);
  }
  return (await res.json()) as AiServerHealthReport;
}

export async function fetchJobsList(): Promise<TranscriptionJobSummary[]> {
  const res = await fetch('/api/jobs');
  if (!res.ok) {
    throw new Error(`No se pudo cargar el historial (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { items: TranscriptionJobSummary[] };
  return data.items;
}

export async function fetchJobDetail(jobId: string): Promise<TranscriptionJobDetail> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Error cargando trabajo (HTTP ${res.status}).`);
  }
  return (await res.json()) as TranscriptionJobDetail;
}

export function uploadMediaJob(params: UploadJobParams): Promise<TranscriptionJobSummary> {
  return new Promise((resolvePromise, rejectPromise) => {
    const form = new FormData();
    form.append('languageHint', params.languageHint);
    form.append('enhanceMode', params.enhanceMode);
    form.append('file', params.file, params.file.name);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/jobs');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && params.onUploadProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        params.onUploadProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolvePromise(JSON.parse(xhr.responseText) as TranscriptionJobSummary);
      } else {
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: string };
          rejectPromise(new Error(parsed.error || `Error subiendo archivo (HTTP ${xhr.status}).`));
        } catch {
          rejectPromise(new Error(`Error subiendo archivo (HTTP ${xhr.status}).`));
        }
      }
    };

    xhr.onerror = () => {
      rejectPromise(new Error('Error de red al subir el archivo al servidor.'));
    };

    xhr.send(form);
  });
}

export async function renameActorRequest(
  jobId: string,
  actorId: string,
  displayName: string,
): Promise<TranscriptionJobDetail> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/actors`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'rename', actorId, displayName }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'No se pudo renombrar el actor.');
  }
  return (await res.json()) as TranscriptionJobDetail;
}

export async function mergeActorsRequest(
  jobId: string,
  sourceActorId: string,
  targetActorId: string,
): Promise<TranscriptionJobDetail> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/actors`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'merge', sourceActorId, targetActorId }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'No se pudieron fusionar los actores.');
  }
  return (await res.json()) as TranscriptionJobDetail;
}

export async function deleteJobRequest(jobId: string): Promise<void> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error('No se pudo eliminar el trabajo.');
  }
}

export function buildExportDownloadUrl(jobId: string, format: ExportFormat): string {
  return `/api/jobs/${encodeURIComponent(jobId)}/export?format=${encodeURIComponent(format)}`;
}
