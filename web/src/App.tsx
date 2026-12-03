import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import PerfPanel from './components/PerfPanel';
import { ToastHost } from './lib/toast';
import { PERF_MODE } from './lib/perf';
import { OverviewSkeleton, ZoneEditorSkeleton, OrdersSkeleton, ReviewSkeleton, MobileSkeleton } from './components/Skeleton';

// 按路由拆包：概览 / 分区编辑 / 测产单（含农户手机填报）/ 复核 四个懒加载模块
const OverviewPage = lazy(() => import('./pages/Overview'));
const ZoneEditorPage = lazy(() => import('./pages/ZoneEditor'));
const OrdersPage = lazy(() => import('./pages/Orders').then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => import('./pages/Orders').then((m) => ({ default: m.OrderDetailPage })));
const FarmerFillPage = lazy(() => import('./pages/Orders').then((m) => ({ default: m.FarmerFillPage })));
const ReviewPage = lazy(() => import('./pages/Review'));

export default function App() {
  // 优化前配置：首屏预载全部路由块，模拟未拆包的全量加载
  useEffect(() => {
    if (PERF_MODE === 'legacy') {
      void Promise.all([
        import('./pages/Overview'),
        import('./pages/ZoneEditor'),
        import('./pages/Orders'),
        import('./pages/Review'),
      ]);
    }
  }, []);

  return (
    <>
      <ToastHost />
      <Routes>
        {/* 农户手机窄屏填报页：不套桌面布局 */}
        <Route
          path="/m/:orderId"
          element={
            <Suspense fallback={<MobileSkeleton />}>
              <FarmerFillPage />
            </Suspense>
          }
        />
        <Route element={<Layout />}>
          <Route path="/" element={<Suspense fallback={<OverviewSkeleton />}><OverviewPage /></Suspense>} />
          <Route path="/plots/:plotId/zones" element={<Suspense fallback={<ZoneEditorSkeleton />}><ZoneEditorPage /></Suspense>} />
          <Route path="/orders" element={<Suspense fallback={<OrdersSkeleton />}><OrdersPage /></Suspense>} />
          <Route path="/orders/:orderId" element={<Suspense fallback={<OrdersSkeleton />}><OrderDetailPage /></Suspense>} />
          <Route path="/review" element={<Suspense fallback={<ReviewSkeleton />}><ReviewPage /></Suspense>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <PerfPanel />
    </>
  );
}
