import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { enqueue } from '../lib/outbox';
import { useAuth } from '../state/AuthContext.jsx';
import { useToast } from '../state/ToastContext.jsx';
import PhotoThumb from './PhotoThumb.jsx';
import { relTime } from '../lib/format';

/** 居民互动区：照片、点赞（支持离队列）、提问与查看社区回复 */
export default function LikeAsk({ item, onChange }) {
  const { online } = useAuth();
  const toast = useToast();
  const [askOpen, setAskOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState({ liked: item.liked, count: item.likeCount });

  useEffect(() => setLocal({ liked: item.liked, count: item.likeCount }), [item.liked, item.likeCount]);

  const toggleLike = async () => {
    // 乐观更新 + outbox 保证离线可点赞
    setLocal((p) => ({ liked: !p.liked, count: p.count + (p.liked ? -1 : 1) }));
    try {
      if (online) {
        const r = await api.post(`/api/progress/${item.id}/like`);
        setLocal({ liked: r.liked, count: r.likeCount });
      } else {
        await enqueue({ type: 'progress.like', payload: { progressId: item.id } });
        toast('离线：点赞已入队，联网后同步');
      }
    } catch (e) {
      await enqueue({ type: 'progress.like', payload: { progressId: item.id } });
      toast(`网络异常，已转入补发队列（${e.message}）`);
    }
  };

  const ask = async () => {
    if (!text.trim()) {
      toast('请输入问题内容');
      return;
    }
    setBusy(true);
    try {
      if (online) {
        await api.post(`/api/progress/${item.id}/questions`, { content: text.trim() });
        toast('提问已提交，等待社区工作人员回复');
      } else {
        await enqueue({
          type: 'question.ask',
          payload: { progressId: item.id, content: text.trim() },
        });
        toast('离线：问题已入队，联网后自动提交');
      }
      setText('');
      setAskOpen(false);
      onChange?.();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div className="photo-grid" style={{ marginBottom: 10 }}>
        {item.photos?.map((p) => <PhotoThumb key={p.id} url={p.url} />)}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className={local.liked ? 'btn-primary' : 'btn-ghost'} onClick={toggleLike}>
          {local.liked ? '❤️' : '🤍'} 点赞 {local.count > 0 ? local.count : ''}
        </button>
        <button className="btn-outline" onClick={() => setAskOpen((v) => !v)}>
          💬 提问 {item.questions?.length ? `（${item.questions.length}）` : ''}
        </button>
      </div>

      {askOpen && (
        <div className="stack" style={{ marginTop: 10 }}>
          <textarea
            rows={2}
            value={text}
            maxLength={500}
            placeholder="向社区工作人员提问，将在核验页统一回复……"
            onChange={(e) => setText(e.target.value)}
          />
          <div className="row" style={{ gap: 8 }}>
            <button className="btn-primary" disabled={busy} onClick={ask}>提交问题</button>
            <button className="btn-outline" onClick={() => setAskOpen(false)}>取消</button>
          </div>
        </div>
      )}

      {item.questions?.length > 0 && (
        <div>
          {item.questions.map((q) => (
            <div className="qa" key={q.id}>
              <div className="row-between">
                <strong>🙋 {q.user_name}</strong>
                <span className="muted">{relTime(q.created_at)}</span>
              </div>
              <p style={{ margin: '6px 0' }}>{q.content}</p>
              {q.answer ? (
                <div className="answer">
                  <strong>✅ {q.answer_user_name || '社区工作人员'}：</strong>
                  <p style={{ margin: '4px 0 0' }}>{q.answer}</p>
                </div>
              ) : (
                <p className="muted" style={{ margin: '4px 0 0' }}>⏳ 等待社区工作人员回复</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
