'use client';

import { AuthGuard } from '@ghar-ka-khana/web-kit';
import { AdminShell } from '@/components/admin-shell';

export default function AdminDashboardPage() {
  return (
    <AuthGuard roles={['ADMIN', 'SUPER_ADMIN']}>
      <AdminShell />
    </AuthGuard>
  );
}
