// src/router/index.tsx
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';

// 引入页面组件
import Home from '../pages/fullPage/App';
import GEODemo from '../pages/fullPage/GEODemo';
import GEOExample from '../pages/fullPage/GEOExample';
import GEOOptimizer from '../pages/fullPage/GEOOptimizer';
import GEODashboard from '../pages/fullPage/GEODashboard';
import GEOWriter from '../pages/fullPage/GEOWriter';

const AppRouter = () => {
  return (
    <Router> 
      <Routes>
        <Route path="/" element={<GEODemo />} />
        <Route path="/geo" element={<GEODemo />} />
        <Route path="/geo-example" element={<GEOExample />} />
        <Route path="/geo-optimizer" element={<GEOOptimizer />} />
        <Route path="/geo-dashboard" element={<GEODashboard />} />
        <Route path="/geo-writer" element={<GEOWriter />} />
      </Routes>
    </Router>
  );
};

export default AppRouter;
