// 与后端 DTO 对应的前端类型
export type Role = 'technician' | 'supervisor' | 'farmer';
export type OrderStatus = 'draft' | 'dispatched' | 'submitted' | 'approved' | 'rejected';

export interface Operator {
  id: string;
  name: string;
  role: Role;
  title?: string;
  phone?: string;
}

export type Pt = [number, number];

export interface PlotSummary {
  id: string;
  code: string;
  name: string;
  address: string;
  variety: string;
  treeAge: number;
  areaMu: number;
  polygon: Pt[];
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  zoneCount: number;
  orderByStatus: Record<OrderStatus, number>;
  overThresholdPending: number;
  thumbnailUrl: string;
}

export interface PlotDetail extends PlotSummary {}

export interface ZoneOrderBrief {
  id: string;
  code: string;
  status: OrderStatus;
  statusLabel: string;
  sampleTreeCount: number;
  fruitPointsCount: number;
  farmerName?: string | null;
  totalFruits: number;
  avgPointFruits: number;
  deviationPct: number;
}

export interface Zone {
  id: string;
  plotId: string;
  code: string;
  name: string;
  polygon: Pt[];
  variety: string;
  treeAge: number;
  areaMu: number;
  benchmark: number;
  sortNo: number;
  createdAt?: string;
  updatedAt?: string;
  order: ZoneOrderBrief | null;
}

export interface ZoneMapItem {
  id: string;
  code: string;
  name: string;
  polygon: Pt[];
  variety: string;
  treeAge: number;
  areaMu: number;
  benchmark: number;
  sortNo: number;
  orderId: string | null;
  orderCode: string | null;
  orderStatus: OrderStatus | null;
}

export interface MapData {
  plot: {
    id: string; code: string; name: string; address: string;
    variety: string; treeAge: number; areaMu: number; polygon: Pt[];
  };
  zones: ZoneMapItem[];
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface OrderListItem {
  id: string;
  code: string;
  zoneId: string;
  plotId: string;
  status: OrderStatus;
  statusLabel: string;
  sampleTreeCount: number;
  fruitPointsCount: number;
  farmerId?: string | null;
  farmerName?: string | null;
  totalFruits: number;
  avgPointFruits: number;
  benchmark: number;
  deviationPct: number;
  submittedAt?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewDecision?: string | null;
  rejectReason?: string | null;
  createdByName: string;
  createdAt: string;
  dispatchedAt?: string | null;
  updatedAt: string;
  zoneCode?: string | null;
  zoneName?: string | null;
  zoneVariety?: string | null;
  zoneTreeAge?: number | null;
  zoneAreaMu?: number | null;
  plotName?: string | null;
  plotCode?: string | null;
}

export interface PointRecord {
  id: string;
  pointIndex: number;
  treeNo: number;
  fruitCount: number;
  photoUrl?: string | null;
  note?: string | null;
  recordedByName?: string | null;
  createdAt?: string;
}

export interface StatusEvent {
  id: string;
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  operatorId: string;
  operatorName: string;
  operatorRole: Role | 'unknown';
  note?: string | null;
  createdAt: string;
}

export interface OrderDetail {
  order: OrderListItem;
  zone: (Zone & { benchmark_point_fruits?: number }) | null;
  plot: PlotDetail | null;
  points: PointRecord[];
  events: StatusEvent[];
}

export interface OverviewStats {
  plotCount: number;
  totalAreaMu: number;
  zoneCount: number;
  orderCount: number;
  byStatus: Record<OrderStatus, number>;
  pendingReview: number;
  overThresholdPending: number;
}

export interface BundleChunk {
  name: string;
  file: string;
  rawBytes: number;
  gzipBytes: number;
  isEntry: boolean;
  dynamicEntry: boolean;
}
