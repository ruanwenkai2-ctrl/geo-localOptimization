// src/router/index.tsx
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';

// 引入页面组件
import GEODemo from '../pages/fullPage/GEODemo';
import GEOExample from '../pages/fullPage/GEOExample';
import GEOOptimizer from '../pages/fullPage/GEOOptimizer';
import GEODashboard from '../pages/fullPage/GEODashboard';
import GEOWriter from '../pages/fullPage/GEOWriter';
import ReviewPage from '../pages/fullPage/ReviewPage';
import GeoMonitorPage from '../pages/fullPage/GeoMonitorPage';
import ArticleKbPage from '../pages/fullPage/ArticleKbPage';
import ArticleKbTrashPage from '../pages/fullPage/ArticleKbTrashPage';
import AssetLibraryPage from '../pages/fullPage/AssetLibraryPage';

import { AppShell } from '../components/layout/AppShell';

// 除审核系统外,其它页面套 AppShell(带左侧菜单)
const withShell = (el: React.ReactElement) => <AppShell>{el}</AppShell>;

const AppRouter = () => {
  return (
    <Router>
      <Routes>
        {/* 审核系统:独立登录,不套侧栏 */}
        <Route path="/review" element={<ReviewPage />} />

        {/* 其它页面:套侧栏 */}
        <Route path="/" element={withShell(<GEODemo />)} />
        <Route path="/geo" element={withShell(<GEODemo />)} />
        <Route path="/geo-example" element={withShell(<GEOExample />)} />
        <Route path="/geo-optimizer" element={withShell(<GEOOptimizer />)} />
        <Route path="/geo-dashboard" element={withShell(<GEODashboard />)} />
        <Route path="/geo-writer" element={withShell(<GEOWriter />)} />
        <Route path="/geo-monitor" element={withShell(<GeoMonitorPage />)} />
        <Route path="/article-kb" element={withShell(<ArticleKbPage />)} />
        <Route path="/article-kb/trash" element={withShell(<ArticleKbTrashPage />)} />
        <Route path="/asset-library" element={withShell(<AssetLibraryPage />)} />
      </Routes>
    </Router>
  );
};

export default AppRouter;
