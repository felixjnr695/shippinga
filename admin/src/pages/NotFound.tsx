import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="empty-state" style={{ paddingTop: 80 }}>
      <div className="empty-icon">404</div>
      <h3>Page not found</h3>
      <p className="muted">The page you are looking for does not exist or has moved.</p>
      <Link to="/dashboard" className="btn btn-primary mt-3">Back to dashboard</Link>
    </div>
  );
}
