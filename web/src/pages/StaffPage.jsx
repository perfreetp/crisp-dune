import { useEffect, useMemo, useState } from 'react';
import { useSites, useTimeline } from '../lib/hooks';
import { api } from '../lib/api';
import { useAuth } from '../state/AuthContext.jsx';
import { useToast } from '../state/ToastContext.jsx';
import { useRouter } from '../state/router.jsx';
import ProgressCard from '../components/ProgressCard.jsx';
import PhotoThumb from '../components/PhotoThumb.jsx';
import VirtualList from '../components/VirtualList.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';
import { fmtDateTime, relTime } from '../lib/format';

const FILTERS = [
  { key: 'pending_verify', label: '待核验' },
  { key: 'rejected', label: '已驳回' },
  { key: 'approved', label: '已通过' },
];

function VerifyModal({ item, onClose, onDone }) {
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const approve = async () => {
    setBusy(true);
    try {
      const fresh = await api.post(`/api/progress/${item.id}/verify`, { action: 'approve' });
      toast('核验通过，已向订阅居民推送通知');
      onDone(fresh);
      onClose();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!reason.trim()) {
      toast('请填写驳回原因，施工员将据此整改');
      return;
    }
    setBusy(true);
    try {
      const fresh = await api.post(`/api/progress/${item.id}/verify`, {
        action: 'reject',
        reason: reason.trim(),
      });
      toast('已驳回并通知施工员');
      onDone(fresh);
      onClose();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>核验进度单据 #{item.id}</h3>
        <div className="card" style={{ boxShadow: 'none', background: '#f8faf9' }}>
          <div className="row-between">
            <strong>{item.process_name}</strong>
            <span>{item.percent}%</span>
          </div>
          <p className="muted" style={{ margin: '6px 0' }}>
            {item.site?.name} · 施工员 {item.author?.name} · {fmtDateTime(item.created_at)}
          </p>
          {item.change_summary && <p style={{ margin: '6px 0' }}>📝 {item.change_summary}</p>}
          <p className="muted" style={{ margin: '6px 0' }}>预计完成日：{item.expected_finish_date}</p>
          <div className="photo-grid" style={{ marginTop: 8 }}>
            {item.photos?.map((p) => <PhotoThumb key={p.id} url={p.url} />)}
          </div>
        </div>

        {!rejecting ? (
          <div className="row" style={{ gap: 10, marginTop: 14 }}>
            <button className="btn-primary grow" disabled={busy} onClick={approve}>
              ✅ 核验通过并发布
            </button>
            <button className="btn-danger grow" disabled={busy} onClick={() => setRejecting(true)}>
              驳回整改
            </button>
          </div>
        ) : (
          <div className="stack" style={{ marginTop: 14 }}>
            <label>驳回原因（施工员可见）</label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="如：照片未拍到关键工序，完成百分比与现场不符……"
            />
            <div className="row" style={{ gap: 10 }}>
              <button className="btn-danger grow" disabled={busy} onClick={reject}>确认驳回</button>
              <button className="btn-outline grow" onClick={() => setRejecting(false)}>取消</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function VerifyTab() {
  const { navigate } = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState('pending_verify');
  const timeline = useTimeline(null, { all: true, status: filter });
  const [modal, setModal] = useState(null);
  const [todo, setTodo] = useState({ pending: 0, unanswered: 0 });

  const refreshTodo = () => api.get('/api/staff/todo').then(setTodo).catch(() => {});
  useEffect(() => { refreshTodo(); const t = setInterval(refreshTodo, 8000); return () => clearInterval(t); }, []);

  const counts = useMemo(() => {
    const c = { pending_verify: 0, rejected: 0, approved: 0 };
    for (const it of timeline.items) c[it.status] = (c[it.status] || 0) + 1;
    return c;
  }, [timeline.items]);

  if (timeline.initialLoading) return <div className="page"><PageSkeleton count={3} /></div>;

  return (
    <div className="page">
      <div className="card row-between wrap" style={{ background: 'var(--green-light)' }}>
        <div>
          <strong>待核验单据：{todo.pending} 条</strong>
          <p className="muted" style={{ margin: '4px 0 0' }}>待回复居民提问：{todo.unanswered} 条</p>
        </div>
        <button className="btn-primary" onClick={() => navigate('#/staff/questions')}>
          去回复提问
        </button>
      </div>

      <div className="chips" style={{ marginBottom: 12 }}>
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={`chip ${filter === f.key ? 'active' : ''}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {timeline.items.length === 0 && (
        <div className="empty">
          <span className="ico">🎉</span>
          暂无{FILTERS.find((f) => f.key === filter)?.label}单据
        </div>
      )}

      <VirtualList
        items={timeline.items}
        estimateHeight={340}
        hasMore={timeline.hasMore}
        loading={timeline.loading}
        onLoadMore={timeline.loadMore}
        renderItem={(item) => (
          <div className="tl-item">
            <ProgressCard item={item} onOpenSite={(id) => navigate(`#/site/${id}`)}>
              <div className="photo-grid" style={{ marginTop: 10 }}>
                {item.photos?.map((p) => <PhotoThumb key={p.id} url={p.url} />)}
              </div>
              {item.status === 'pending_verify' && (
                <button className="btn-primary" style={{ marginTop: 12, width: '100%' }}
                  onClick={() => setModal(item)}>
                  开始核验
                </button>
              )}
              {item.status === 'approved' && (
                <p className="muted" style={{ marginTop: 10, marginBottom: 0 }}>
                  已由 {item.verifier?.name} 于 {fmtDateTime(item.verified_at)} 发布，订阅居民已收到通知
                </p>
              )}
            </ProgressCard>
          </div>
        )}
      />
      {modal && (
        <VerifyModal
          item={modal}
          onClose={() => setModal(null)}
          onDone={() => { timeline.refresh(); refreshTodo(); }}
        />
      )}
    </div>
  );
}

function QuestionsTab() {
  const toast = useToast();
  const timeline = useTimeline(null, { all: true, status: 'approved' });
  const [answerDrafts, setAnswerDrafts] = useState({});
  const [busyId, setBusyId] = useState(null);

  const cards = useMemo(
    () => timeline.items.filter((it) => it.questions?.length > 0),
    [timeline.items]
  );
  const unanswered = cards
    .flatMap((c) => c.questions)
    .filter((q) => !q.answer).length;

  const submitAnswer = async (q) => {
    const text = (answerDrafts[q.id] || '').trim();
    if (!text) {
      toast('请填写回复内容');
      return;
    }
    setBusyId(q.id);
    try {
      await api.post(`/api/questions/${q.id}/answer`, { answer: text });
      toast('回复已发布，居民端可见');
      setAnswerDrafts((p) => ({ ...p, [q.id]: '' }));
      timeline.refresh();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusyId(null);
    }
  };

  if (timeline.initialLoading) return <div className="page"><PageSkeleton count={2} /></div>;

  return (
    <div className="page">
      <h2>居民提问（待回复 {unanswered} 条）</h2>
      {cards.length === 0 && <div className="empty"><span className="ico">💬</span>暂无居民提问</div>}
      {cards.map((card) => (
        <div className="card" key={card.id}>
          <div className="row-between">
            <strong>{card.process_name}</strong>
            <span className="muted">{card.site?.name}</span>
          </div>
          {card.questions.map((q) => (
            <div className="qa" key={q.id}>
              <div className="row-between">
                <strong>🙋 {q.user_name}</strong>
                <span className="muted">{relTime(q.created_at)}</span>
              </div>
              <p style={{ margin: '6px 0' }}>{q.content}</p>
              {q.answer ? (
                <div className="answer">
                  <strong>✅ {q.answer_user_name || '社区工作人员'} 回复：</strong>
                  <p style={{ margin: '4px 0 0' }}>{q.answer}</p>
                  <p className="muted" style={{ margin: '4px 0 0' }}>{relTime(q.answered_at)}</p>
                </div>
              ) : (
                <div className="stack" style={{ marginTop: 8 }}>
                  <textarea
                    rows={2}
                    placeholder="代表社区回复居民……"
                    value={answerDrafts[q.id] || ''}
                    onChange={(e) => setAnswerDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                  />
                  <button
                    className="btn-primary"
                    disabled={busyId === q.id}
                    onClick={() => submitAnswer(q)}
                  >
                    发布回复
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function StaffPage({ tab }) {
  return tab === 'questions' ? <QuestionsTab /> : <VerifyTab />;
}
