import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import UserLayout from "./layouts/UserLayout";
import ManagerLayout from "./layouts/ManagerLayout";
import UserDashboard from "./pages/user/Dashboard";
import UserProfile from "./pages/user/Profile";
import UserCambiarContrasena from "./pages/user/CambiarContrasena";
import UserPedidos from "./pages/user/Pedidos";
import ManagerDashboard from "./pages/manager/Dashboard";
import ManagerEmployees from "./pages/manager/Employees";
import ManagerInsumos from "./pages/manager/Insumos";
import ManagerCategorias from "./pages/manager/Categorias";
import ManagerUsuarios from "./pages/manager/Usuarios";
import ManagerProductos from "./pages/manager/Productos";
import ManagerReportes from "./pages/manager/Reportes";
import ClientOrders from "./pages/manager/Orders";
import ClientPromotions from "./pages/manager/Promotions";
import ClientDashboard from "./pages/clients/Dashboard";
import Login from "./pages/auth/Login";
import LealtadProximamente from "./pages/lealtad/LealtadProximamente";
import HomePage from "./pages/HomePage";
import Menu from "./pages/Menu";
import RequireAuth from "./routes/RequireAuth";
import RequireManager from "./routes/RequireManager";
import RequireCliente from "./routes/RequireCliente";
import RequireEmpleado from "./routes/RequireEmpleado";
import { useAuth } from "./contexts/AuthContext";
import './App.css';
import SiteFooter from "./components/SiteFooter";
import { getPublicAppBasename } from "./lib/publicPath";

function App() {
  const { isAuthenticated, usuario } = useAuth();
  const pos = (usuario?.posicion || '').toLowerCase();
  const esCliente = usuario?.tipo === 'cliente';
  const defaultAuthedPath = esCliente
    ? '/clients/dashboard'
    : pos.includes('gerente') || pos.includes('admin')
      ? '/manager/dashboard'
      : '/user/dashboard';

  return (
    // Importante: el build se sirve desde una subruta (ej: /AP_Restaurante/public/app/)
    // basename asegura que React Router no intente navegar desde la raíz del dominio.
    <BrowserRouter basename={getPublicAppBasename()}>
      <div className="appFrame">
        <Routes>
          {/* Página principal (Landing) */}
          <Route path="/" element={<HomePage />} />

          {/* Menú público */}
          <Route path="/menu" element={<Menu />} />

          {/* Login sistema de gestión (colaboradores) */}
          <Route path="/login" element={<Login />} />

          {/* Temporal: coming soon hasta definir la regla de negocio. Restaurar <Lealtad />. */}
          <Route path="/lealtad" element={<LealtadProximamente />} />

        {/* Rutas de usuario (colaboradores) */}
          <Route
            path="/user"
            element={
              <RequireAuth>
                <RequireEmpleado>
                  <UserLayout />
                </RequireEmpleado>
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="/user/dashboard" replace />} />
            <Route path="dashboard" element={<UserDashboard />} />
            <Route path="profile" element={<UserProfile />} />
            <Route path="contrasena" element={<UserCambiarContrasena />} />
            <Route path="pedidos" element={<UserPedidos />} />
          </Route>

          {/* Rutas de clientes frecuentes */}
          <Route
            path="/clients"
            element={
              <RequireAuth>
                <RequireCliente>
                  <UserLayout />
                </RequireCliente>
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="/clients/dashboard" replace />} />
            <Route path="dashboard" element={<ClientDashboard />} />
            <Route path="pedidos" element={<ClientOrders />} />
            <Route path="promociones" element={<ClientPromotions />} />
          </Route>

          {/* Rutas de gerente */}
          <Route
            path="/manager"
            element={
              <RequireAuth>
                <RequireEmpleado>
                  <RequireManager>
                    <ManagerLayout />
                  </RequireManager>
                </RequireEmpleado>
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="/manager/dashboard" replace />} />
            <Route path="dashboard" element={<ManagerDashboard />} />
            <Route path="employees" element={<ManagerEmployees />} />
            <Route path="insumos" element={<ManagerInsumos />} />
            <Route path="categorias" element={<ManagerCategorias />} />
            <Route path="usuarios" element={<ManagerUsuarios />} />
            <Route path="productos" element={<ManagerProductos />} />
            <Route path="reports" element={<ManagerReportes />} />
          </Route>

          {/* Ruta por defecto para rutas no encontradas */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>

        <SiteFooter />
      </div>
    </BrowserRouter>
  );
}

export default App;
