import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { AuthProvider } from './lib/authContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import AddExpensePage from './pages/AddExpensePage.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ExpensesPage from './pages/ExpensesPage.jsx';
import LandingPage from './pages/LandingPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import ReviewPage from './pages/ReviewPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/signup" element={<AuthPage initialMode="signup" />} />
          <Route path="/signin" element={<AuthPage initialMode="signin" />} />
          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="add" element={<AddExpensePage />} />
            <Route path="review" element={<ReviewPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            {/* The old address still works */}
            <Route path="budgets" element={<Navigate to="/app/analytics" replace />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage inApp />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </ErrorBoundary>
  );
}
