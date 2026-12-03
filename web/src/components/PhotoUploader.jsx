import { useEffect, useState } from 'react';
import {
  registerUpload, removeUpload, listUploads,
  subscribeUploads, retryUpload,
} from '../lib/uploadManager';
import PhotoThumb from './PhotoThumb.jsx';
import { useAuth } from '../state/AuthContext.jsx';

/**
 * 施工员选片/拍照区：
 *  - 多选，每张独立展示上传进度
 *  - 离线选择即入本地分片缓存，状态 paused/queued
 *  - 对外通过 selectedKeys 受控输出已选 clientFileKey
 */
export default function PhotoUploader({ siteId, selectedKeys, onChange }) {
  const { online } = useAuth();
  const [uploads, setUploads] = useState([]);

  useEffect(() => {
    const refresh = async () => setUploads(await listUploads());
    refresh();
    const off = subscribeUploads(refresh);
    return off;
  }, []);

  const selected = uploads.filter((u) => selectedKeys.includes(u.clientFileKey));

  const onPick = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    const keys = [];
    for (const file of files) {
      const key = await registerUpload(file, { siteId });
      keys.push(key);
    }
    const merged = Array.from(new Set([...selectedKeys, ...keys]));
    onChange(merged);
  };

  const onRemove = async (key) => {
    await removeUpload(key);
    onChange(selectedKeys.filter((k) => k !== key));
  };

  return (
    <div>
      <label className="btn-ghost" style={{ display: 'inline-block', cursor: 'pointer', marginBottom: 10 }}>
        📷 拍照 / 选择现场照片（可多选）
        <input
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          style={{ display: 'none' }}
          onChange={onPick}
        />
      </label>
      {!online && (
        <p className="muted" style={{ margin: '0 0 8px' }}>
          当前离线：照片已存入本机队列并按分片缓存，恢复网络后自动从断点续传，不会重复上传。
        </p>
      )}
      <div className="photo-grid">
        {selected.map((u) => (
          <div key={u.clientFileKey}>
            <PhotoThumb
              upload={u}
              onRemove={() => onRemove(u.clientFileKey)}
            />
            {u.status === 'failed' && (
              <button
                className="btn-danger"
                style={{ width: '100%', marginTop: 4, padding: '5px', fontSize: 12 }}
                onClick={() => retryUpload(u.clientFileKey)}
              >
                重试
              </button>
            )}
          </div>
        ))}
      </div>
      {selected.length === 0 && <p className="muted">尚未选择照片，至少上传 1 张现场照片</p>}
    </div>
  );
}
