import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import HomePage from "./pages/HomePage";
import Menu from "./pages/Menu";
import './App.css';
import SiteFooter from "./components/SiteFooter";
import { getPublicAppBasename } from "./lib/publicPath";

function App() {
  return (
    <BrowserRouter basename={getPublicAppBasename()}>
      <div className="appFrame">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/menu" element={<Menu />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <SiteFooter />
      </div>
    </BrowserRouter>
  );
}

export default App;
