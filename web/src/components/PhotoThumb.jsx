import { uploadSummary } from '../lib/uploadManager';

/** 单张照片/上传任务缩略图，展示每张独立的上传进度与暂停/失败状态 */
export default function PhotoThumb({ upload, url, onRemove, offline }) {
  const preview = upload?.previewUrl || url;
  const status = upload?.status;
  const showMask = upload && status !== 'completed';

  return (
    <div className="photo-thumb">
      {preview ? (
        <img src={preview} alt={upload?.filename || '现场照片'} loading="lazy" />
      ) : (
        <div className="skeleton" style={{ height: '100%' }}>img</div>
      )}
      {showMask && (
        <div className="mask">
          <span>{uploadSummary(upload)}</span>
          <div className="mini-track">
            <div className="mini-fill" style={{ width: `${upload.progress || 0}%` }} />
          </div>
          {status === 'failed' && <span>点击下方重试</span>}
        </div>
      )}
      {onRemove && (
        <button
          onClick={onRemove}
          style={{
            position: 'absolute', top: 4, right: 4,
            width: 22, height: 22, borderRadius: '50%',
            padding: 0, background: 'rgba(0,0,0,0.55)', color: '#fff',
            fontSize: 12, lineHeight: '22px',
          }}
          aria-label="移除照片"
        >
          ✕
        </button>
      )}
      {offline && !upload && (
        <div className="mask"><span>离线缓存照片</span></div>
      )}
    </div>
  );
}
