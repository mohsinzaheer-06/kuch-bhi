import { useRef, useState, type ChangeEvent } from 'react';
import { Copy, Film, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { SafeImage } from '../SafeImage';
import { adminFetch, uploadAdminMedia } from './adminApi';
import { ConfirmDialog } from './ConfirmDialog';
import type { AdminMediaItem } from './types';

interface MediaLibrarySectionProps {
  media: AdminMediaItem[];
  storageProvider: 'cloudinary' | 'local';
  maxImageMb: number;
  maxVideoMb: number;
  onChanged: (message: string) => Promise<void>;
}

export function MediaLibrarySection({
  media,
  storageProvider,
  maxImageMb,
  maxVideoMb,
  onChanged,
}: MediaLibrarySectionProps) {
  const [filter, setFilter] = useState<'all' | 'image' | 'video'>('all');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [lastUploadedUrl, setLastUploadedUrl] = useState('');
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminMediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const imgRef = useRef<HTMLInputElement>(null);
  const vidRef = useRef<HTMLInputElement>(null);

  const visible = media.filter((m) => (filter === 'all' ? true : m.kind === filter));

  const handleUpload = async (kind: 'image' | 'video', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    setProgress(5);
    const res = await uploadAdminMedia(file, kind, (pct) => setProgress(pct));
    setUploading(false);
    setProgress(null);
    e.target.value = '';
    if (!res.ok || !res.data?.url) {
      setError(res.error || 'Upload failed.');
      return;
    }
    setLastUploadedUrl(res.data.url);
    await onChanged(`Uploaded ${kind} asset`);
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      await onChanged('Copied media URL to clipboard');
    } catch {
      setLastUploadedUrl(url);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await adminFetch('/api/admin/upload-media', {
      method: 'DELETE',
      body: JSON.stringify({ url: deleteTarget.url }),
    });
    setDeleting(false);
    setDeleteTarget(null);
    if (res.ok) {
      await onChanged('Removed uploaded media file');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['all', 'image', 'video'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                filter === key
                  ? 'bg-[#263B32] text-[#F8F5EF] border-[#263B32]'
                  : 'bg-white text-[#263B32] border-[#E8DDCC] hover:border-[#B69A65]'
              }`}
            >
              {key === 'all' ? `All (${media.length})` : `${key}s`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={imgRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handleUpload('image', e)}
          />
          <input
            ref={vidRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={(e) => handleUpload('video', e)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => imgRef.current?.click()}
            className="min-h-[44px] px-4 rounded-lg border border-[#B69A65] bg-white text-xs font-semibold text-[#263B32] inline-flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4" />
            Upload Image (max {maxImageMb} MB)
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => vidRef.current?.click()}
            className="min-h-[44px] px-4 rounded-lg bg-[#263B32] text-[#F8F5EF] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Film className="w-4 h-4" />
            Upload Video (max {maxVideoMb} MB)
          </button>
        </div>
      </div>

      <p className="text-xs text-[#57534E]">
        Storage backend: <strong className="text-[#263B32] capitalize">{storageProvider}</strong> ·
        Copy any asset URL below to assign it in Products, Categories, or Homepage Content.
      </p>

      {progress !== null && (
        <div className="w-full h-2 rounded-full bg-[#E8DDCC] overflow-hidden">
          <div className="h-full bg-[#263B32] transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {lastUploadedUrl && (
        <div className="bg-white border border-[#B69A65] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[#263B32] truncate">{lastUploadedUrl}</span>
          <button
            type="button"
            onClick={() => copyUrl(lastUploadedUrl)}
            className="min-h-[36px] px-3 rounded-lg bg-[#263B32] text-white font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy URL
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {visible.map((item) => {
          const isUploaded = item.url.startsWith('/uploads/');
          return (
            <div
              key={item.url}
              className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] bg-[#F6F3ED] relative overflow-hidden">
                {item.kind === 'video' ? (
                  <video src={item.url} controls preload="metadata" className="w-full h-full object-cover bg-black" />
                ) : (
                  <SafeImage src={item.url} alt={item.usages[0]?.label || 'Asset'} className="w-full h-full object-cover" />
                )}
              </div>
              <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#725B2C]">
                    {item.kind === 'video' ? <Film className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                    {item.kind}
                  </div>
                  <p className="text-xs font-mono text-[#252525] truncate" title={item.url}>
                    {item.url}
                  </p>
                  <p className="text-[11px] text-[#57534E] line-clamp-2">
                    Used in: {item.usages.map((u) => u.label).join(', ')}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8DDCC]/70">
                  <button
                    type="button"
                    onClick={() => copyUrl(item.url)}
                    className="min-h-[36px] px-3 rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32] inline-flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy URL
                  </button>
                  {isUploaded && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label="Delete uploaded file"
                      className="min-w-[36px] min-h-[36px] rounded-lg text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Uploaded Asset"
        description="Delete this uploaded file from disk? Make sure no active product or banner still references it."
        confirmLabel="Delete File"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
