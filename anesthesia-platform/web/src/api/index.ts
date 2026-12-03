/**
 * 类型化 API 函数。
 * 合并(merge)/缓存(cache)策略直接读取由契约生成的 ENDPOINTS 元数据，
 * 保证"契约先行"——改契约 -> 重新生成 -> 行为自动跟随。
 */
import { request, invalidateEntity } from './http';
import { ENDPOINTS } from '@/types/api-types';
import type {
  LoginRequest, LoginResponse, TokenPair, DictBundle,
  Patient, PreopAssessment, CreateAssessmentRequest, ReviewAssessmentRequest,
  AnesthesiaRecord, CreateRecordRequest, TimelineBundle, VitalsEvent,
  AddVitalsRequest, MedicationEvent, AddMedicationRequest, RecordStatusRequest,
  PacuRecord, PacuScoreRequest, FollowUp, FollowUpRequest, User,
} from '@/types/api-types';

function metaOf(method: string, path: string) {
  const found = ENDPOINTS.find((e) => e.method === method && e.path === path);
  if (!found) throw new Error(`契约中找不到端点 ${method} ${path}`);
  return found;
}

function call<T>(method: string, path: string, opts: {
  params?: Record<string, unknown>;
  data?: unknown;
  pathParams?: (string | number)[];
} = {}): Promise<T> {
  const meta = metaOf(method, path);
  let url = path;
  if (opts.pathParams) {
    const segments = path.split('/');
    let i = 0;
    url = segments
      .map((seg) => (seg.startsWith(':') ? encodeURIComponent(String(opts.pathParams![i++])) : seg))
      .join('/');
  }
  return request<T>({
    method,
    url,
    params: opts.params,
    data: opts.data,
    auth: meta.auth,
    merge: meta.merge,
    cache: meta.cache,
    invalidates: meta.invalidates,
    label: path,
  });
}

/** 写操作后按契约 invalidates 声明使本地版本失效 */
function applyInvalidation(method: string, path: string) {
  metaOf(method, path).invalidates.forEach(invalidateEntity);
}

export const authApi = {
  async login(body: LoginRequest): Promise<LoginResponse> {
    const res = await call<LoginResponse>('POST', '/auth/login', { data: body });
    return res;
  },
  refresh(refreshToken: string): Promise<TokenPair> {
    return call<TokenPair>('POST', '/auth/refresh', { data: { refreshToken } });
  },
  async logout(): Promise<void> {
    await call<null>('POST', '/auth/logout');
  },
  me(): Promise<User> {
    return call<User>('GET', '/auth/me');
  },
};

export const dictApi = {
  /** 评估字典 + 药品目录（24h 版本化缓存） */
  bundle(): Promise<DictBundle> {
    return call<DictBundle>('GET', '/dicts/bundle');
  },
  /** 模拟后端数据变更：抬升版本号 */
  async bumpVersion(): Promise<{ cacheVersion: string }> {
    return call<{ cacheVersion: string }>('POST', '/dev/dict-version/bump');
  },
};

export const patientApi = {
  list(keyword?: string): Promise<Patient[]> {
    return call<Patient[]>('GET', '/patients', { params: { keyword } });
  },
  detail(id: number): Promise<Patient> {
    return call<Patient>('GET', '/patients/:id', { pathParams: [id] });
  },
};

export const assessmentApi = {
  list(status?: string): Promise<PreopAssessment[]> {
    return call<PreopAssessment[]>('GET', '/assessments', { params: { status } });
  },
  detail(id: number): Promise<PreopAssessment> {
    return call<PreopAssessment>('GET', '/assessments/:id', { pathParams: [id] });
  },
  async create(body: CreateAssessmentRequest): Promise<PreopAssessment> {
    const r = await call<PreopAssessment>('POST', '/assessments', { data: body });
    applyInvalidation('POST', '/assessments');
    return r;
  },
  submit(id: number): Promise<PreopAssessment> {
    return call<PreopAssessment>('POST', '/assessments/:id/submit', { pathParams: [id] });
  },
  review(id: number, body: ReviewAssessmentRequest): Promise<PreopAssessment> {
    return call<PreopAssessment>('POST', '/assessments/:id/review', { pathParams: [id], data: body });
  },
};

export const recordApi = {
  list(): Promise<AnesthesiaRecord[]> {
    return call<AnesthesiaRecord[]>('GET', '/records');
  },
  async create(body: CreateRecordRequest): Promise<AnesthesiaRecord> {
    const r = await call<AnesthesiaRecord>('POST', '/records', { data: body });
    applyInvalidation('POST', '/records');
    return r;
  },
  timeline(id: number): Promise<TimelineBundle> {
    return call<TimelineBundle>('GET', '/records/:id/timeline', { pathParams: [id] });
  },
  addVitals(id: number, body: AddVitalsRequest): Promise<VitalsEvent> {
    return call<VitalsEvent>('POST', '/records/:id/vitals', { pathParams: [id], data: body });
  },
  addMedication(id: number, body: AddMedicationRequest): Promise<MedicationEvent> {
    return call<MedicationEvent>('POST', '/records/:id/medications', { pathParams: [id], data: body });
  },
  changeStatus(id: number, action: 'START' | 'FINISH'): Promise<AnesthesiaRecord> {
    const body: RecordStatusRequest = { action };
    return call<AnesthesiaRecord>('POST', '/records/:id/status', { pathParams: [id], data: body });
  },
};

export const pacuApi = {
  list(): Promise<PacuRecord[]> {
    return call<PacuRecord[]>('GET', '/pacu');
  },
  byRecord(recordId: number): Promise<PacuRecord | null> {
    return call<PacuRecord | null>('GET', '/pacu/by-record/:recordId', { pathParams: [recordId] });
  },
  score(body: PacuScoreRequest): Promise<PacuRecord> {
    return call<PacuRecord>('POST', '/pacu/scores', { data: body });
  },
};

export const followUpApi = {
  list(window?: 'H24' | 'H48'): Promise<FollowUp[]> {
    return call<FollowUp[]>('GET', '/follow-ups', { params: { window } });
  },
  create(body: FollowUpRequest): Promise<FollowUp> {
    return call<FollowUp>('POST', '/follow-ups', { data: body });
  },
};
