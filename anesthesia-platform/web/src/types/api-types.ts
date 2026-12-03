/* eslint-disable */
/**
 * 自动生成，请勿手改。来源: contracts/apis.json
 * 契约版本: 1.0.0
 * 重新生成: npm run gen:types
 */

// ===== 枚举 =====
export type Role = 'ANESTHESIOLOGIST' | 'NURSE_OR' | 'NURSE_PACU';
export type Gender = 'M' | 'F';
export type AsaGrade = 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';
export type AssessmentStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
export type AnesthesiaStatus = 'PLANNED' | 'INTRAOP' | 'COMPLETED';
export type AldreteLevel = 0 | 1 | 2;
export type FollowUpWindow = 'H24' | 'H48';
export type RecordAction = 'START' | 'FINISH';
export type PainScale = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type PonuGrade = 'NONE' | 'MILD' | 'MODERATE' | 'SEVERE';

// ===== 数据模型 =====
export interface User {
  id: number;
  username: string;
  displayName: string;
  role: Role;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginResponse {
  tokens: TokenPair;
  user: User;
}

export interface RefreshRequest {
  refreshToken: string;
}

export interface AsaDictItem {
  grade: AsaGrade;
  label: string;
  description: string;
  sortOrder: number;
}

export interface AirwayDictItem {
  code: string;
  label: string;
  category: string;
  riskLevel: number;
  sortOrder: number;
}

export interface DrugCatalogItem {
  id: number;
  name: string;
  spec: string;
  unit: string;
  category: string;
  commonDose: string;
  enabled: boolean;
}

export interface DictBundle {
  asa: AsaDictItem[];
  airway: AirwayDictItem[];
  drugs: DrugCatalogItem[];
  cacheVersion: string;
}

export interface Patient {
  id: number;
  name: string;
  gender: Gender;
  age: number;
  mrn: string;
  ward: string;
  diagnosis: string;
  surgeryName: string;
  scheduledAt: string | null;
}

export interface PreopAssessment {
  id: number;
  patientId: number;
  asaGrade: AsaGrade | null;
  airwayCodes: string[];
  allergyHistory: string;
  anesthesiaPlan: string;
  status: AssessmentStatus;
  createdBy: number;
  createdByName: string;
  reviewerId: number | null;
  reviewComment: string;
  createdAt: string;
  updatedAt: string;
  patient: Patient;
}

export interface CreateAssessmentRequest {
  patientId: number;
  asaGrade: AsaGrade;
  airwayCodes: string[];
  allergyHistory: string;
  anesthesiaPlan: string;
}

export interface ReviewAssessmentRequest {
  approved: boolean;
  comment: string;
}

export interface AnesthesiaRecord {
  id: number;
  patientId: number;
  assessmentId: number | null;
  anesthesiaType: string;
  status: AnesthesiaStatus;
  startTime: string | null;
  endTime: string | null;
  createdAt: string;
  patient: Patient;
}

export interface CreateRecordRequest {
  patientId: number;
  assessmentId: number | null;
  anesthesiaType: string;
}

export interface VitalsEvent {
  id: number;
  recordId: number;
  eventTime: string;
  hr: number | null;
  sbp: number | null;
  dbp: number | null;
  spo2: number | null;
  rr: number | null;
  etco2: number | null;
  note: string;
}

export interface MedicationEvent {
  id: number;
  recordId: number;
  eventTime: string;
  drugId: number;
  drugName: string;
  dose: number;
  unit: string;
  route: string;
  note: string;
}

export interface TimelineBundle {
  record: AnesthesiaRecord;
  vitals: VitalsEvent[];
  medications: MedicationEvent[];
  serverTime: string;
}

export interface AddVitalsRequest {
  eventTime: string;
  hr: number | null;
  sbp: number | null;
  dbp: number | null;
  spo2: number | null;
  rr: number | null;
  etco2: number | null;
  note?: string;
}

export interface AddMedicationRequest {
  eventTime: string;
  drugId: number;
  dose: number;
  route: string;
  note?: string;
}

export interface RecordStatusRequest {
  action: RecordAction;
}

export interface PacuRecord {
  id: number;
  recordId: number;
  patientId: number;
  activity: AldreteLevel;
  respiration: AldreteLevel;
  circulation: AldreteLevel;
  consciousness: AldreteLevel;
  spo2Score: AldreteLevel;
  totalScore: number;
  conclusion: string;
  dischargedAt: string | null;
  nurseId: number | null;
  nurseName: string | null;
  createdAt: string;
  updatedAt: string;
  patient: Patient;
}

export interface PacuScoreRequest {
  recordId: number;
  activity: AldreteLevel;
  respiration: AldreteLevel;
  circulation: AldreteLevel;
  consciousness: AldreteLevel;
  spo2Score: AldreteLevel;
  conclusion: string;
  discharge: boolean;
}

export interface FollowUp {
  id: number;
  recordId: number;
  patientId: number;
  window: FollowUpWindow;
  painScore: PainScale;
  ponu: PonuGrade;
  note: string;
  nurseId: number;
  nurseName: string;
  createdAt: string;
  patient: Patient;
}

export interface FollowUpRequest {
  recordId: number;
  window: FollowUpWindow;
  painScore: PainScale;
  ponu: PonuGrade;
  note?: string;
}

export interface RequestMetricSnapshot {
  inFlight: number;
  queued: number;
  merged: number;
  cacheHits: number;
  refreshed: number;
  relayed401: number;
  totalRequests: number;
  recentEvents: RequestEvent[];
}

export interface RequestEvent {
  id: number;
  time: string;
  type: string;
  detail: string;
}

export interface ErrorEnvelope {
  code: number;
  message: string;
  data: null;
}

// ===== 端点元数据（由契约生成，请求层运行时使用） =====
export interface EndpointMeta {
  method: string;
  path: string;
  bodyType: string | null;
  responseType: string;
  auth: boolean;
  roles: Role[];
  merge: boolean;
  cache: { entity: string; ttl: number } | null;
  invalidates: string[];
  devOnly: boolean;
}
export const ENDPOINTS: EndpointMeta[] = 
[
  {
    method: "POST",
    path: "/auth/login",
    bodyType: "LoginRequest",
    responseType: "LoginResponse",
    auth: false,
    roles: [],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/auth/refresh",
    bodyType: "RefreshRequest",
    responseType: "TokenPair",
    auth: false,
    roles: [],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/auth/logout",
    bodyType: null,
    responseType: "null",
    auth: true,
    roles: [],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/auth/me",
    bodyType: null,
    responseType: "User",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/dicts/bundle",
    bodyType: null,
    responseType: "DictBundle",
    auth: true,
    roles: [],
    merge: true,
    cache: {
      entity: "dicts",
      ttl: 86400000
    },
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/dev/dict-version/bump",
    bodyType: null,
    responseType: "{ cacheVersion: string }",
    auth: false,
    roles: [],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: true
  },
  {
    method: "GET",
    path: "/patients",
    bodyType: null,
    responseType: "Patient[]",
    auth: true,
    roles: [],
    merge: true,
    cache: {
      entity: "patients",
      ttl: 30000
    },
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/patients/:id",
    bodyType: null,
    responseType: "Patient",
    auth: true,
    roles: [],
    merge: true,
    cache: {
      entity: "patients",
      ttl: 30000
    },
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/assessments",
    bodyType: null,
    responseType: "PreopAssessment[]",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/assessments/:id",
    bodyType: null,
    responseType: "PreopAssessment",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/assessments",
    bodyType: "CreateAssessmentRequest",
    responseType: "PreopAssessment",
    auth: true,
    roles: [
      "ANESTHESIOLOGIST"
    ],
    merge: false,
    cache: null,
    invalidates: [
      "patients"
    ],
    devOnly: false
  },
  {
    method: "POST",
    path: "/assessments/:id/submit",
    bodyType: null,
    responseType: "PreopAssessment",
    auth: true,
    roles: [
      "ANESTHESIOLOGIST"
    ],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/assessments/:id/review",
    bodyType: "ReviewAssessmentRequest",
    responseType: "PreopAssessment",
    auth: true,
    roles: [
      "ANESTHESIOLOGIST"
    ],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/records",
    bodyType: null,
    responseType: "AnesthesiaRecord[]",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/records",
    bodyType: "CreateRecordRequest",
    responseType: "AnesthesiaRecord",
    auth: true,
    roles: [
      "ANESTHESIOLOGIST",
      "NURSE_OR"
    ],
    merge: false,
    cache: null,
    invalidates: [
      "patients"
    ],
    devOnly: false
  },
  {
    method: "GET",
    path: "/records/:id/timeline",
    bodyType: null,
    responseType: "TimelineBundle",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/records/:id/vitals",
    bodyType: "AddVitalsRequest",
    responseType: "VitalsEvent",
    auth: true,
    roles: [
      "ANESTHESIOLOGIST",
      "NURSE_OR"
    ],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/records/:id/medications",
    bodyType: "AddMedicationRequest",
    responseType: "MedicationEvent",
    auth: true,
    roles: [
      "ANESTHESIOLOGIST",
      "NURSE_OR"
    ],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/records/:id/status",
    bodyType: "RecordStatusRequest",
    responseType: "AnesthesiaRecord",
    auth: true,
    roles: [
      "ANESTHESIOLOGIST",
      "NURSE_OR"
    ],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/pacu",
    bodyType: null,
    responseType: "PacuRecord[]",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/pacu/by-record/:recordId",
    bodyType: null,
    responseType: "PacuRecord|null",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/pacu/scores",
    bodyType: "PacuScoreRequest",
    responseType: "PacuRecord",
    auth: true,
    roles: [
      "NURSE_PACU"
    ],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "GET",
    path: "/follow-ups",
    bodyType: null,
    responseType: "FollowUp[]",
    auth: true,
    roles: [],
    merge: true,
    cache: null,
    invalidates: [],
    devOnly: false
  },
  {
    method: "POST",
    path: "/follow-ups",
    bodyType: "FollowUpRequest",
    responseType: "FollowUp",
    auth: true,
    roles: [
      "NURSE_PACU"
    ],
    merge: false,
    cache: null,
    invalidates: [],
    devOnly: false
  }
]

export const CONTRACT_VERSION = '1.0.0';
